/* Personalised sheets: every one different, which is the point of a digital press. */
const NAMES = ['Ana', 'Ben', 'Chloé', 'Dev', 'Emi', 'Farid', 'Grace', 'Hugo', 'Iris', 'Jon', 'Kai', 'Lena', 'Mo', 'Nia', 'Omar', 'Pia', 'Ravi', 'Sofia', 'Tom', 'Uma'];
const INKS = ['#1597d3', '#d42a7f', '#e2ab00', '#2b3242'];
const SPOT = ['#ff6fb1', '#f07a2a', '#45b36b'];

export function drawCard(ctx, w, h, n) {
  const name = NAMES[n % NAMES.length];
  const a = INKS[n % 4], b = INKS[(n + 1 + (n >> 2)) % 4], s = SPOT[n % 3];
  ctx.fillStyle = '#fbfbf7'; ctx.fillRect(0, 0, w, h);
  ctx.save();
  // artwork panel, a different motif per sheet
  const px = w * 0.08, py = h * 0.08, pw = w * 0.84, ph = h * 0.5;
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
  ctx.fillStyle = a; ctx.globalAlpha = 0.16; ctx.fillRect(px, py, pw, ph); ctx.globalAlpha = 1;
  const m = n % 5;
  if (m === 0) { ctx.fillStyle = b; ctx.beginPath(); ctx.arc(px + pw * 0.62, py + ph * 0.45, ph * 0.32, 0, 7); ctx.fill(); ctx.fillStyle = a; ctx.fillRect(px, py + ph * 0.72, pw, ph * 0.3); }
  if (m === 1) { ctx.fillStyle = a; for (let k = 0; k < 6; k++) ctx.fillRect(px + k * pw / 6, py + ph * (0.85 - (k % 3 + 1) * 0.2), pw / 6 - 4, ph); ctx.fillStyle = s; ctx.beginPath(); ctx.arc(px + pw * 0.2, py + ph * 0.25, ph * 0.12, 0, 7); ctx.fill(); }
  if (m === 2) { ctx.fillStyle = b; ctx.beginPath(); ctx.moveTo(px, py + ph); ctx.lineTo(px + pw * 0.45, py + ph * 0.18); ctx.lineTo(px + pw * 0.9, py + ph); ctx.fill(); ctx.fillStyle = a; ctx.beginPath(); ctx.moveTo(px + pw * 0.4, py + ph); ctx.lineTo(px + pw * 0.75, py + ph * 0.4); ctx.lineTo(px + pw * 1.1, py + ph); ctx.fill(); }
  if (m === 3) { ctx.strokeStyle = a; ctx.lineWidth = ph * 0.07; for (let k = 0; k < 5; k++) { ctx.beginPath(); for (let x = 0; x <= pw; x += 6) ctx.lineTo(px + x, py + ph * (0.2 + k * 0.17) + Math.sin(x / pw * 9 + k) * ph * 0.05); ctx.stroke(); } ctx.fillStyle = s; ctx.beginPath(); ctx.arc(px + pw * 0.78, py + ph * 0.3, ph * 0.14, 0, 7); ctx.fill(); }
  if (m === 4) { for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) { ctx.fillStyle = (x + y + n) % 3 ? a : b; ctx.beginPath(); ctx.arc(px + (x + 0.5) * pw / 7, py + (y + 0.5) * ph / 5, ph * 0.075 * (1 + ((x * y + n) % 3) * 0.35), 0, 7); ctx.fill(); } }
  ctx.restore();
  ctx.strokeStyle = '#161b26'; ctx.lineWidth = Math.max(1, w * 0.004); ctx.strokeRect(px, py, pw, ph);
  // personal text
  ctx.fillStyle = '#161b26';
  ctx.font = `italic ${Math.round(h * 0.085)}px "Instrument Serif", Georgia, serif`;
  ctx.fillText(`Hello, ${name}`, px, py + ph + h * 0.11);
  ctx.font = `500 ${Math.round(h * 0.034)}px "Geist Mono", ui-monospace, monospace`;
  ctx.fillStyle = '#4a5263';
  ctx.fillText('THIS SHEET WAS PRINTED FOR YOU', px, py + ph + h * 0.17);
  ctx.fillStyle = a;
  ctx.font = `500 ${Math.round(h * 0.07)}px "Geist Mono", ui-monospace, monospace`;
  ctx.fillText(`No. ${String(n + 1).padStart(4, '0')}`, px, h - h * 0.075);
  // a little barcode, different on every sheet
  ctx.fillStyle = '#161b26';
  let x = w * 0.6;
  for (let k = 0; k < 26; k++) { const bw = 1 + ((n * 7 + k * 13) % 3); if ((n + k * 5) % 4) ctx.fillRect(x, h * 0.84, bw * w * 0.004, h * 0.08); x += (bw + 1.4) * w * 0.004; }
}
