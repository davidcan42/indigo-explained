// Headless stills + console/page error capture (Node port of the kit's shoot.py).
//   node tools/shoot.mjs --url http://localhost:9081/press.html --out shots --sizes 1440x900,390x844 --theta 59180 --name press
// Needs the `playwright` package resolvable (set NODE_PATH or run from a folder that has it).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://localhost:9081/press.html');
const out = arg('out', 'shots');
const name = arg('name', 'shot');
const sizes = arg('sizes', '1440x900').split(',').map((s) => s.split('x').map(Number));
const thetas = (arg('theta', '') || '').split(',').filter(Boolean).map(Number);
const settle = +arg('settle', 2600);
const full = process.argv.includes('--full');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
let errors = 0;
for (const [w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { errors++; console.log(`[pageerror ${w}x${h}] ${e.message}`); });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { if (m.type() === 'error') errors++; console.log(`[console.${m.type()} ${w}x${h}] ${m.text().slice(0, 400)}`); } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(settle);
  const list = thetas.length ? thetas : [null];
  for (const t of list) {
    if (t != null) {
      await page.evaluate((th) => { const s = window.__sheet; if (!s) return; s.setPlaying(false); s.state.tween = null; s.state.theta = th; }, t);
      await page.waitForTimeout(500);
    }
    const file = `${out}/${name}-${w}x${h}${t != null ? `-t${t}` : ''}.png`;
    await page.screenshot({ path: file }); await page.waitForTimeout(150);   // headless only ticks frames on capture
    await page.screenshot({ path: file, fullPage: full });
    console.log('wrote', file);
  }
  await page.close();
}
await browser.close();
console.log(errors ? `FAIL: ${errors} error(s)` : 'OK: no page errors');
process.exit(errors ? 1 : 0);
