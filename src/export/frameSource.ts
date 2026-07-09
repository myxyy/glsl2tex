import type { Renderer } from '../gl/renderer';
import { ExportTarget } from '../gl/readback';
import { nowDate } from '../runtime/frameState';

export interface ExportSpec {
  width: number;
  height: number;
  fps: number;
  duration: number;
}

export interface ExportFrame {
  /** RGBA, top-left origin. Reused buffer — valid only until the next frame. */
  pixels: Uint8ClampedArray;
  frame: number;
  time: number;
}

export function frameCount(spec: ExportSpec): number {
  return Math.max(1, Math.round(spec.duration * spec.fps));
}

/**
 * Deterministic offline frame generator: renders frame i at iTime = i/fps to
 * an offscreen FBO, seeking any video channels to the exact frame time.
 * The caller must suspend the preview loop while iterating.
 */
export async function* renderFrames(
  renderer: Renderer,
  spec: ExportSpec,
  signal: AbortSignal,
): AsyncGenerator<ExportFrame> {
  const total = frameCount(spec);
  const date = nowDate();
  const videos = renderer.channels
    .map((ch) => ch.video)
    .filter((v): v is HTMLVideoElement => v !== null);
  const saved = videos.map((v) => ({ v, time: v.currentTime, paused: v.paused }));
  for (const v of videos) v.pause();

  const target = new ExportTarget(renderer.gl, spec.width, spec.height);
  try {
    for (let i = 0; i < total; i++) {
      if (signal.aborted) throw new DOMException('書き出しがキャンセルされました', 'AbortError');
      const time = i / spec.fps;

      for (const v of videos) {
        if (!isFinite(v.duration) || v.duration <= 0) continue;
        await seekTo(v, time % v.duration);
      }

      renderer.render(
        {
          time,
          timeDelta: 1 / spec.fps,
          frame: i,
          frameRate: spec.fps,
          mouse: [0, 0, 0, 0],
          date,
        },
        target.target,
      );
      yield { pixels: target.read(), frame: i, time };
    }
  } finally {
    target.dispose();
    for (const { v, time, paused } of saved) {
      v.currentTime = time;
      if (!paused) v.play().catch(() => {});
    }
  }
}

/** Seek and wait for 'seeked'; guarded because same-time seeks never fire it. */
function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < 1e-4) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(done, 2000);
    function done() {
      clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    }
    video.addEventListener('seeked', done);
    video.currentTime = time;
  });
}
