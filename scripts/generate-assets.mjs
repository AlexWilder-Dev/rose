// Renders the app icons and iOS splash screens from the same painted rose
// the app uses. Run with the dev server up:  npm run dev  &  npm run assets
// (needs Playwright with Chromium: `npx playwright install chromium` if missing)
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import('playwright'));
}

const BASE = process.env.ROSE_DEV_URL ?? 'http://localhost:5173';
const out = new URL('../public/', import.meta.url).pathname;
mkdirSync(`${out}icons`, { recursive: true });
mkdirSync(`${out}splash`, { recursive: true });

// [cssWidth, cssHeight, dpr]
export const SPLASH = [
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3],
  [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2],
];

const browser = await chromium.launch();
const shot = async (query, w, h, file, transparent = false) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${BASE}/lab/icon.html?${query}&w=${w}&h=${h}`);
  await page.waitForFunction(() => document.title === 'done', null, { timeout: 60000 });
  await page.locator('#c').screenshot({ path: file, omitBackground: transparent });
  await page.close();
  console.log('✓', file.replace(out, 'public/'));
};

await shot('kind=icon', 512, 512, `${out}icons/icon-512.png`);
await shot('kind=icon', 192, 192, `${out}icons/icon-192.png`);
await shot('kind=icon', 180, 180, `${out}icons/apple-touch-icon.png`);
await shot('kind=icon', 64, 64, `${out}icons/favicon-64.png`);
await shot('kind=maskable', 512, 512, `${out}icons/maskable-512.png`);
await shot('kind=badge', 96, 96, `${out}icons/badge-96.png`, true);
for (const [w, h, d] of SPLASH) {
  // JPEG keeps the paper grain without multi-megabyte files
  const page = await browser.newPage({ viewport: { width: w * d, height: h * d } });
  await page.goto(`${BASE}/lab/icon.html?kind=splash&w=${w * d}&h=${h * d}`);
  await page.waitForFunction(() => document.title === 'done', null, { timeout: 60000 });
  const file = `${out}splash/splash-${w * d}x${h * d}.jpg`;
  await page.locator('#c').screenshot({ path: file, type: 'jpeg', quality: 80 });
  await page.close();
  console.log('✓', file.replace(out, 'public/'));
}
await browser.close();
