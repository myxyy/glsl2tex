import { validateProject, type ProjectFile } from './model';
import { saveBlob } from '../export/fileSink';

const SIZE_WARN_BYTES = 100 * 1024 * 1024;

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const meta = dataUrl.slice(0, comma);
  const mime = /data:([^;]+)/.exec(meta)?.[1] ?? 'application/octet-stream';
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Returns false if the user cancelled. */
export async function saveProject(project: ProjectFile): Promise<boolean> {
  const embedded = project.channels.reduce((sum, ch) => sum + (ch ? ch.dataUrl.length : 0), 0);
  if (embedded > SIZE_WARN_BYTES) {
    const mb = Math.round(embedded / 1024 / 1024);
    if (!confirm(`素材の埋め込みサイズが約 ${mb} MB あります。保存しますか?`)) return false;
  }
  const json = JSON.stringify(project);
  return saveBlob(
    new Blob([json], { type: 'application/json' }),
    'project.glsl2tex.json',
    'application/json',
    '.json',
  );
}

/** Returns null if the user cancelled. Throws on invalid file. */
export async function loadProjectFile(): Promise<ProjectFile | null> {
  const file = await pickFile();
  if (!file) return null;
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('JSON として読み込めませんでした');
  }
  return validateProject(data);
}

async function pickFile(): Promise<File | null> {
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: 'glsl2tex project', accept: { 'application/json': ['.json'] } }],
      });
      return await handle.getFile();
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return null;
      throw e;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
