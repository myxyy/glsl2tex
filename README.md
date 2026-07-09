# glsl2tex

ブラウザ完結型の GLSL シェーダエディタ。ShaderToy 互換の記法でフラグメントシェーダを書いてライブプレビューし、結果を素材として書き出せます。サーバー側は状態を持たない静的サイトです(GitHub Pages 等にそのまま置けます)。

## 機能

- **ライブプレビュー**: 300ms デバウンスで自動再コンパイル。エラーは該当行にインライン表示、コンパイルが壊れている間も直前の正常なシェーダで描画継続
- **PNG 書き出し**: 解像度指定、アルファチャンネル付き(非 premultiply の正確なアルファ)
- **MP4 書き出し**: 解像度・秒数・fps 指定(H.264 のためアルファなし)。WebCodecs によるオフラインレンダリングで実行速度に依存しない決定論的な出力
- **PNG 連番 zip 書き出し**: アルファ付き動画素材用。1 フレーム 1 PNG で zip にまとめて出力
- **素材入力**: 画像・動画ファイルを iChannel0〜3 に読み込み(filter / wrap / flipY 切替可)
- **プロジェクト保存/読込**: シェーダ+設定+素材(base64 埋め込み)を単一 JSON としてローカルファイルに保存

## シェーダ記法

ShaderToy 互換です。`mainImage` を定義してください:

```glsl
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;
    fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);
}
```

利用可能な uniform: `iResolution` `iTime` `iTimeDelta` `iFrame` `iFrameRate` `iMouse` `iDate` `iChannel0..3` `iChannelResolution[4]` `iChannelTime[4]`

WebGL2 / GLSL ES 3.00 なので `texture()` 等の ES 3.0 組み込みが使えます。`#version` は書かないでください(アプリ側で注入されます)。

## 対象ブラウザ

Chrome / Edge(Chromium 系)推奨。書き出しに WebCodecs、ファイル保存に File System Access API を使用します(非対応ブラウザでは通常ダウンロードにフォールバック)。

## 開発

Node.js 22+ が必要です(このリポジトリは nvm 前提)。

```bash
npm install
npm run dev       # 開発サーバー
npm run build     # 型チェック + dist/ へビルド
npm run preview   # ビルド結果の確認サーバー
```

### E2E スモークテスト

ヘッドレス Chromium(Playwright)でプレビュー描画・コンパイルエラー表示・PNG/MP4/zip 書き出し・チャンネル読込・プロジェクト保存/読込を通しで検証します:

```bash
npx playwright install chromium   # 初回のみ
npm run build && npm run preview &
node e2e-check.mjs
```

## 制約・既知の注意点

- MP4 (H.264) はコーデック仕様上アルファチャンネルを持てません。アルファ付き動画が必要な場合は PNG 連番 zip を書き出して After Effects 等で読み込んでください
- MP4 の幅・高さは偶数に自動で丸められます。ハードウェアエンコーダの上限(多くは 4096px)を超える解像度は事前チェックで弾かれます
- 動画チャンネル付きの書き出しは、各フレームで動画をシークするため時間がかかります。フレーム精度は動画のキーフレーム間隔に依存します
- プロジェクト JSON は素材を base64 で埋め込むため、大きい動画を含むとファイルが肥大します(100 MB 超で警告)
