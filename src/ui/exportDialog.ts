import type { Renderer } from '../gl/renderer';
import type { PreviewLoop } from '../runtime/previewLoop';
import type { ExportDefaults } from '../project/model';
import { frameCount, type ExportSpec } from '../export/frameSource';
import { exportPng } from '../export/exportPng';
import { exportMp4, canEncodeMp4, evenSize } from '../export/exportMp4';
import { exportZip, openZipSink } from '../export/exportZip';

export interface ExportDialogDeps {
  renderer: Renderer;
  loop: PreviewLoop;
  getDefaults(): ExportDefaults;
  setDefaults(d: ExportDefaults): void;
}

type Mode = 'png' | 'mp4' | 'zip';

export function createExportDialog(deps: ExportDialogDeps): { open(): void } {
  const dialog = document.getElementById('export-dialog') as HTMLDialogElement;
  const form = document.getElementById('export-form') as HTMLFormElement;
  const inputWidth = document.getElementById('export-width') as HTMLInputElement;
  const inputHeight = document.getElementById('export-height') as HTMLInputElement;
  const inputDuration = document.getElementById('export-duration') as HTMLInputElement;
  const inputFps = document.getElementById('export-fps') as HTMLInputElement;
  const note = document.getElementById('export-note')!;
  const progressWrap = document.getElementById('export-progress')!;
  const progressBar = document.getElementById('export-progress-bar') as HTMLProgressElement;
  const progressText = document.getElementById('export-progress-text')!;
  const btnStart = document.getElementById('export-start') as HTMLButtonElement;
  const btnCancel = document.getElementById('export-cancel') as HTMLButtonElement;

  let exporting = false;
  let abortController: AbortController | null = null;

  function mode(): Mode {
    return (new FormData(form).get('mode') as Mode) ?? 'png';
  }

  function updateModeUi(): void {
    const m = mode();
    for (const node of form.querySelectorAll<HTMLElement>('.video-only')) {
      node.style.display = m === 'png' ? 'none' : '';
    }
    note.textContent =
      m === 'mp4'
        ? 'MP4 (H.264) はアルファなし・幅高は偶数に丸められます'
        : m === 'zip'
          ? 'アルファ付き PNG を 1 フレーム 1 枚で zip にまとめます'
          : '';
  }

  form.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).name === 'mode') updateModeUi();
  });

  dialog.addEventListener('cancel', (e) => {
    if (exporting) e.preventDefault();
  });

  function readSpec(): ExportSpec | null {
    const width = Math.floor(Number(inputWidth.value));
    const height = Math.floor(Number(inputHeight.value));
    const duration = Number(inputDuration.value);
    const fps = Math.floor(Number(inputFps.value));
    const max = deps.renderer.maxTextureSize;

    if (!Number.isFinite(width) || width < 1 || !Number.isFinite(height) || height < 1) {
      alert('解像度が不正です');
      return null;
    }
    if (width > max || height > max) {
      alert(`このGPUで扱える最大解像度は ${max}px です`);
      return null;
    }
    if (mode() !== 'png') {
      if (!Number.isFinite(duration) || duration <= 0) {
        alert('秒数が不正です');
        return null;
      }
      if (!Number.isFinite(fps) || fps < 1 || fps > 120) {
        alert('fps は 1〜120 で指定してください');
        return null;
      }
    }
    return { width, height, duration, fps };
  }

  function setProgress(done: number, total: number): void {
    progressBar.value = done / total;
    progressText.textContent = `${done} / ${total}`;
  }

  async function start(): Promise<void> {
    const spec = readSpec();
    if (!spec) return;
    const m = mode();

    if (m === 'mp4') {
      spec.width = evenSize(spec.width);
      spec.height = evenSize(spec.height);
      if (!(await canEncodeMp4(spec.width, spec.height))) {
        alert(`この解像度 (${spec.width}x${spec.height}) では H.264 エンコードできません`);
        return;
      }
    }
    deps.setDefaults({ ...spec });

    // zip streams to disk — open the picker before rendering (user gesture)
    let zipSink = null;
    if (m === 'zip') {
      const frames = frameCount(spec);
      const estBytes = spec.width * spec.height * 4 * frames * 0.5;
      if (
        estBytes > 1024 ** 3 &&
        !window.showSaveFilePicker &&
        !confirm(`推定 ${Math.round(estBytes / 1024 ** 3)} GB をメモリ上に生成します。続行しますか?`)
      ) {
        return;
      }
      zipSink = await openZipSink(spec);
      if (!zipSink) return; // cancelled
    }

    exporting = true;
    abortController = new AbortController();
    btnStart.disabled = true;
    progressWrap.hidden = false;
    setProgress(0, m === 'png' ? 1 : frameCount(spec));
    deps.loop.suspend();

    try {
      if (m === 'png') {
        await exportPng(deps.renderer, spec.width, spec.height, deps.loop.time);
      } else if (m === 'mp4') {
        await exportMp4(deps.renderer, spec, abortController.signal, setProgress);
      } else {
        await exportZip(deps.renderer, spec, zipSink!, abortController.signal, setProgress);
      }
      dialog.close();
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') {
        alert(`書き出しに失敗しました: ${(e as Error).message}`);
      }
    } finally {
      deps.loop.resume();
      exporting = false;
      abortController = null;
      btnStart.disabled = false;
      progressWrap.hidden = true;
    }
  }

  btnStart.addEventListener('click', () => void start());
  btnCancel.addEventListener('click', () => {
    if (exporting) {
      abortController?.abort();
    } else {
      dialog.close();
    }
  });

  return {
    open() {
      const d = deps.getDefaults();
      inputWidth.value = String(d.width);
      inputHeight.value = String(d.height);
      inputDuration.value = String(d.duration);
      inputFps.value = String(d.fps);
      updateModeUi();
      dialog.showModal();
    },
  };
}
