import type { RenderTarget } from './renderer';

/**
 * Offscreen FBO at an exact export resolution + pixel readback with Y-flip
 * (GL origin is bottom-left, image formats expect top-left).
 */
export class ExportTarget {
  readonly target: RenderTarget;

  private readonly gl: WebGL2RenderingContext;
  private readonly fbo: WebGLFramebuffer;
  private readonly tex: WebGLTexture;
  private readonly pixels: Uint8ClampedArray;
  private readonly scratchRow: Uint8ClampedArray;

  constructor(gl: WebGL2RenderingContext, width: number, height: number) {
    this.gl = gl;
    this.tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      this.dispose();
      throw new Error(`フレームバッファを作成できませんでした (${width}x${height}, status=0x${status.toString(16)})`);
    }

    this.target = { fbo: this.fbo, width, height };
    this.pixels = new Uint8ClampedArray(width * height * 4);
    this.scratchRow = new Uint8ClampedArray(width * 4);
  }

  /**
   * Read back RGBA pixels, top-left origin. The returned buffer is reused —
   * valid only until the next read() call.
   */
  read(): Uint8ClampedArray {
    const gl = this.gl;
    const { width, height } = this.target;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, this.pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const rowBytes = width * 4;
    const px = this.pixels;
    const tmp = this.scratchRow;
    for (let y = 0; y < height >> 1; y++) {
      const top = y * rowBytes;
      const bottom = (height - 1 - y) * rowBytes;
      tmp.set(px.subarray(top, top + rowBytes));
      px.copyWithin(top, bottom, bottom + rowBytes);
      px.set(tmp, bottom);
    }
    return px;
  }

  dispose(): void {
    this.gl.deleteFramebuffer(this.fbo);
    this.gl.deleteTexture(this.tex);
  }
}
