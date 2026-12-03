// Kakuma Practical Skills Trainer - Wi-Fi access point, gzipped web app from LittleFS, WebSocket.
// See WifiTransport.h. Licence: MIT (this file); the build-pack firmware keeps its own terms.
#include "WifiTransport.h"
#include <WiFi.h>
#include <LittleFS.h>
#include <esp_http_server.h>
#include <unistd.h>

static httpd_handle_t server = nullptr;
static CommandSink cmdSink = nullptr;
static bool fsOk = false;
static const int MAX_WS = 4;
static volatile int wsFds[MAX_WS] = {-1, -1, -1, -1};
static const char *FS_ROOT = "/littlefs";

// ------------------------------------------------------------------ helpers --
static void addClient(int fd) {
  for (int i = 0; i < MAX_WS; i++) if (wsFds[i] == fd) return;
  for (int i = 0; i < MAX_WS; i++) if (wsFds[i] < 0) { wsFds[i] = fd; return; }
}
static void dropClient(int fd) {
  for (int i = 0; i < MAX_WS; i++) if (wsFds[i] == fd) wsFds[i] = -1;
}
uint8_t wifiClients() {
  uint8_t n = 0;
  for (int i = 0; i < MAX_WS; i++) if (wsFds[i] >= 0) n++;
  return n;
}
bool wifiFsOk() { return fsOk; }

static const char *mimeOf(const char *path) {
  const char *e = strrchr(path, '.');
  if (!e) return "application/octet-stream";
  if (!strcmp(e, ".html")) return "text/html; charset=utf-8";
  if (!strcmp(e, ".js")) return "text/javascript";
  if (!strcmp(e, ".css")) return "text/css";
  if (!strcmp(e, ".json") || !strcmp(e, ".webmanifest")) return "application/json";
  if (!strcmp(e, ".svg")) return "image/svg+xml";
  if (!strcmp(e, ".png")) return "image/png";
  return "application/octet-stream";
}

// ------------------------------------------------------------- static files --
static esp_err_t fileHandler(httpd_req_t *req) {
  char path[96];
  const char *uri = req->uri;
  const char *q = strchr(uri, '?');
  size_t ulen = q ? (size_t)(q - uri) : strlen(uri);
  if (ulen == 1 && uri[0] == '/') snprintf(path, sizeof(path), "%s/index.html", FS_ROOT);
  else snprintf(path, sizeof(path), "%s%.*s", FS_ROOT, (int)ulen, uri);
  if (strstr(path, "..")) { httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "bad path"); return ESP_FAIL; }
  char gz[104];
  snprintf(gz, sizeof(gz), "%s.gz", path);
  FILE *f = fopen(gz, "rb");
  bool zipped = f != nullptr;
  if (!f) f = fopen(path, "rb");
  if (!f) {
    httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, fsOk ? "not found" : "web app not uploaded: see firmware/FLASHING.md");
    return ESP_FAIL;
  }
  httpd_resp_set_type(req, mimeOf(path));
  if (zipped) httpd_resp_set_hdr(req, "Content-Encoding", "gzip");
  // hashed assets never change; the page itself must be re-read after an update
  httpd_resp_set_hdr(req, "Cache-Control", strstr(path, "/a/") ? "public, max-age=31536000, immutable" : "no-cache");
  static char buf[1460];
  size_t n;
  while ((n = fread(buf, 1, sizeof(buf), f)) > 0) {
    if (httpd_resp_send_chunk(req, buf, n) != ESP_OK) { fclose(f); httpd_resp_send_chunk(req, nullptr, 0); return ESP_FAIL; }
  }
  fclose(f);
  return httpd_resp_send_chunk(req, nullptr, 0);
}

