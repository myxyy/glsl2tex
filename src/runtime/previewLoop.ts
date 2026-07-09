import type { Renderer } from '../gl/renderer';
import { nowDate, type FrameState } from './frameState';

/**
 * requestAnimationFrame preview loop with wall-clock iTime, ShaderToy-style
 * iMouse tracking, and canvas resize handling.
 */
export class PreviewLoop {
  playing = true;
  time = 0;
  frame = 0;
  onFrame: ((time: number) => void) | null = null;

  private readonly renderer: Renderer;
  private readonly canvas: HTMLCanvasElement;
  private rafId = 0;
  private suspended = false;
  private lastNow = performance.now();
  private lastDelta = 1 / 60;

  private mouseDown = false;
  private clickedThisFrame = false;
  private pos: [number, number] = [0, 0];
  private click: [number, number] = [0, 0];

  constructor(renderer: Renderer, canvas: HTMLCanvasElement) {
    this.renderer = renderer;
    this.canvas = canvas;

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.pos = this.toCanvasCoords(e);
      this.click = this.pos;
      this.mouseDown = true;
      this.clickedThisFrame = true;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mouseDown) this.pos = this.toCanvasCoords(e);
    });
    canvas.addEventListener('pointerup', () => {
      this.mouseDown = false;
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * devicePixelRatio));
      canvas.height = Math.max(1, Math.round(rect.height * devicePixelRatio));
    };
    new ResizeObserver(resize).observe(canvas);
    resize();

    this.rafId = requestAnimationFrame(this.tick);
  }

  play(): void {
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  toggle(): boolean {
    this.playing = !this.playing;
    return this.playing;
  }

  rewind(): void {
    this.time = 0;
    this.frame = 0;
  }

  /** Stop rendering entirely (used while an export owns the GL context). */
  suspend(): void {
    this.suspended = true;
    cancelAnimationFrame(this.rafId);
  }

  resume(): void {
    if (!this.suspended) return;
    this.suspended = false;
    this.lastNow = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    const dt = Math.min((now - this.lastNow) / 1000, 0.25);
    this.lastNow = now;
    if (this.playing) {
      this.time += dt;
      this.frame++;
      this.lastDelta = dt;
    }

    const state: FrameState = {
      time: this.time,
      timeDelta: this.playing ? this.lastDelta : 0,
      frame: this.frame,
      frameRate: this.lastDelta > 0 ? 1 / this.lastDelta : 60,
      mouse: [
        this.pos[0],
        this.pos[1],
        this.mouseDown ? this.click[0] : -this.click[0],
        this.clickedThisFrame ? this.click[1] : -this.click[1],
      ],
      date: nowDate(),
    };
    this.clickedThisFrame = false;

    this.renderer.render(state, {
      fbo: null,
      width: this.canvas.width,
      height: this.canvas.height,
    });
    this.onFrame?.(this.time);
    this.rafId = requestAnimationFrame(this.tick);
  };

  /** Event coords -> canvas pixels, bottom-left origin (ShaderToy convention). */
  private toCanvasCoords(e: PointerEvent): [number, number] {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((rect.bottom - e.clientY) / rect.height) * this.canvas.height;
    return [x, y];
  }
}
