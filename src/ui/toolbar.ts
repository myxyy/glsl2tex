import type { PreviewLoop } from '../runtime/previewLoop';

export interface ToolbarHandlers {
  loop: PreviewLoop;
  onSave(): void;
  onLoad(): void;
  onExport(): void;
}

export function createToolbar(h: ToolbarHandlers): void {
  const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
  const btnRewind = document.getElementById('btn-rewind') as HTMLButtonElement;
  const timeDisplay = document.getElementById('time-display')!;

  btnPlay.addEventListener('click', () => {
    btnPlay.textContent = h.loop.toggle() ? '⏸' : '▶';
  });
  btnRewind.addEventListener('click', () => h.loop.rewind());
  h.loop.onFrame = (time) => {
    timeDisplay.textContent = `${time.toFixed(2)}s`;
  };

  document.getElementById('btn-save')!.addEventListener('click', h.onSave);
  document.getElementById('btn-load')!.addEventListener('click', h.onLoad);
  document.getElementById('btn-export')!.addEventListener('click', h.onExport);
}
