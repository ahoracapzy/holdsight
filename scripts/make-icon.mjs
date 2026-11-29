// Renders src/renderer/static/assets/logo.svg to build/icon.png (1024x1024) for the installers.
// electron-builder converts this one PNG into .ico (Windows) and .icns (macOS) automatically.
// Needs Playwright:  npm i -D playwright && npx playwright install chromium
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(join(process.env.NODE_PATH || '/opt/node22/lib/node_modules', 'playwright')));
}

const svg = readFileSync(join(root, 'src', 'renderer', 'static', 'assets', 'logo.svg'), 'utf8');
mkdirSync(join(root, 'build'), { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:1024px;height:1024px}</style>${svg}`);
await page.screenshot({ path: join(root, 'build', 'icon.png'), omitBackground: true });
await browser.close();
console.log('Wrote build/icon.png');
