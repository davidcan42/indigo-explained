/* =========================================================================
   The visitor's drawing. Stored as strokes in frame coordinates (x, y in 0..1,
   y down) so it can be drawn at any size onto any surface: the plate (as an
   exposed latent image, then as ink paste), the blanket (mirrored, as particles
   that fuse with heat) and the paper.
   Every surface that carries the drawing uses the same frame aspect, ASPECT.
   ========================================================================= */
export const ASPECT = 2.2 / 1.54;   // frame width / height
export const LINE = 0.06;           // stroke width, as a fraction of frame height

const strokes = [];
let version = 0;

// "Hi!" and a star, drawn if the visitor asks for it or skips drawing
const DOODLE = (() => {
  const S = [];
  S.push([[0.16, 0.24], [0.16, 0.74]]);
  S.push([[0.36, 0.24], [0.36, 0.74]]);
  S.push([[0.16, 0.49], [0.36, 0.49]]);
  S.push([[0.5, 0.44], [0.5, 0.74]]);
  S.push([[0.5, 0.28], [0.502, 0.3]]);
  S.push([[0.62, 0.22], [0.62, 0.58]]);
  S.push([[0.62, 0.72], [0.622, 0.74]]);
  // five-point star, centre (0.82, 0.42)
  const star = [];
  for (let k = 0; k <= 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 0.075 : 0.18;
    star.push([0.82 + (Math.cos(a) * r) / ASPECT, 0.44 + Math.sin(a) * r]);
  }
  S.push(star);
  // underline swoosh
  const sw = [];
  for (let k = 0; k <= 16; k++) { const t = k / 16; sw.push([0.12 + t * 0.62, 0.87 - Math.sin(t * Math.PI) * 0.05 + t * 0.02]); }
  S.push(sw);
  return S;
})();

export const art = {
  strokes,
  get version() { return version; },
  get empty() { return strokes.length === 0; },
  begin(x, y) { strokes.push([[x, y]]); version++; },
  add(x, y) {
    const s = strokes[strokes.length - 1];
    if (!s) return;
    const p = s[s.length - 1];
    if (Math.hypot((x - p[0]) * ASPECT, y - p[1]) < 0.004) return;
    s.push([x, y]); version++;
  },
  clear() { strokes.length = 0; version++; },
  /** The doodle as a flat list of pen moves, so it can be "drawn" point by point. */
  doodleMoves() {
    const moves = [];
    for (const s of DOODLE) {
      // densify so the laser visibly travels along each stroke
      moves.push({ down: true, p: s[0] });
      for (let i = 1; i < s.length; i++) {
        const [a, b] = [s[i - 1], s[i]];
        const n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * ASPECT, b[1] - a[1]) / 0.025));
        for (let k = 1; k <= n; k++) moves.push({ p: [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n] });
      }
    }
    return moves;
  },
  seed() { strokes.length = 0; for (const s of DOODLE) strokes.push(s.map((p) => p.slice())); version++; },
  /** Points spread along the strokes (frame coordinates), for ink particles to aim at. */
  samples(n = 400) {
    const segs = [];
    let total = 0;
    for (const s of strokes) {
      if (s.length === 1) { segs.push([s[0], s[0], 0.004]); total += 0.004; continue; }
      for (let i = 1; i < s.length; i++) {
        const L = Math.hypot((s[i][0] - s[i - 1][0]) * ASPECT, s[i][1] - s[i - 1][1]);
        segs.push([s[i - 1], s[i], L]); total += L;
      }
    }
    const out = [];
    if (!total) return out;
    for (let k = 0; k < n; k++) {
      let d = ((k + 0.5) / n) * total;
      for (const [a, b, L] of segs) {
        if (d <= L) { const t = L ? d / L : 0; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); break; }
        d -= L;
      }
    }
    return out;
  },
};

