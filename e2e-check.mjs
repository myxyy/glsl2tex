// E2E smoke test: run `npm run build && npm run preview` first, then `node e2e-check.mjs`.
// Uses headless Chromium (SwiftShader WebGL2). Forces the <a download> fallback
// by deleting the File System Access API so downloads can be captured.
import { chromium } from 'playwright';
import { decode } from 'fast-png';
import { unzipSync } from 'fflate';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const OUT = process.env.OUT_DIR ?? 'e2e-out';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

// default headless GL setup loses the WebGL context intermittently — force ANGLE/SwiftShader
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push(String(e)));
const alerts = [];
page.on('dialog', async (d) => {
  alerts.push(d.message());
  await d.accept();
});
await page.addInitScript(() => {
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
});

await page.goto(BASE);
await page.waitForTimeout(1200);

// --- 1. preview renders (non-uniform pixels) ---
{
  const shot = decode(await page.locator('#preview').screenshot());
  let min = 255, max = 0;
  for (let i = 0; i < shot.data.length; i += 97) {
    min = Math.min(min, shot.data[i]);
    max = Math.max(max, shot.data[i]);
  }
  check('preview renders', max - min > 30, `pixel spread ${max - min}`);
}

// --- 2. compile error shows diagnostics, then valid shader recovers ---
async function setEditorSource(src) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.evaluate((text) => document.execCommand('insertText', false, text), src);
    await page.waitForTimeout(700); // debounce + compile
    const current = await page.evaluate(
      () => document.querySelector('.cm-content')?.textContent ?? '',
    );
    if (current.replace(/\s+/g, '') === src.replace(/\s+/g, '')) return;
  }
  throw new Error(`editor source not applied: ${src.slice(0, 40)}...`);
}
{
  await setEditorSource('void mainImage(out vec4 c, in vec2 f) {\n  broken!!\n}');
  const panelVisible = await page.locator('#error-panel').isVisible();
  const hasDiagnostic = (await page.locator('.cm-lintRange-error').count()) > 0;
  check('compile error surfaces', panelVisible && hasDiagnostic,
    `panel=${panelVisible} diagnostic=${hasDiagnostic}`);

  await setEditorSource(
    'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n' +
    '  vec2 uv = fragCoord / iResolution.xy;\n' +
    '  fragColor = vec4(uv.x, 0.25, 1.0 - uv.x, uv.y);\n' + // alpha = vertical ramp
    '}',
  );
  const recovered = await page
    .waitForSelector('#error-panel', { state: 'hidden', timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  check('valid shader clears errors', recovered);
}

async function exportViaDialog(configure) {
  await page.locator('#btn-export').click();
  await configure();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.locator('#export-start').click(),
  ]);
  const file = path.join(OUT, download.suggestedFilename());
  await download.saveAs(file);
  return file;
}

// --- 3. PNG export: exact size, alpha ramp, no premultiply damage ---
{
  const file = await exportViaDialog(async () => {
    await page.locator('#export-width').fill('320');
    await page.locator('#export-height').fill('240');
  });
  const png = decode(fs.readFileSync(file));
  const sizeOk = png.width === 320 && png.height === 240 && png.channels === 4;
  // top row alpha ≈ 255*(239.5/240), bottom row ≈ 255*(0.5/240); red keeps its
  // horizontal ramp even where alpha is tiny (premultiply would crush it)
  const px = (x, y) => png.data.subarray((y * 320 + x) * 4, (y * 320 + x) * 4 + 4);
  const topA = px(160, 0)[3];
  const botA = px(160, 239)[3];
  const alphaOk = topA > 250 && botA < 5;
  const redLeft = px(4, 239)[0];
  const redRight = px(315, 239)[0];
  const rgbOk = Math.abs(redLeft - 4) < 6 && redRight > 245;
  check('png export size+alpha', sizeOk && alphaOk, `a(top)=${topA} a(bottom)=${botA}`);
  check('png rgb survives low alpha', rgbOk, `r@x4=${redLeft} r@x315=${redRight} (expected ~4, ~251)`);
}

// --- 4. MP4 export ---
{
  alerts.length = 0;
  await page.locator('#btn-export').click();
  await page.locator('input[name="mode"][value="mp4"]').check();
  await page.locator('#export-width').fill('320');
  await page.locator('#export-height').fill('240');
  await page.locator('#export-duration').fill('1');
  await page.locator('#export-fps').fill('10');
  const downloadP = page.waitForEvent('download', { timeout: 60_000 }).catch(() => null);
  await page.locator('#export-start').click();
  const download = await downloadP;
  if (download) {
    const file = path.join(OUT, download.suggestedFilename());
    await download.saveAs(file);
    const buf = fs.readFileSync(file);
    const ftyp = buf.subarray(4, 8).toString('ascii') === 'ftyp';
    check('mp4 export', ftyp && buf.length > 1000, `${buf.length} bytes, ftyp=${ftyp}`);
  } else {
    check('mp4 export', false, `no download; alerts: ${alerts.join(' | ') || 'none'}`);
    await page.keyboard.press('Escape').catch(() => {});
    await page.locator('#export-cancel').click().catch(() => {});
  }
}

