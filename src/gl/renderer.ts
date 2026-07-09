import { compileProgram, type ShaderError } from '../shader/compile';
import { ChannelSlot } from './channels';
import type { FrameState } from '../runtime/frameState';

export interface RenderTarget {
  fbo: WebGLFramebuffer | null;
  width: number;
  height: number;
}

const UNIFORM_NAMES = [
  'iResolution',
  'iTime',
  'iTimeDelta',
  'iFrameRate',
  'iFrame',
  'iMouse',
  'iDate',
  'iSampleRate',
  'iChannel0',
  'iChannel1',
  'iChannel2',
  'iChannel3',
  'iChannelResolution',
  'iChannelTime',
] as const;

type UniformMap = Partial<Record<(typeof UNIFORM_NAMES)[number], WebGLUniformLocation | null>>;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  readonly channels: ChannelSlot[];

  private program: WebGLProgram | null = null;
  private uniforms: UniformMap = {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 が利用できません。Chrome / Edge でお試しください。');
    this.gl = gl;

    // zero-attribute draws still require a bound VAO on some drivers
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    this.channels = [0, 1, 2, 3].map(() => new ChannelSlot(gl));
  }

  get hasProgram(): boolean {
    return this.program !== null;
  }

  get maxTextureSize(): number {
    return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
  }

  /**
   * Compile and swap the shader. On failure the previous program is kept so
   * the preview never goes black while typing.
   */
  setShader(userSrc: string): { errors: ShaderError[]; log: string } {
    const result = compileProgram(this.gl, userSrc);
    if (result.program) {
      if (this.program) this.gl.deleteProgram(this.program);
      this.program = result.program;
      this.uniforms = {};
      for (const name of UNIFORM_NAMES) {
        this.uniforms[name] = this.gl.getUniformLocation(result.program, name);
      }
    }
    return { errors: result.errors, log: result.log };
  }

  render(state: FrameState, target: RenderTarget): void {
    if (!this.program) return;
    const gl = this.gl;
    const u = this.uniforms;

    for (const ch of this.channels) ch.updateIfVideo();

    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(this.program);

    gl.uniform3f(u.iResolution ?? null, target.width, target.height, 1);
    gl.uniform1f(u.iTime ?? null, state.time);
    gl.uniform1f(u.iTimeDelta ?? null, state.timeDelta);
    gl.uniform1f(u.iFrameRate ?? null, state.frameRate);
    gl.uniform1i(u.iFrame ?? null, state.frame);
    gl.uniform4f(u.iMouse ?? null, ...state.mouse);
    gl.uniform4f(u.iDate ?? null, ...state.date);
    gl.uniform1f(u.iSampleRate ?? null, 44100);

    const chRes: number[] = [];
    const chTime: number[] = [];
    this.channels.forEach((ch, i) => {
      ch.bind(i);
      chRes.push(ch.resolution[0], ch.resolution[1], 1);
      chTime.push(ch.time);
    });
    gl.uniform1i(u.iChannel0 ?? null, 0);
    gl.uniform1i(u.iChannel1 ?? null, 1);
    gl.uniform1i(u.iChannel2 ?? null, 2);
    gl.uniform1i(u.iChannel3 ?? null, 3);
    gl.uniform3fv(u.iChannelResolution ?? null, chRes);
    gl.uniform1fv(u.iChannelTime ?? null, chTime);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