// ------------------------------------------------------------------- /api ---
extern const char *KAKUMA_FW_VERSION;
extern uint8_t transportMode;
static esp_err_t infoHandler(httpd_req_t *req) {
  char json[200];
  snprintf(json, sizeof(json), "{\"name\":\"%s\",\"fw\":\"%s\",\"heapFree\":%u,\"heapMin\":%u,\"transport\":%u,\"wsClients\":%u,\"fs\":%s}",
           WiFi.softAPSSID().c_str(), KAKUMA_FW_VERSION, (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMinFreeHeap(), transportMode, wifiClients(), fsOk ? "true" : "false");
  httpd_resp_set_type(req, "application/json");
  return httpd_resp_sendstr(req, json);
}

// -------------------------------------------------------------- WebSocket ---
static esp_err_t wsHandler(httpd_req_t *req) {
  if (req->method == HTTP_GET) {  // handshake done
    addClient(httpd_req_to_sockfd(req));
    return ESP_OK;
  }
  httpd_ws_frame_t frame;
  memset(&frame, 0, sizeof(frame));
  esp_err_t err = httpd_ws_recv_frame(req, &frame, 0);  // length only
  if (err != ESP_OK) return err;
  if (frame.type == HTTPD_WS_TYPE_CLOSE) { dropClient(httpd_req_to_sockfd(req)); return ESP_OK; }
  if (frame.len == 0 || frame.len > 16) return ESP_OK;
  uint8_t data[16];
  frame.payload = data;
  err = httpd_ws_recv_frame(req, &frame, frame.len);
  if (err != ESP_OK) return err;
  if (frame.type == HTTPD_WS_TYPE_BINARY && cmdSink) cmdSink(data, frame.len);
  return ESP_OK;
}

// the server closes a socket: forget it
static void onClose(httpd_handle_t, int fd) {
  dropClient(fd);
  close(fd);
}

// ---------------------------------------------------------------- broadcast --
struct Tick { uint8_t bytes[40]; };
static void sendWork(void *arg) {
  Tick *t = (Tick *)arg;
  httpd_ws_frame_t frame;
  memset(&frame, 0, sizeof(frame));
  frame.type = HTTPD_WS_TYPE_BINARY;
  frame.payload = t->bytes;
  frame.len = 40;
  for (int i = 0; i < MAX_WS; i++) {
    int fd = wsFds[i];
    if (fd < 0) continue;
    if (httpd_ws_get_fd_info(server, fd) != HTTPD_WS_CLIENT_WEBSOCKET || httpd_ws_send_frame_async(server, fd, &frame) != ESP_OK) dropClient(fd);
  }
  free(t);
}

void wifiBroadcast(const uint8_t *a, const uint8_t *b) {
  if (!server || wifiClients() == 0) return;
  Tick *t = (Tick *)malloc(sizeof(Tick));
  if (!t) return;
  memcpy(t->bytes, a, 20);
  memcpy(t->bytes + 20, b, 20);
  // run in the HTTP server's own task: the socket API is not shared across tasks
  if (httpd_queue_work(server, sendWork, t) != ESP_OK) free(t);
}

// ------------------------------------------------------------------ start ---
bool wifiBegin(const char *ssid, const char *password, CommandSink sink) {
  cmdSink = sink;
  fsOk = LittleFS.begin(false, FS_ROOT, 10, "spiffs");
  WiFi.mode(WIFI_AP);
  // channel 6, visible, up to 4 stations
  if (!WiFi.softAP(ssid, password, 6, 0, 4)) return false;
  httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
  cfg.uri_match_fn = httpd_uri_match_wildcard;
  cfg.max_open_sockets = 7;
  cfg.lru_purge_enable = true;
  cfg.close_fn = onClose;
  cfg.stack_size = 6144;
  if (httpd_start(&server, &cfg) != ESP_OK) { server = nullptr; return false; }
  httpd_uri_t ws = {};
  ws.uri = "/ws";
  ws.method = HTTP_GET;
  ws.handler = wsHandler;
  ws.is_websocket = true;
  httpd_register_uri_handler(server, &ws);
  httpd_uri_t info = {};
  info.uri = "/api/info";
  info.method = HTTP_GET;
  info.handler = infoHandler;
  httpd_register_uri_handler(server, &info);
  httpd_uri_t files = {};
  files.uri = "/*";
  files.method = HTTP_GET;
  files.handler = fileHandler;
  httpd_register_uri_handler(server, &files);
  return true;
}
