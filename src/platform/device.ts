/** Browser capability helpers for headset mode. Every call degrades gracefully. */

export const isIOS = () => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
export const secure = () => typeof isSecureContext !== 'undefined' && isSecureContext;

export interface StartReport {
  fullscreen: 'ok' | 'unsupported' | 'denied';
  orientation: 'ok' | 'unsupported' | 'denied';
  wakeLock: 'ok' | 'unsupported' | 'denied';
  motion: 'ok' | 'unsupported' | 'denied' | 'off';
}

let wakeLock: { release(): Promise<void> } | null = null;

/** Must be called from a user gesture (the big "tap to start"). */
export async function startImmersive(wantMotion: boolean): Promise<StartReport> {
  const r: StartReport = { fullscreen: 'unsupported', orientation: 'unsupported', wakeLock: 'unsupported', motion: wantMotion ? 'unsupported' : 'off' };
  // motion permission first: iOS requires it inside the gesture, before any await
  if (wantMotion) {
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (DOE?.requestPermission) {
      try {
        r.motion = (await DOE.requestPermission()) === 'granted' ? 'ok' : 'denied';
      } catch {
        r.motion = 'denied';
      }
    } else if ('DeviceOrientationEvent' in window) r.motion = secure() ? 'ok' : 'unsupported';
  }
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      r.fullscreen = 'ok';
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      r.fullscreen = 'ok';
    }
  } catch {
    r.fullscreen = 'denied';
  }
  try {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (o?.lock) {
      await o.lock('landscape');
      r.orientation = 'ok';
    }
  } catch {
    r.orientation = 'denied';
  }
  try {
    const wl = (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (wl) {
      wakeLock = await wl.request('screen');
      r.wakeLock = 'ok';
    }
  } catch {
    r.wakeLock = 'denied';
  }
  return r;
}

export async function stopImmersive() {
  try {
    await wakeLock?.release();
  } catch {
    /* ignore */
  }
  wakeLock = null;
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
}

/** Smoothed head orientation (yaw, pitch in degrees, relative to the pose at start). */
export function watchHead(cb: (yaw: number, pitch: number) => void): () => void {
  let y0: number | null = null;
  let p0: number | null = null;
  let ys = 0,
    ps = 0;
  const on = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.gamma === null || e.beta === null) return;
    // landscape: yaw from alpha, pitch from gamma
    const yaw = e.alpha;
    const pitch = e.gamma;
    if (y0 === null) {
      y0 = yaw;
      p0 = pitch;
    }
    let dy = yaw - y0;
    if (dy > 180) dy -= 360;
    if (dy < -180) dy += 360;
    // heavy smoothing keeps the image stable (motion sickness): 0.15 per event
    ys += 0.15 * (dy - ys);
    ps += 0.15 * (pitch - p0! - ps);
    cb(ys, ps);
  };
  window.addEventListener('deviceorientation', on);
  return () => window.removeEventListener('deviceorientation', on);
}
