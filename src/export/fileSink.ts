/**
 * File output helpers: File System Access API (streaming, bounded memory)
 * with <a download> Blob fallback.
 */

export interface FileSink {
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}

interface FileSystemWritable {
  write(data: Blob | Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

declare global {
  interface Window {
    showSaveFilePicker?(options?: SaveFilePickerOptions): Promise<{
      createWritable(): Promise<FileSystemWritable>;
    }>;
    showOpenFilePicker?(options?: {
      types?: { description?: string; accept: Record<string, string[]> }[];
    }): Promise<{ getFile(): Promise<File> }[]>;
  }
}

/**
 * Open a sink for streaming output. Must be called from a user gesture
 * (before any long-running work). Returns null if the user cancelled.
 */
export async function openFileSink(
  suggestedName: string,
  mimeType: string,
  extension: string,
): Promise<FileSink | null> {
  if (window.showSaveFilePicker) {
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ accept: { [mimeType]: [extension] } as Record<string, string[]> }],
      });
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return null;
      throw e;
    }
    const writable = await handle.createWritable();
    return {
      // copy: FileSystemWritableFileStream queues writes and our buffers are reused
      write: (chunk) => writable.write(chunk.slice()),
      close: () => writable.close(),
      abort: () => writable.abort().catch(() => {}),
    };
  }

  // fallback: accumulate in memory, download on close
  const parts: Uint8Array[] = [];
  return {
    write: (chunk) => {
      parts.push(chunk.slice());
      return Promise.resolve();
    },
    close: () => {
      downloadBlob(new Blob(parts as BlobPart[], { type: mimeType }), suggestedName);
      return Promise.resolve();
    },
    abort: () => {
      parts.length = 0;
      return Promise.resolve();
    },
  };
}

/** One-shot save (PNG / MP4 / project JSON). Returns false if cancelled. */
export async function saveBlob(
  blob: Blob,
  suggestedName: string,
  mimeType: string,
  extension: string,
): Promise<boolean> {
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ accept: { [mimeType]: [extension] } as Record<string, string[]> }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (e) {
      const name = (e as DOMException).name;
      if (name === 'AbortError') return false;
      // long encodes exhaust transient user activation — fall back to download
      if (name !== 'SecurityError' && name !== 'NotAllowedError') throw e;
    }
  }
  downloadBlob(blob, suggestedName);
  return true;
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
