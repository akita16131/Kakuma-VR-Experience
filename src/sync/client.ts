/**
 * A small client for Supabase's REST APIs (GoTrue auth + PostgREST), using fetch only. The official
 * supabase-js library would add ~45 kB gzipped to an app that has to load over Kakuma data bundles
 * and from the core's flash; this covers exactly what the app uses.
 *
 * The project URL and publishable key are public by design (they ship in every Supabase web app);
 * what protects the data is row-level security in supabase/schema.sql.
 */

export interface Session {
  access_token: string;
  refresh_token: string;
  /** ms since epoch */
  expires_at: number;
  user: { id: string; email?: string | null; is_anonymous?: boolean };
}

export interface Backend {
  readonly url: string;
  session: Session | null;
  signInAnonymously(displayName: string): Promise<Session>;
  signUp(email: string, password: string, displayName: string): Promise<{ session: Session | null; needsConfirmation: boolean }>;
  signIn(email: string, password: string): Promise<Session>;
  signOut(): Promise<void>;
  select<T>(table: string, query?: Record<string, string>): Promise<T[]>;
  upsert(table: string, rows: object[], onConflict?: string): Promise<void>;
  insert<T>(table: string, row: object): Promise<T>;
  remove(table: string, query: Record<string, string>): Promise<void>;
  rpc<T>(fn: string, args: object): Promise<T>;
}

export class BackendError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

export class SupabaseRest implements Backend {
  session: Session | null = null;
  onSession?: (s: Session | null) => void;
  constructor(
    readonly url: string,
    private key: string,
    private fetcher: Fetch = (...a) => fetch(...a),
  ) {
    this.url = url.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  }

  private headers(auth = true): Record<string, string> {
    return { apikey: this.key, 'Content-Type': 'application/json', Authorization: `Bearer ${auth && this.session ? this.session.access_token : this.key}` };
  }

  private async call(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<Response> {
    if (init.auth !== false) await this.ensureFresh();
    const res = await this.fetcher(this.url + path, { ...init, headers: { ...this.headers(init.auth !== false), ...(init.headers as Record<string, string>) } });
    if (!res.ok) {
      let msg = res.statusText;
      let code: string | undefined;
      try {
        const j = await res.json();
        msg = j.msg ?? j.message ?? j.error_description ?? j.error ?? msg;
        code = j.code ?? j.error_code;
      } catch {
        /* not JSON */
      }
      throw new BackendError(msg, res.status, code);
    }
    return res;
  }

  private setSession(j: { access_token: string; refresh_token: string; expires_in?: number; expires_at?: number; user: Session['user'] }): Session {
    const s: Session = {
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      expires_at: j.expires_at ? j.expires_at * 1000 : Date.now() + (j.expires_in ?? 3600) * 1000,
      user: { id: j.user.id, email: j.user.email ?? null, is_anonymous: !!j.user.is_anonymous },
    };
    this.session = s;
    this.onSession?.(s);
    return s;
  }

  /** refresh the access token a minute before it expires */
  private async ensureFresh() {
    const s = this.session;
    if (!s || s.expires_at - Date.now() > 60_000) return;
    const res = await this.fetcher(`${this.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: this.headers(false), body: JSON.stringify({ refresh_token: s.refresh_token }) });
    if (!res.ok) {
      this.session = null;
      this.onSession?.(null);
      throw new BackendError('session expired', 401);
    }
    this.setSession(await res.json());
  }

  async signInAnonymously(displayName: string) {
    const r = await this.call('/auth/v1/signup', { method: 'POST', auth: false, body: JSON.stringify({ data: { display_name: displayName } }) });
    return this.setSession(await r.json());
  }

  async signUp(email: string, password: string, displayName: string) {
    const r = await this.call('/auth/v1/signup', { method: 'POST', auth: false, body: JSON.stringify({ email, password, data: { display_name: displayName } }) });
    const j = await r.json();
    if (j.access_token) return { session: this.setSession(j), needsConfirmation: false };
    return { session: null, needsConfirmation: true };
  }

  async signIn(email: string, password: string) {
    const r = await this.call('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: JSON.stringify({ email, password }) });
    return this.setSession(await r.json());
  }

  async signOut() {
    if (this.session) await this.call('/auth/v1/logout', { method: 'POST' }).catch(() => undefined);
    this.session = null;
    this.onSession?.(null);
  }

  async select<T>(table: string, query: Record<string, string> = {}): Promise<T[]> {
    const q = new URLSearchParams({ select: '*', ...query });
    const r = await this.call(`/rest/v1/${table}?${q}`, { method: 'GET' });
    return r.json();
  }

  async upsert(table: string, rows: object[], onConflict?: string) {
    if (!rows.length) return;
    const q = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
    await this.call(`/rest/v1/${table}${q}`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  }

  async insert<T>(table: string, row: object): Promise<T> {
    const r = await this.call(`/rest/v1/${table}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
    const j = await r.json();
    return (Array.isArray(j) ? j[0] : j) as T;
  }

  async remove(table: string, query: Record<string, string>) {
    await this.call(`/rest/v1/${table}?${new URLSearchParams(query)}`, { method: 'DELETE' });
  }

  async rpc<T>(fn: string, args: object): Promise<T> {
    const r = await this.call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
    const text = await r.text();
    return (text ? JSON.parse(text) : null) as T;
  }
}

/** The project this app ships with (the user's Supabase project). An instructor can change it in Settings. */
export const DEFAULT_BACKEND = {
  url: 'https://hjqyrzpnkupmqhbptvpq.supabase.co',
  key: 'sb_publishable_0ZQ5imbUVRFLOeq8vTb0NQ_-tCgu4xV',
};
