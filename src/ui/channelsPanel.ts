import type { Renderer } from '../gl/renderer';
import {
  DEFAULT_IMAGE_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  type ChannelFilter,
  type ChannelWrap,
} from '../gl/channels';
import type { ChannelConfig } from '../project/model';
import { blobToDataUrl, dataUrlToBlob } from '../project/io';

export interface ChannelsPanel {
  setChannel(i: number, cfg: ChannelConfig | null): Promise<void>;
  getConfigs(): (ChannelConfig | null)[];
}

interface SlotState {
  cfg: ChannelConfig | null;
  objectUrl: string | null;
}

export function createChannelsPanel(container: HTMLElement, renderer: Renderer): ChannelsPanel {
  const states: SlotState[] = [];
  const applyFns: ((cfg: ChannelConfig | null) => Promise<void>)[] = [];

  for (let i = 0; i < 4; i++) {
    states.push({ cfg: null, objectUrl: null });
    applyFns.push(buildSlot(container, renderer, states, i));
  }

  return {
    setChannel: (i, cfg) => applyFns[i](cfg),
    getConfigs: () => states.map((s) => (s.cfg ? { ...s.cfg } : null)),
  };
}

function buildSlot(
  container: HTMLElement,
  renderer: Renderer,
  states: SlotState[],
  index: number,
): (cfg: ChannelConfig | null) => Promise<void> {
  const slot = renderer.channels[index];
  const state = states[index];

  const root = el('div', 'channel-slot');
  const head = el('div', 'slot-head');
  const title = el('span');
  title.textContent = `iChannel${index}`;
  const btnClear = document.createElement('button');
  btnClear.textContent = '✕';
  btnClear.title = 'クリア';
  head.append(title, btnClear);

  const thumb = el('div', 'thumb');
  const placeholder = el('span', 'placeholder');
  placeholder.textContent = 'クリックで読込';
  thumb.append(placeholder);

  const nameEl = el('div', 'slot-name');
  nameEl.innerHTML = '&nbsp;';

  const opts = el('div', 'slot-opts');
  const selFilter = select(['mipmap', 'linear', 'nearest']);
  selFilter.title = 'フィルタ';
  const selWrap = select(['repeat', 'clamp']);
  selWrap.title = 'ラップ';
  const flipLabel = document.createElement('label');
  const chkFlip = document.createElement('input');
  chkFlip.type = 'checkbox';
  chkFlip.checked = true;
  flipLabel.append(chkFlip, document.createTextNode('flip'));
  opts.append(selFilter, selWrap, flipLabel);

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*,video/*';
  fileInput.hidden = true;

  root.append(head, thumb, nameEl, opts, fileInput);
  container.append(root);

  function syncOptsUi(): void {
    const cfg = state.cfg;
    selFilter.value = cfg?.filter ?? 'mipmap';
    selWrap.value = cfg?.wrap ?? 'repeat';
    chkFlip.checked = cfg?.flipY ?? true;
    nameEl.textContent = cfg ? cfg.name : '';
    if (!cfg) nameEl.innerHTML = '&nbsp;';
  }

  async function apply(cfg: ChannelConfig | null): Promise<void> {
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
      state.objectUrl = null;
    }
    thumb.replaceChildren();
    state.cfg = cfg;

    if (!cfg) {
      slot.clear();
      thumb.append(placeholder);
      syncOptsUi();
      return;
    }

    const blob = dataUrlToBlob(cfg.dataUrl);
    const url = URL.createObjectURL(blob);
    state.objectUrl = url;
    try {
      if (cfg.kind === 'image') {
        const img = new Image();
        img.src = url;
        await img.decode();
        slot.setImage(img, cfg);
        thumb.append(img);
      } else {
        const video = document.createElement('video');
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.src = url;
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error('動画を読み込めませんでした'));
        });
        video.play().catch(() => {});
        slot.setVideo(video, cfg);
        thumb.append(video);
      }
    } catch (e) {
      URL.revokeObjectURL(url);
      state.objectUrl = null;
      state.cfg = null;
      slot.clear();
      thumb.append(placeholder);
      syncOptsUi();
      throw e;
    }
    syncOptsUi();
  }

  thumb.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    const kind = file.type.startsWith('video') ? 'video' : 'image';
    const defaults = kind === 'video' ? DEFAULT_VIDEO_SETTINGS : DEFAULT_IMAGE_SETTINGS;
    const cfg: ChannelConfig = {
      kind,
      name: file.name,
      dataUrl: await blobToDataUrl(file),
      ...defaults,
    };
    try {
      await apply(cfg);
    } catch (e) {
      alert((e as Error).message);
    }
  });

  btnClear.addEventListener('click', () => void apply(null));

  const onSettingsChange = (): void => {
    const cfg = state.cfg;
    if (!cfg) return;
    cfg.filter = selFilter.value as ChannelFilter;
    cfg.wrap = selWrap.value as ChannelWrap;
    cfg.flipY = chkFlip.checked;
    slot.updateSettings(cfg);
  };
  selFilter.addEventListener('change', onSettingsChange);
  selWrap.addEventListener('change', onSettingsChange);
  chkFlip.addEventListener('change', onSettingsChange);

  syncOptsUi();
  return apply;
}

function el(tag: string, className?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function select(options: string[]): HTMLSelectElement {
  const sel = document.createElement('select');
  for (const value of options) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    sel.append(opt);
  }
  return sel;
}
