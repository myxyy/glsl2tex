import type { ChannelFilter, ChannelWrap } from '../gl/channels';

export interface ChannelConfig {
  kind: 'image' | 'video';
  /** Original filename, display only. */
  name: string;
  /** data:image/...;base64,... — assets are embedded so the file is self-contained. */
  dataUrl: string;
  filter: ChannelFilter;
  wrap: ChannelWrap;
  flipY: boolean;
}

export interface ExportDefaults {
  width: number;
  height: number;
  fps: number;
  duration: number;
}

export interface ProjectFile {
  app: 'glsl2tex';
  version: 1;
  shaderSource: string;
  channels: (ChannelConfig | null)[];
  exportDefaults: ExportDefaults;
}

export function validateProject(data: unknown): ProjectFile {
  const p = data as Partial<ProjectFile>;
  if (!p || typeof p !== 'object' || p.app !== 'glsl2tex') {
    throw new Error('glsl2tex のプロジェクトファイルではありません');
  }
  if (p.version !== 1) {
    throw new Error(`未対応のプロジェクトバージョンです: ${String(p.version)}`);
  }
  if (typeof p.shaderSource !== 'string') {
    throw new Error('shaderSource がありません');
  }
  if (!Array.isArray(p.channels) || p.channels.length !== 4) {
    throw new Error('channels が不正です');
  }
  for (const ch of p.channels) {
    if (ch === null) continue;
    if (
      (ch.kind !== 'image' && ch.kind !== 'video') ||
      typeof ch.dataUrl !== 'string' ||
      !ch.dataUrl.startsWith('data:')
    ) {
      throw new Error('チャンネル定義が不正です');
    }
  }
  const d = p.exportDefaults;
  if (!d || typeof d.width !== 'number' || typeof d.height !== 'number') {
    throw new Error('exportDefaults が不正です');
  }
  return p as ProjectFile;
}
