// Clicks every control on every figure in both layouts at three sizes; fails on any page error.
//   node tools/smoke.mjs http://localhost:9081/      (needs the `playwright` package resolvable)
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:9081/';
const b = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
let fails = 0;
for (const m of ['press', 'bid', 'lepx']) for (const layout of ['sheet', 'figure']) for (const [w, h] of [[1440, 900], [1280, 720], [390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (c) => { if (c.type() === 'error') errs.push(c.text()); });
  await p.goto(`${base}figure.html?m=${m}&layout=${layout}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1200);
  const t0 = await p.evaluate(() => window.__sheet.state.theta);
  await p.waitForTimeout(600); await p.screenshot({ path: 'NUL' }).catch(() => {});
  const t1 = await p.evaluate(() => window.__sheet.state.theta);
  const click = async (sel) => { const loc = p.locator(sel); const n = await loc.count(); for (let i = 0; i < n; i++) { const el = loc.nth(i); if (await el.isVisible()) { await el.scrollIntoViewIfNeeded(); await el.click(); await p.waitForTimeout(120); } } };
  await click('#playBtn'); await click('#nextBtn'); await click('#nextBtn'); await click('#prevBtn');
  await click('#slowSeg button'); await click('.tog'); await click('.tog'); await click('.act'); await click('#phaseList li');
  const drive = p.locator('#drive');
  if (await drive.isVisible()) await drive.fill('30');
  const chart = p.locator('#chart');
  if (await chart.count() && await chart.isVisible()) { await chart.scrollIntoViewIfNeeded(); const bb = await chart.boundingBox(); await p.mouse.move(bb.x + bb.width * 0.3, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + bb.width * 0.8, bb.y + bb.height / 2, { steps: 6 }); await p.mouse.up(); }
  await p.screenshot({ path: 'NUL' }).catch(() => {});
  const ok = errs.length === 0 && t1 > t0;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${m.padEnd(5)} ${layout.padEnd(6)} ${w}x${h}  moved ${(t1 - t0).toFixed(1)}°${errs.length ? '  ' + errs.join(' | ') : ''}`);
  await p.close();
}
await b.close();
console.log(fails ? `FAIL: ${fails}` : 'ALL PASS');
process.exit(fails ? 1 : 0);
