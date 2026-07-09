import './style.css';
import { DEFAULT_SHADER } from './defaultShader';
import { Renderer } from './gl/renderer';
import { PreviewLoop } from './runtime/previewLoop';
import { createEditor } from './ui/editor';
import { createErrorPanel } from './ui/errorPanel';
import { createChannelsPanel } from './ui/channelsPanel';
import { createToolbar } from './ui/toolbar';
import { createExportDialog } from './ui/exportDialog';
import { saveProject, loadProjectFile } from './project/io';
import type { ExportDefaults, ProjectFile } from './project/model';

const canvas = document.getElementById('preview') as HTMLCanvasElement;

let renderer: Renderer;
try {
  renderer = new Renderer(canvas);
} catch (e) {
  document.body.textContent = (e as Error).message;
  throw e;
}

const loop = new PreviewLoop(renderer, canvas);
const errorPanel = createErrorPanel(document.getElementById('error-panel')!);

canvas.addEventListener('webglcontextlost', () => {
  errorPanel.set('WebGL コンテキストが失われました。ページを再読み込みしてください。');
});

function applyShader(src: string): void {
  const { errors, log } = renderer.setShader(src);
  editor.setShaderErrors(errors);
  errorPanel.set(log);
}

const editor = createEditor(document.getElementById('editor')!, DEFAULT_SHADER, applyShader);
applyShader(DEFAULT_SHADER);

const channels = createChannelsPanel(document.getElementById('channels')!, renderer);

let exportDefaults: ExportDefaults = { width: 1280, height: 720, fps: 30, duration: 5 };

const exportDialog = createExportDialog({
  renderer,
  loop,
  getDefaults: () => exportDefaults,
  setDefaults: (d) => {
    exportDefaults = d;
  },
});

createToolbar({
  loop,
  onExport: () => exportDialog.open(),
  onSave: () => {
    const project: ProjectFile = {
      app: 'glsl2tex',
      version: 1,
      shaderSource: editor.getSource(),
      channels: channels.getConfigs(),
      exportDefaults: { ...exportDefaults },
    };
    void saveProject(project).catch((e) => alert(`保存に失敗しました: ${(e as Error).message}`));
  },
  onLoad: () => {
    void (async () => {
      const project = await loadProjectFile();
      if (!project) return;
      editor.setSource(project.shaderSource);
      applyShader(project.shaderSource);
      exportDefaults = { ...project.exportDefaults };
      for (let i = 0; i < 4; i++) {
        await channels.setChannel(i, project.channels[i] ?? null);
      }
      loop.rewind();
    })().catch((e) => alert(`読み込みに失敗しました: ${(e as Error).message}`));
  },
});
