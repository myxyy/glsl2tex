export type ChannelFilter = 'nearest' | 'linear' | 'mipmap';
export type ChannelWrap = 'repeat' | 'clamp';

export interface ChannelSettings {
  filter: ChannelFilter;
  wrap: ChannelWrap;
  flipY: boolean;
}

export const DEFAULT_IMAGE_SETTINGS: ChannelSettings = { filter: 'mipmap', wrap: 'repeat', flipY: true };
export const DEFAULT_VIDEO_SETTINGS: ChannelSettings = { filter: 'linear', wrap: 'repeat', flipY: true };

const BLACK_PIXEL = new Uint8Array([0, 0, 0, 255]);

/**
 * One iChannelN texture slot. Owns a WebGLTexture; can hold a static image
 * (uploaded once) or a video element (re-uploaded every rendered frame).
 */
export class ChannelSlot {
  kind: 'empty' | 'image' | 'video' = 'empty';
  video: HTMLVideoElement | null = null;
  resolution: [number, number] = [0, 0];
  settings: ChannelSettings = { ...DEFAULT_IMAGE_SETTINGS };

  private readonly gl: WebGL2RenderingContext;
  private readonly tex: WebGLTexture;
  // HTMLImageElement (not ImageBitmap): UNPACK_FLIP_Y_WEBGL is ignored for ImageBitmap sources
  private image: HTMLImageElement | null = null;
  private lastVideoTime = -1;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.tex = gl.createTexture()!;
    this.uploadBlackPixel();
  }

  setImage(image: HTMLImageElement, settings: ChannelSettings): void {
    this.disposeSource();
    this.kind = 'image';
    this.image = image;
    this.settings = { ...settings };
    this.resolution = [image.naturalWidth, image.naturalHeight];
    this.uploadImage();
  }

  setVideo(video: HTMLVideoElement, settings: ChannelSettings): void {
    this.disposeSource();
    this.kind = 'video';
    this.video = video;
    this.settings = { ...settings };
    // mipmap regeneration per frame is too slow — clamp to linear
    if (this.settings.filter === 'mipmap') this.settings.filter = 'linear';
    this.resolution = [video.videoWidth, video.videoHeight];
    this.lastVideoTime = -1;
    this.uploadBlackPixel();
    this.updateIfVideo();
  }

  updateSettings(settings: ChannelSettings): void {
    this.settings = { ...settings };
    if (this.kind === 'image' && this.image) {
      this.uploadImage();
    } else if (this.kind === 'video') {
      if (this.settings.filter === 'mipmap') this.settings.filter = 'linear';
      this.lastVideoTime = -1; // force re-upload with new flipY
      this.updateIfVideo();
    }
  }

  clear(): void {
    this.disposeSource();
    this.kind = 'empty';
    this.resolution = [0, 0];
    this.uploadBlackPixel();
  }

  /** Called once per rendered frame; re-uploads the current video frame if needed. */
  updateIfVideo(): void {
    const video = this.video;
    if (this.kind !== 'video' || !video || video.readyState < 2) return;
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;
    this.resolution = [video.videoWidth, video.videoHeight];

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, this.settings.flipY);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.applyParams();
  }

  bind(unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
  }

  get time(): number {
    return this.video?.currentTime ?? 0;
  }

  private uploadImage(): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, this.settings.flipY);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.image!);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (this.settings.filter === 'mipmap') gl.generateMipmap(gl.TEXTURE_2D);
    this.applyParams();
  }

  private uploadBlackPixel(): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, BLACK_PIXEL);
    this.applyParams();
  }

  private applyParams(): void {
    const gl = this.gl;
    const { filter, wrap } = this.settings;
    const wrapMode = wrap === 'repeat' && this.kind !== 'empty' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
    const min =
      filter === 'nearest' ? gl.NEAREST : filter === 'mipmap' ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR;
    const mag = filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
  }

  private disposeSource(): void {
    this.image = null;
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
    }
    this.video = null;
    this.lastVideoTime = -1;
  }
}
