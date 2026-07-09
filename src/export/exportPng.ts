import { encode } from 'fast-png';
import type { Renderer } from '../gl/renderer';
import { ExportTarget } from '../gl/readback';
import { nowDate } from '../runtime/frameState';
import { saveBlob } from './fileSink';

/**
 * Render a single frame at the given iTime and save it as a PNG with exact
 * (non-premultiplied) alpha. Never routes pixels through Canvas2D, which
 * would premultiply and degrade RGB at low alpha.
 */
export async function exportPng(
  renderer: Renderer,
  width: number,
  height: number,
  time: number,
): Promise<boolean> {
  const target = new ExportTarget(renderer.gl, width, height);
  let png: Uint8Array;
  try {
    renderer.render(
      { time, timeDelta: 0, frame: 0, frameRate: 60, mouse: [0, 0, 0, 0], date: nowDate() },
      target.target,
    );
    png = encode({ width, height, data: target.read(), channels: 4 });
  } finally {
    target.dispose();
  }
  return saveBlob(
    new Blob([png as unknown as BlobPart], { type: 'image/png' }),
    `shader_${width}x${height}.png`,
    'image/png',
    '.png',
  );
}
