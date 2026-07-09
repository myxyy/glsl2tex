import { Zip, ZipPassThrough } from 'fflate';
import { encode } from 'fast-png';
import type { Renderer } from '../gl/renderer';
import { renderFrames, frameCount, type ExportSpec } from './frameSource';
import { openFileSink, type FileSink } from './fileSink';

/**
 * PNG sequence (with alpha) packed into a zip. PNGs are stored uncompressed
 * inside the archive (they are already deflated); chunks stream to the sink
 * so memory stays bounded when File System Access is available.
 *
 * The save picker is opened by the caller BEFORE rendering starts (user
 * gesture requirement) — the sink is passed in.
 */
export async function exportZip(
  renderer: Renderer,
  spec: ExportSpec,
  sink: FileSink,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const total = frameCount(spec);

  let sinkError: unknown = null;
  let pendingWrites = Promise.resolve();
  const zip = new Zip((err, chunk, final) => {
    if (err) {
      sinkError = err;
      return;
    }
    pendingWrites = pendingWrites
      .then(() => sink.write(chunk))
      .then(() => {
        if (final) return sink.close();
      })
      .catch((e) => {
        sinkError = e;
      });
  });

  try {
    for await (const f of renderFrames(renderer, spec, signal)) {
      if (sinkError) throw sinkError;
      const png = encode({ width: spec.width, height: spec.height, data: f.pixels, channels: 4 });
      const entry = new ZipPassThrough(`frame_${String(f.frame).padStart(5, '0')}.png`);
      zip.add(entry);
      entry.push(png, true);
      onProgress(f.frame + 1, total);
    }
    zip.end();
    await pendingWrites;
    if (sinkError) throw sinkError;
  } catch (e) {
    zip.terminate();
    await sink.abort();
    throw e;
  }
}

export async function openZipSink(spec: ExportSpec): Promise<FileSink | null> {
  return openFileSink(
    `shader_${spec.width}x${spec.height}_${spec.duration}s_frames.zip`,
    'application/zip',
    '.zip',
  );
}