/** Draw the strokes into rect {x, y, w, h} of a 2D context. */
export function drawStrokes(ctx, rect, { color = '#000', width = LINE, flipY = false } = {}) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = width * rect.h; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const X = (p) => rect.x + p[0] * rect.w;
  const Y = (p) => rect.y + (flipY ? 1 - p[1] : p[1]) * rect.h;
  for (const s of strokes) {
    ctx.beginPath();
    ctx.moveTo(X(s[0]), Y(s[0]));
    if (s.length === 1) ctx.lineTo(X(s[0]) + 0.01, Y(s[0]));
    for (let i = 1; i < s.length; i++) ctx.lineTo(X(s[i]), Y(s[i]));
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------- ink images, cached per drawing version ---------- */
const cache = new Map();
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/** Solid mask of the drawing, w x h (upright). */
export function mask(w, h) {
  const key = `mask:${w}x${h}:${version}`;
  if (cache.has(key)) return cache.get(key);
  const c = canvas(w, h);
  drawStrokes(c.getContext('2d'), { x: 0, y: 0, w, h }, { color: '#000' });
  const data = c.getContext('2d').getImageData(0, 0, w, h).data;
  const out = { canvas: c, data, w, h };
  for (const k of cache.keys()) if (k.startsWith(`mask:${w}x${h}:`)) cache.delete(k);
  cache.set(key, out);
  return out;
}

// fixed pseudo-random jitter, so particles don't shimmer between redraws
const JIT = Float32Array.from({ length: 4096 }, (_, i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); });

/**
 * Ink as particles that fuse with heat. level 0: separate particles in wet oil;
 * level 1: one continuous film. Returns a w x h canvas (upright).
 */
export function inkImage(w, h, color, level, { cell = 5, oil = true } = {}) {
  const lv = Math.round(level * 20) / 20;
  const key = `ink:${w}x${h}:${color}:${lv}:${cell}:${oil}:${version}`;
  if (cache.has(key)) return cache.get(key);
  const m = mask(w, h);
  const c = canvas(w, h);
  const x = c.getContext('2d');
  // oil sheen around wet ink
  if (oil && lv < 1) {
    x.globalAlpha = 0.28 * (1 - lv);
    drawStrokes(x, { x: 0, y: 0, w, h }, { color: '#9fc4ee', width: LINE * 1.5 });
    x.globalAlpha = 1;
  }
  // the film fades in as the particles fuse
  const film = Math.max(0, (lv - 0.55) / 0.45);
  if (film > 0) { x.globalAlpha = film; drawStrokes(x, { x: 0, y: 0, w, h }, { color }); x.globalAlpha = 1; }
  if (lv < 1) {
    x.fillStyle = color;
    const r = cell * (0.24 + 0.5 * lv);
    let i = 0;
    for (let cy = cell / 2; cy < h; cy += cell) {
      for (let cx = cell / 2; cx < w; cx += cell) {
        i = (i + 1) & 4095;
        const jx = (JIT[i] - 0.5) * cell * 0.7 * (1 - lv), jy = (JIT[(i * 7) & 4095] - 0.5) * cell * 0.7 * (1 - lv);
        const px = Math.min(w - 1, Math.max(0, Math.round(cx + jx))), py = Math.min(h - 1, Math.max(0, Math.round(cy + jy)));
        if (m.data[(py * w + px) * 4 + 3] < 128) continue;
        x.beginPath(); x.arc(cx + jx, cy + jy, r * (0.8 + 0.4 * JIT[(i * 13) & 4095]), 0, Math.PI * 2); x.fill();
      }
    }
  }
  cache.set(key, c);
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  return c;
}

/**
 * Draw rows r0..r1 (frame units, 0 = top of the drawing) of an upright image into a
 * frame rect. flipY mirrors it top to bottom, as it is on the blanket.
 */
export function blitRows(ctx, img, rect, r0 = 0, r1 = 1, { flipY = false } = {}) {
  r0 = Math.max(0, r0); r1 = Math.min(1, r1);
  if (r1 <= r0) return;
  const sy = r0 * img.height, sh = (r1 - r0) * img.height;
  if (!flipY) {
    ctx.drawImage(img, 0, sy, img.width, sh, rect.x, rect.y + r0 * rect.h, rect.w, (r1 - r0) * rect.h);
  } else {
    ctx.save();
    ctx.translate(0, rect.y + rect.h * (1 - r0));
    ctx.scale(1, -1);
    ctx.drawImage(img, 0, sy, img.width, sh, rect.x, 0, rect.w, (r1 - r0) * rect.h);
    ctx.restore();
  }
}
