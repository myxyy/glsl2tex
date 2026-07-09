import {
  Output,
  Mp4OutputFormat,
  BufferTarget,
  VideoSampleSource,
  VideoSample,
  QUALITY_HIGH,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import type { Renderer } from '../gl/renderer';
import { renderFrames, frameCount, type ExportSpec } from './frameSource';
import { saveBlob } from './fileSink';

/** H.264 requires even dimensions. */
export function evenSize(n: number): number {
  return Math.max(2, n & ~1);
}

export async function canEncodeMp4(width: number, height: number): Promise<boolean> {
  return (await getFirstEncodableVideoCodec(['avc'], { width, height })) !== null;
}

/**
 * Deterministic offline MP4 (H.264, no alpha) export via WebCodecs +
 * mediabunny. Awaiting source.add() provides encoder backpressure.
 */
export async function exportMp4(
  renderer: Renderer,
  spec: ExportSpec,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<boolean> {
  const total = frameCount(spec);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const source = new VideoSampleSource({ codec: 'avc', bitrate: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: spec.fps });
  await output.start();

  try {
    for await (const f of renderFrames(renderer, spec, signal)) {
      const sample = new VideoSample(f.pixels, {
        format: 'RGBA',
        codedWidth: spec.width,
        codedHeight: spec.height,
        timestamp: f.time,
        duration: 1 / spec.fps,
      });
      await source.add(sample);
      sample.close();
      onProgress(f.frame + 1, total);
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }

  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new Error('MP4 の生成に失敗しました');
  return saveBlob(
    new Blob([buffer], { type: 'video/mp4' }),
    `shader_${spec.width}x${spec.height}_${spec.duration}s.mp4`,
    'video/mp4',
    '.mp4',
  );
}
