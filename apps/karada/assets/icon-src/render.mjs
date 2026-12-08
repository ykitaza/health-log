// アイコンの SVG（このフォルダ）から PNG と ICO を描き出す（apps/karada で node assets/icon-src/render.mjs）。
// 依存を足さないよう、E2E で使う Playwright の Chromium で描く（初めてなら npx playwright install chromium）。
// 地のある絵（icon・背景・favicon など）は透過のない RGB、前景・モノクロ・スプラッシュは透過のある RGBA になる。
// icon.svg は、ログインの画面（cdk/assets/branding/logo.svg）にも写す。
// 認可の画面（services/authorization/presentation/pages.py の ICON）は手で写す
import { chromium } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = (name) => fileURLToPath(new URL(name, import.meta.url));
const app = (name) => fileURLToPath(new URL(`../../${name}`, import.meta.url));
const repo = (name) => fileURLToPath(new URL(`../../../../${name}`, import.meta.url));

/** [SVG, 書き出す先, 大きさ, 透過するか] */
const PNGS = [
  ['icon.svg', app('assets/images/icon.png'), 1024, false],
  ['icon-dev.svg', app('assets/images/icon-dev.png'), 1024, false],
  ['bg.svg', app('assets/images/android-icon-background.png'), 1024, false],
  ['bg-dev.svg', app('assets/images/android-icon-background-dev.png'), 1024, false],
  ['icon.svg', app('assets/images/favicon.png'), 48, false],
  ['fg.svg', app('assets/images/android-icon-foreground.png'), 1024, true],
  ['mono.svg', app('assets/images/android-icon-monochrome.png'), 1024, true],
  ['splash.svg', app('assets/images/splash-icon.png'), 1024, true],
];
/** [書き出す先, 中に入れる大きさ] */
const ICOS = [
  [repo('cdk/assets/branding/favicon.ico'), [16, 32, 48]],
];

const browser = await chromium.launch();
const ctx = await browser.newContext({ deviceScaleFactor: 1 });
const page = await ctx.newPage();
const render = async (svg, size, transparent) => {
  const data = readFileSync(src(svg)).toString('base64');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}img{display:block}</style></head>
<body><img width="${size}" height="${size}" src="data:image/svg+xml;base64,${data}"></body></html>`);
  await page.locator('img').evaluate((img) => img.decode());
  return page.screenshot({ omitBackground: transparent });
};

for (const [svg, out, size, transparent] of PNGS) writeFileSync(out, await render(svg, size, transparent));

// ICO：6 バイトの頭、1 つ 16 バイトの目録、そのあとに PNG をそのまま並べる
for (const [out, sizes] of ICOS) {
  const pngs = [];
  for (const size of sizes) pngs.push(await render('icon.svg', size, false));
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach((png, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(sizes[i] % 256, e);
    head.writeUInt8(sizes[i] % 256, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  writeFileSync(out, Buffer.concat([head, ...pngs]));
}

copyFileSync(src('icon.svg'), repo('cdk/assets/branding/logo.svg'));
await browser.close();
