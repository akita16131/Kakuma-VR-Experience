import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { SceneHost, type SceneContent } from '../scene/host';
import { app } from './app-state';
import { t } from '../i18n';

/** Mounts a SceneHost on a canvas; `make` builds the content once; `onHost` exposes the host. */
export function SceneView(props: { make: () => SceneContent; onHost?: (h: SceneHost | null) => void; class?: string; children?: ComponentChildren; filter?: string; deps?: unknown[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<SceneHost | null>(null);
  const settings = app.use().settings;
  const [fps, setFps] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    let host: SceneHost;
    try {
      host = new SceneHost(ref.current, settings.quality);
    } catch {
      setFailed(true);
      return;
    }
    host.setContent(props.make());
    hostRef.current = host;
    props.onHost?.(host);
    let n = 0;
    host.onFrame = () => {
      if (++n % 15 === 0) setFps(Math.round(host.fps));
    };
    return () => {
      props.onHost?.(null);
      host.dispose();
      hostRef.current = null;
    };
  }, props.deps ?? []);
  useEffect(() => {
    hostRef.current?.setQuality(settings.quality);
  }, [settings.quality]);
  return (
    <div class={'scene ' + (props.class ?? '')}>
      {failed ? (
        <div class="scene-fail">{t('scene.noWebgl')}</div>
      ) : (
        <canvas ref={ref} style={props.filter ? { filter: props.filter } : undefined} aria-label={t('scene.label')} role="img" />
      )}
      {settings.debug && <div class="fps" data-testid="fps">{fps} fps</div>}
      {props.children}
    </div>
  );
}