// --- 5. PNG-sequence zip export ---
{
  const file = await exportViaDialog(async () => {
    await page.locator('input[name="mode"][value="zip"]').check();
    await page.locator('#export-width').fill('160');
    await page.locator('#export-height').fill('120');
    await page.locator('#export-duration').fill('0.5');
    await page.locator('#export-fps').fill('10');
  });
  const entries = unzipSync(new Uint8Array(fs.readFileSync(file)));
  const names = Object.keys(entries).sort();
  const namesOk =
    names.length === 5 && names[0] === 'frame_00000.png' && names[4] === 'frame_00004.png';
  const frame = decode(entries['frame_00000.png']);
  const frameOk = frame.width === 160 && frame.height === 120 && frame.channels === 4;
  check('zip export', namesOk && frameOk, names.join(','));
}

// --- 5.5 image channel texture ---
{
  const { encode } = await import('fast-png');
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) data.set([0, 255, 0, 255], i * 4); // pure green
  const texPath = path.join(OUT, 'tex.png');
  fs.writeFileSync(texPath, encode({ width: size, height: size, data, channels: 4 }));

  await page.locator('.channel-slot input[type=file]').nth(0).setInputFiles(texPath);
  await setEditorSource(
    'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n' +
    '  fragColor = texture(iChannel0, fragCoord / iResolution.xy);\n' +
    '}',
  );
  await page.waitForTimeout(400);
  const shot = decode(await page.locator('#preview').screenshot());
  let green = 0, other = 0, n = 0;
  for (let i = 0; i < shot.data.length; i += shot.channels * 61) {
    green += shot.data[i + 1];
    other += shot.data[i] + shot.data[i + 2];
    n++;
  }
  check('image channel samples', green / n > 200 && other / n < 40,
    `avg g=${(green / n).toFixed(0)} r+b=${(other / n).toFixed(0)}`);
}

// --- 5.6 video channel texture (uses the MP4 exported above; soft check —
//     Playwright's Chromium may lack the H.264 decoder that real Chrome has) ---
{
  const mp4Path = path.join(OUT, 'shader_320x240_1s.mp4');
  if (fs.existsSync(mp4Path)) {
    await page.locator('.channel-slot input[type=file]').nth(1).setInputFiles(mp4Path);
    await setEditorSource(
      'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n' +
      '  fragColor = vec4(texture(iChannel1, fragCoord / iResolution.xy).rgb, 1.0);\n' +
      '}',
    );
    await page.waitForTimeout(800);
    const shot = decode(await page.locator('#preview').screenshot());
    let min = 255, max = 0;
    for (let i = 0; i < shot.data.length; i += 97) {
      min = Math.min(min, shot.data[i]);
      max = Math.max(max, shot.data[i]);
    }
    if (max - min > 30) check('video channel samples', true, `pixel spread ${max - min}`);
    else console.log('WARN  video channel: no picture (likely missing H.264 decode in test Chromium) — 実ブラウザで要手動確認');
    await page.locator('.channel-slot button[title="クリア"]').nth(1).click();
  }
  // restore a colorful shader for the project save/load round-trip below
  await setEditorSource(
    'void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n' +
    '  vec2 uv = fragCoord / iResolution.xy;\n' +
    '  fragColor = vec4(uv.x, 0.25, 1.0 - uv.x, uv.y);\n' +
    '}',
  );
}

// --- 6. project save ---
let projectPath;
{
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#btn-save').click(),
  ]);
  projectPath = path.join(OUT, download.suggestedFilename());
  await download.saveAs(projectPath);
  const proj = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  check(
    'project save',
    proj.app === 'glsl2tex' && proj.version === 1 && typeof proj.shaderSource === 'string',
    `keys: ${Object.keys(proj).join(',')}`,
  );
}

// --- 7. project load round-trip ---
{
  await setEditorSource('void mainImage(out vec4 c, in vec2 f) { c = vec4(1.0); }');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#btn-load').click(),
  ]);
  await chooser.setFiles(projectPath);
  await page.waitForTimeout(800);
  const src = await page.evaluate(() =>
    document.querySelector('.cm-content')?.textContent ?? '');
  check('project load restores shader', src.includes('1.0 - uv.x'), src.slice(0, 60));
}

if (consoleErrors.length) {
  console.log('\nconsole errors:');
  for (const e of consoleErrors) console.log('  ', e);
}
await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
