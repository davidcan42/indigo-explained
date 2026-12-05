/* =========================================================================
   Mechanism: HP Indigo LEP print engine, sheetfed, multi-shot CMYK.
   Side section through a Series 3/4 style engine (HP Indigo 7K / 12000 / 18K family).

   Driver variable theta = impression-drum degrees. One separation (one "frame")
   passes the impression nip every 360 degrees, so one 4-colour sheet = 1440.

   Geometry follows the published layout: PIP and blanket (ITM) drums are each two
   frames round, the impression drum one frame. PIP turns counter-clockwise, laser at
   12 o'clock, charge roller about 1-2 o'clock, BIDs from 10 down to 6 o'clock,
   pre-transfer erase near 5, blanket nip near 4:30, cleaning station near 3.
   Sources: HP LEP/LEPx white paper (2020), Lee, Gila & Tagansky (2011),
   Tagansky (2012), HP Indigo 7000 User Guide (2008). See research.html.

   Every colour on every surface (plate, blanket, paper) is computed from theta in a
   shader, so scrubbing, stepping and slow motion stay exact.
   ========================================================================= */
import { D2R, mod, clamp01, smooth } from '../kit.js';

// ---------- process colours (they double as the phase hues) ----------
const INK = { c: '#1597d3', m: '#d42a7f', y: '#e2ab00', k: '#4a5263' };
const SEP = ['cyan', 'magenta', 'yellow', 'black'];
const SPARE = [{ name: 'white', hex: '#f4f6f9' }, { name: 'silver', hex: '#b9c1cc' }, { name: 'fluorescent pink', hex: '#ff6fb1' }];

// ---------- geometry (1 unit is about 170 mm) ----------
const RP = 1.0;                 // PIP drum radius: two frames round
const RI = 1.0;                 // blanket (ITM) drum: two frames round
const RC = 0.5;                 // impression drum: one frame round
const RS = RC + 0.006;          // sheet radius on the impression drum
const WD = 2.0;                 // drum face width
const GAP = 0.08;               // part of each frame left blank (gripper, plate seam)
const A_CLEAN = 12, A_CHARGE = 50, A_LASER = 90, A_ERASE = 297, A_NIP = 315;   // PIP stations (deg)
const BID_A = [150, 170, 190, 210, 230, 250, 270];                             // seven BID stations
const ITM_IN = 135, ITM_OUT = 305;  // on the blanket: plate nip, impression nip (ITM turns clockwise)
const IMP_NIP = 125;                // on the impression drum (turns counter-clockwise)
const F_ANG = 30, D_ANG = 160;      // gripper takes the sheet at F, hands it to delivery at D
const LEG_ITM = 2 * mod(ITM_IN - ITM_OUT, 360);                       // 380: theta-deg from plate nip to paper
const dPIP = (w) => 2 * mod(A_NIP - w, 360) + LEG_ITM;                 // theta-deg until a plate point reaches paper
const D_LASER = dPIP(A_LASER);                                          // 830
const IC = [(RP + RI + 0.004) * Math.cos(-45 * D2R), (RP + RI + 0.004) * Math.sin(-45 * D2R)];
const CC = [IC[0] + (RI + RC + 0.012) * Math.cos(-55 * D2R), IC[1] + (RI + RC + 0.012) * Math.sin(-55 * D2R)];
const YP = -3.55;               // paper level on feeder and stacker
const X1 = 3.6;                 // front edge of the feeder pile
const XEND = -2.35;             // front edge of a sheet resting on the stacker
const VS = RS * D2R;            // sheet travel per theta degree
const LS = (1 - GAP) * 360 * VS;   // sheet length: one frame minus the gap
const SHEET_W = 1.9;
const SEP_PER_HOUR_MAX = 14400; // HP Indigo 7000: 14,400 separations an hour in every mode

// frame bookkeeping: frame k reaches the impression nip during theta in [360k, 360k + 360)
function frameAt(theta, d) {
  const p = (theta + d) / 360, k = Math.floor(p);
  return { k, sep: mod(k, 4), rho: p - k, sheet: Math.floor(k / 4) };
}
function bidEngage(j, theta) {
  if (j > 3) return 0;
  const { sep, rho } = frameAt(theta, dPIP(BID_A[j]));
  let e = 0;
  if (sep === j) e = 1 - smooth(0.925, 0.995, rho);
  if (mod(sep + 1, 4) === j) e = Math.max(e, smooth(0.925, 0.995, rho));
  return e;
}
// voltage on one image dot of the plate, by its position around the drum
function plateVolts(w) {
  w = mod(w, 360);
  if (w < A_CLEAN) return 20 * (1 - smooth(0, A_CLEAN, w));
  if (w < A_CHARGE) return 0;
  if (w < A_LASER) return 950 * smooth(A_CHARGE, A_CHARGE + 6, w);
  if (w < A_NIP) return 950 - 900 * smooth(A_LASER, A_LASER + 3, w);
  return 50 - 30 * smooth(A_NIP, A_NIP + 4, w);
}
const SPOT0 = 40;   // where the tracked plate dot sits on the drum at theta 0

// ---------- the shared look of printed matter (GLSL) ----------
const GLSL_COMMON = /* glsl */`
uniform sampler2D uArt;   // r = cyan, g = magenta, b = yellow coverage
uniform sampler2D uArtK;  // r = black coverage
uniform vec3 uInk[4];
float bitOf(float code, float b) { return mod(floor(code / pow(2.0, b)), 2.0); }
float bar(vec2 q, vec2 a, vec2 b, float t) {
  vec2 lo = min(a, b) - t, hi = max(a, b) + t;
  return step(lo.x, q.x) * step(q.x, hi.x) * step(lo.y, q.y) * step(q.y, hi.y);
}
float digit(vec2 q, float d) {
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  float c = d < 0.5 ? 63.0 : d < 1.5 ? 6.0 : d < 2.5 ? 91.0 : d < 3.5 ? 79.0 : d < 4.5 ? 102.0
          : d < 5.5 ? 109.0 : d < 6.5 ? 125.0 : d < 7.5 ? 7.0 : d < 8.5 ? 127.0 : 111.0;
  float t = 0.075, m = 0.0;
  m = max(m, bitOf(c, 0.0) * bar(q, vec2(0.28, 0.9), vec2(0.72, 0.9), t));
  m = max(m, bitOf(c, 1.0) * bar(q, vec2(0.78, 0.55), vec2(0.78, 0.85), t));
  m = max(m, bitOf(c, 2.0) * bar(q, vec2(0.78, 0.15), vec2(0.78, 0.45), t));
  m = max(m, bitOf(c, 3.0) * bar(q, vec2(0.28, 0.1), vec2(0.72, 0.1), t));
  m = max(m, bitOf(c, 4.0) * bar(q, vec2(0.22, 0.15), vec2(0.22, 0.45), t));
  m = max(m, bitOf(c, 5.0) * bar(q, vec2(0.22, 0.55), vec2(0.22, 0.85), t));
  m = max(m, bitOf(c, 6.0) * bar(q, vec2(0.28, 0.5), vec2(0.72, 0.5), t));
  return m;
}
// variable data: every sheet carries its own serial number in the black separation
float serial(vec2 uv, float n) {
  n = mod(abs(n), 1000.0);
  vec2 o = vec2(0.745, 0.085), cell = vec2(0.058, 0.15);
  float m = 0.0;
  for (int i = 0; i < 3; i++) {
    float d = i == 0 ? floor(n / 100.0) : i == 1 ? mod(floor(n / 10.0), 10.0) : mod(n, 10.0);
    m = max(m, digit((uv - o - vec2(float(i) * (cell.x + 0.012), 0.0)) / cell, d));
  }
  return m;
}
float coverage(int sep, vec2 uv, float sheet) {
  if (uv.x < 0.0 || uv.x > 1.0) return 0.0;
  uv.y = 1.0 - uv.y;   // art is authored right-reading on paper; plate and blanket follow by contact
  vec4 a = texture2D(uArt, uv);
  if (sep == 0) return a.r;
  if (sep == 1) return a.g;
  if (sep == 2) return a.b;
  return max(texture2D(uArtK, uv).r, serial(uv, sheet));
}
float lit(vec3 n) { return 0.86 + 0.14 * max(dot(normalize(n), normalize(vec3(0.35, 0.8, 0.5))), 0.0); }
`;
const VERT_DRUM = /* glsl */`
attribute float aAng;
attribute float aV;
varying float vAng; varying float vV; varying vec3 vN;
void main() {
  vAng = aAng; vV = aV; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG_PIP = /* glsl */`
${GLSL_COMMON}
uniform float uRot, uTh, uBase;
uniform float uBidA[4];
varying float vAng; varying float vV; varying vec3 vN;
const float GAP = ${GAP.toFixed(3)};
void main() {
  float w = mod(vAng + uRot, 360.0);
  vec3 bare = vec3(0.886, 0.906, 0.871), charged = vec3(0.835, 0.878, 0.945), latent = vec3(0.60, 0.66, 0.76);
  float d = 2.0 * mod(${A_NIP.toFixed(1)} - w, 360.0) + ${LEG_ITM.toFixed(1)};
  float p = (uTh + d) / 360.0, k = floor(p), rho = fract(p);
  int sep = int(mod(k, 4.0) + 0.5);
  float c = rho < 1.0 - GAP ? coverage(sep, vec2(rho / (1.0 - GAP), vV), uBase + floor(k / 4.0)) : 0.0;
  vec3 col = bare;
  if (w >= ${A_CHARGE.toFixed(1)} && w < ${A_LASER.toFixed(1)}) col = charged;
  else if (w >= ${A_LASER.toFixed(1)} && w < ${A_NIP.toFixed(1)}) {
    col = w < uBidA[sep] ? mix(charged, latent, c) : mix(charged, uInk[sep], c);
  } else {
    // just after the blanket nip: a faint trace of ink and oil until the cleaning station
    float k2 = k - 2.0;
    int sep2 = int(mod(k2, 4.0) + 0.5);
    float c2 = rho < 1.0 - GAP ? coverage(sep2, vec2(rho / (1.0 - GAP), vV), uBase + floor(k2 / 4.0)) : 0.0;
    float before = (w >= ${A_NIP.toFixed(1)} || w < ${A_CLEAN.toFixed(1)}) ? 1.0 : 0.0;
    col = mix(bare, uInk[sep2], 0.16 * c2 * before);
  }
  gl_FragColor = vec4(col * lit(vN), 1.0);
}`;
const FRAG_ITM = /* glsl */`
${GLSL_COMMON}
uniform float uRot, uTh, uBase;
varying float vAng; varying float vV; varying vec3 vN;
const float GAP = ${GAP.toFixed(3)};
void main() {
  float w = mod(vAng + uRot, 360.0);
  vec3 col = vec3(0.79, 0.82, 0.87);           // blanket rubber
  float di = mod(w - ${ITM_OUT.toFixed(1)}, 360.0);
  if (di < ${(LEG_ITM / 2).toFixed(1)}) {
    float p = (uTh + 2.0 * di) / 360.0, k = floor(p), rho = fract(p);
    int sep = int(mod(k, 4.0) + 0.5);
    float c = rho < 1.0 - GAP ? coverage(sep, vec2(rho / (1.0 - GAP), vV), uBase + floor(k / 4.0)) : 0.0;
    col = mix(col, uInk[sep], 0.96 * c);
  }
  gl_FragColor = vec4(col * lit(vN), 1.0);
}`;
const VERT_SHEET = /* glsl */`
attribute float aRho;
attribute float aV;
varying float vRho; varying float vV;
void main() {
  vRho = aRho; vV = aV;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG_SHEET = /* glsl */`
${GLSL_COMMON}
uniform float uLocal, uSheet;
varying float vRho; varying float vV;
const float GAP = ${GAP.toFixed(3)};
void main() {
  float n = clamp(floor((uLocal - 360.0 * vRho) / 360.0) + 1.0, 0.0, 4.0);
  vec2 uv = vec2(vRho / (1.0 - GAP), vV);
  vec3 col = vec3(0.985, 0.985, 0.975);
  for (int j = 0; j < 4; j++) {
    if (float(j) < n) col *= mix(vec3(1.0), uInk[j], 0.97 * coverage(j, uv, uSheet));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- the artwork, as four separations ----------
function makeArt(THREE) {
  const W = 1024, H = 672;
  const X = (u) => u * W, Y = (v) => (1 - v) * H;
  const cmy = document.createElement('canvas'); cmy.width = W; cmy.height = H;
  const g = cmy.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const fill = (rgb, draw) => { g.fillStyle = `rgb(${rgb})`; g.beginPath(); draw(); g.fill(); };
  const poly = (pts) => () => { pts.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v)))); g.closePath(); };
  const hills = (base, amp, ph, freq) => { const p = [[0.05, 0.06]]; for (let u = 0.05; u <= 0.951; u += 0.01) p.push([u, base + amp * Math.sin(u * freq + ph)]); p.push([0.95, 0.06]); return p; };
  fill('80,0,0', poly([[0.05, 0.4], [0.95, 0.4], [0.95, 0.95], [0.05, 0.95]]));         // sky, light cyan
  fill('55,0,0', poly([[0.05, 0.72], [0.95, 0.72], [0.95, 0.95], [0.05, 0.95]]));       // deeper sky at the top
  fill('0,0,255', () => g.arc(X(0.7), Y(0.66), 0.13 * H, 0, Math.PI * 2));               // sun: yellow
  fill('0,150,0', () => g.arc(X(0.7), Y(0.66), 0.13 * H, 0, Math.PI * 2));               //      plus magenta = orange
  fill('110,120,0', poly([[0.05, 0.4], [0.2, 0.58], [0.33, 0.47], [0.48, 0.64], [0.62, 0.45], [0.95, 0.4]]));  // far mountains
  fill('200,0,255', poly(hills(0.33, 0.06, 0.4, 9)));                                    // green hills (cyan + yellow)
  fill('0,70,200', poly(hills(0.2, 0.05, 2.1, 13)));                                     // warm field (yellow + some magenta)
  fill('255,0,0', poly([[0.05, 0.06], [0.42, 0.06], [0.34, 0.15], [0.05, 0.15]]));      // lake, full cyan
  fill('0,255,0', poly([[0.05, 0.84], [0.5, 0.84], [0.5, 0.95], [0.05, 0.95]]));        // title band, magenta
  g.globalCompositeOperation = 'source-over';

  const kc = document.createElement('canvas'); kc.width = W; kc.height = H;
  const k = kc.getContext('2d');
  k.fillStyle = '#000'; k.fillRect(0, 0, W, H);
  k.strokeStyle = '#fff'; k.fillStyle = '#fff';
  k.lineWidth = 5;
  k.strokeRect(X(0.05), Y(0.95), X(0.9), (0.89) * H);
  k.font = `600 ${Math.round(0.065 * H)}px Geist, Arial, sans-serif`;
  k.textBaseline = 'middle';
  k.fillText('LIQUID ELECTROPHOTOGRAPHY', X(0.07), Y(0.895));
  k.lineWidth = 3;
  k.beginPath(); for (let u = 0.05; u <= 0.951; u += 0.01) { const v = 0.33 + 0.06 * Math.sin(u * 9 + 0.4); u === 0.05 ? k.moveTo(X(u), Y(v)) : k.lineTo(X(u), Y(v)); } k.stroke();
  k.font = `500 ${Math.round(0.07 * H)}px Geist Mono, monospace`;
  k.fillText('No.', X(0.665), Y(0.16));
  k.lineWidth = 3; k.strokeRect(X(0.73), Y(0.255), X(0.215), Y(0.065) - Y(0.255));
  const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
  return { cmy: tex(cmy), k: tex(kc) };
}

export default {
  id: 'press',
  meta: {
    pageTitle: 'How an HP Indigo Press Prints | Inkworks',
    fig: 'Fig. 01',
    caption: 'HP Indigo LEP engine · sheetfed · multi-shot CMYK · side section',
    title: 'How an HP Indigo press <em>prints a sheet</em>',
    lede: 'A laser draws each colour as electric charge, a liquid ink jumps onto it, and a hot blanket hands the whole ink film to the paper. One engine, one colour per turn.',
    titleBlock: { title: 'LEP print engine', dwg: 'HPI-LEP-001', scale: '1 : 8.5' },
    alt: 'Interactive 3D side section of an HP Indigo liquid electrophotography print engine with plate, ink developers, blanket and impression drums',
    layout: 'sheet',
    home: { href: 'index.html', label: 'Indigo, explained' },
  },
  cycle: 1440,
  start: 1440 * 41 + 140,
  phases: [
    { name: 'Cyan pass', nick: 'first', list: 'Cyan', short: 'CYAN', key: 'Cyan on paper', color: INK.c,
      text: 'The gripper has pulled a fresh sheet onto the impression drum and rolls it through the blanket nip. The hot cyan film lets go of the blanket and sticks to the cooler paper, all of it. Upstream, the laser is already writing yellow and black.' },
    { name: 'Magenta pass', nick: 'second', list: 'Magenta', short: 'MAGENTA', key: 'Magenta', color: INK.m,
      text: 'The gripper never lets go, so the sheet comes round again and magenta lands exactly on the cyan. The drum, not the paper, keeps the colours in register. This is multi-shot: one colour per turn, four turns for four colours.' },
    { name: 'Yellow pass', nick: 'third', list: 'Yellow', short: 'YELLOW', key: 'Yellow', color: INK.y,
      text: 'Yellow goes down. Each layer is under a micron thick and almost dry: the heated blanket has boiled most of the oil out, leaving a tacky melt rather than wet ink. On the plate, the cyan for the next sheet is already being developed.' },
    { name: 'Black pass', nick: 'last', list: 'Black', short: 'BLACK', key: 'Black', color: INK.k,
      text: 'Black goes last and can say something different on every sheet: watch the serial number. Part way round, the gripper hands the sheet\'s front edge to the delivery while its tail is still printing, then grabs the next sheet just in time.' },
  ],
  instances: { count: 1, label: 'Sheet on the drum', short: 'Sheet', offset: [0] },
  driver: {
    inputLabel: 'Press speed',
    inputHint: 'Separations per hour. An HP Indigo 7000 makes 14,400 whether it prints one colour or four.',
    input: 0.85,
    target: (x) => 3600 + (SEP_PER_HOUR_MAX - 3600) * x,
    inputFormat: (x) => `${Math.round((3600 + (SEP_PER_HOUR_MAX - 3600) * x) / 100) * 100} sep/h`,
    inertia: 1.6,
    degPerSec: (sph) => (sph / 3600) * 360,
  },
  speeds: [240, 60, 12, 1],
  speed: 60,
  gauge: { max: 4000, minor: 250, major: 1000, tick: (v) => (v ? `${v / 1000}k` : '0'), label: 'SHEETS / HOUR · 4/0', unit: 'sph',
    value: (s) => s.rate / 4, readout: (v) => Math.round(v / 10) * 10 },
  plot: { label: 'Voltage on one dot of the plate', x: (phi) => phi / 1440, y: (phi) => plateVolts(SPOT0 + phi / 2),
    yUnit: '−V', xTicks: ['0°', 'one sheet = two plate turns', '1440°'], yMin: 1000 },
  chart: { label: 'Sheet chart', note: 'Each turn of the impression drum lays one colour. Ticks: sheet handed to delivery, next sheet gripped. Drag to scrub.',
    markers: [{ at: 1080 + (D_ANG - IMP_NIP), kind: 'tick' }, { at: 1440 - (IMP_NIP - F_ANG), kind: 'tick' }] },
  layers: [
    { key: 'housings', label: 'Housings', on: true },
    { key: 'paper', label: 'Paper path', on: true },
    { key: 'beams', label: 'Laser', on: true },
  ],
  view: { target: [2.05, -0.8, 0], dir: [0.3, 0.5, 1], radius: 4.4, radiusFigure: 4.5, radiusCompact: 4.8, minDist: 6, maxDist: 45,
    box: [[-2.45, -3.95, -1.15], [6.55, 2.35, 1.15]] },
  compactCallouts: [1, 2, 3, 4, 6, 8],
  // close-ups of single parts: the live views on index.html and figure.html?m=press&part=<key>
  // target/dir/radius frame the part; speed is theta-degrees per second; t0 offsets the start
  spots: {
    pip:        { label: 'Photo imaging plate', target: [0, 0, 0.2], dir: [0.75, 0.7, 0.8], radius: 1.25, speed: 40, t0: 0, housings: false },
    charge:     { label: 'Charge roller', target: [0.7, 0.84, 0.4], dir: [0.9, 0.6, 0.7], radius: 0.55, speed: 18, t0: 0, housings: false },
    laser:      { label: 'Laser writing head', target: [0.05, 1.55, 0.2], dir: [0.9, 0.35, 0.8], radius: 0.85, speed: 8, t0: 60 },
    bids:       { label: 'Binary ink developers', target: [-1.1, -0.4, 0.2], dir: [-0.9, -0.1, 0.8], radius: 1.05, speed: 70, t0: 0, housings: false },
    erase:      { label: 'Pre-transfer erase', target: [0.42, -0.98, 0.45], dir: [-0.15, -0.6, 1], radius: 0.72, speed: 18, t0: 0, housings: false },
    itm:        { label: 'Blanket drum', target: [1.5, -1.35, 0.2], dir: [0.8, 0.5, 0.8], radius: 1.45, speed: 30, t0: 0, housings: false },
    impression: { label: 'Impression drum', target: [2.3, -2.6, 0.2], dir: [0.8, 0.2, 0.8], radius: 1.0, speed: 45, t0: 0, housings: false },
    clean:      { label: 'Cleaning station', target: [1.1, 0.25, 0.3], dir: [1, 0.3, 0.6], radius: 0.6, speed: 18, t0: 0, housings: false },
    feeder:     { label: 'Feeder', target: [4.5, -3.3, 0], dir: [0.5, 0.7, 0.8], radius: 1.9, speed: 120, t0: 0, housings: false },
    delivery:   { label: 'Spectro and stacker', target: [0.2, -3.35, 0.2], dir: [0.3, 0.75, 0.8], radius: 1.7, speed: 120, t0: 0, housings: false },
  },

  build(kit, { state }) {
    const { THREE, part, ghost, toon, M, lineMat, markLine, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const zCyl = (r, len, seg = 48) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
    const polar = (cx, cy, r, a) => [cx + r * Math.cos(a * D2R), cy + r * Math.sin(a * D2R)];
    const sector = (r0, r1, a0, a1, depth) => {
      const s = new THREE.Shape();
      s.absarc(0, 0, r1, a0 * D2R, a1 * D2R, false);
      s.absarc(0, 0, r0, a1 * D2R, a0 * D2R, true);
      return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -depth / 2);
    };
    const art = makeArt(THREE);
    const inkCols = [INK.c, INK.m, INK.y, INK.k].map((h) => new THREE.Color(h));
    const common = () => ({ uArt: { value: art.cmy }, uArtK: { value: art.k }, uInk: { value: inkCols } });

    /* drum skin: a cylinder shell with its own angle attribute, so shaders know where every texel is */
    function skinGeo(r, len, seg = 360) {
      const pos = [], nrm = [], ang = [], vv = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * 360, c = Math.cos(a * D2R), s = Math.sin(a * D2R);
        for (let j = 0; j <= 1; j++) { pos.push(r * c, r * s, (j - 0.5) * len); nrm.push(c, s, 0); ang.push(a); vv.push(j); }
      }
      for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('aAng', new THREE.Float32BufferAttribute(ang, 1));
      g.setAttribute('aV', new THREE.Float32BufferAttribute(vv, 1));
      g.setIndex(idx);
      return g;
    }
    const housings = new THREE.Group(); root.add(housings);
    const beams = new THREE.Group(); root.add(beams);
    const paper = new THREE.Group(); root.add(paper);

    /* ================= PIP: photo imaging plate on the imaging drum ================= */
    const pip = new THREE.Group(); root.add(pip);
    pip.add(part(zCyl(RP - 0.012, WD + 0.04, 72), M.alloy));
    const pipUni = { ...common(), uRot: { value: 0 }, uTh: { value: 0 }, uBase: { value: 0 }, uBidA: { value: BID_A.slice(0, 4) } };
    const pipSkin = new THREE.Mesh(skinGeo(RP, WD - 0.08), new THREE.ShaderMaterial({ uniforms: pipUni, vertexShader: VERT_DRUM, fragmentShader: FRAG_PIP, side: THREE.DoubleSide }));
    pip.add(pipSkin);
    const pipAxle = part(zCyl(0.12, WD + 0.5, 24), M.dark); pip.add(pipAxle);
    const seam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(RP + 0.004, 0, -WD / 2 + 0.04), new THREE.Vector3(RP + 0.004, 0, WD / 2 - 0.04)]), new THREE.LineBasicMaterial({ color: 0xe5482f }));
    const seamG = new THREE.Group(); seamG.add(seam); seamG.rotation.z = -GAP * 90 * D2R; pip.add(seamG);   // plate seam sits in a frame gap
    const pipMark = markLine(0.22, 0.14); pipMark.position.z = WD / 2 + 0.03; pip.add(pipMark);

    /* ================= charge roller (+ balancing roller) ================= */
    const CR = 0.09;
    const [crx, cry] = polar(0, 0, RP + CR + 0.004, A_CHARGE);
    const charge = new THREE.Group(); charge.position.set(crx, cry, 0); root.add(charge);
    charge.add(part(zCyl(CR, WD - 0.04, 32), M.dark));
    const crMark = markLine(0.06, 0.03); crMark.position.z = WD / 2; charge.add(crMark);
    const [brx, bry] = polar(crx, cry, CR + 0.055 + 0.003, A_CHARGE + 15);
    const balance = part(zCyl(0.055, WD - 0.1, 24), M.steel); balance.position.set(brx, bry, 0); root.add(balance);
    const chargeHood = ghost(sector(RP + 0.03, RP + 0.32, A_CHARGE - 13, A_CHARGE + 16, WD + 0.1)); housings.add(chargeHood);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x8dbcf2, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    const chargeGlow = new THREE.Mesh(sector(RP + 0.002, RP + 0.03, A_CHARGE - 3, A_CHARGE + 3, WD - 0.1), glowMat); root.add(chargeGlow);

    /* ================= laser writing head ================= */
    const head = new THREE.Group(); head.position.set(0, 1.92, 0); root.add(head);
    const headBox = ghost(new THREE.BoxGeometry(1.15, 0.62, WD + 0.3)); housings.add(headBox); headBox.position.copy(head.position);
    const poly = part(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 6).rotateZ(Math.PI / 2), M.valve); poly.position.set(0, 0.08, 0); head.add(poly);
    const motor = part(xCylG(THREE, 0.08, 0.16), M.dark); motor.position.set(0.13, 0.08, 0); head.add(motor);
    const diode = part(new THREE.BoxGeometry(0.22, 0.12, 0.16), M.dark); diode.position.set(0.38, 0.17, 0.72); head.add(diode);
    const lens = part(new THREE.BoxGeometry(0.1, 0.07, WD - 0.1), M.glass, { outline: false }); lens.position.set(0, -0.3, 0); head.add(lens);
    const lensEdges = ghost(new THREE.BoxGeometry(0.1, 0.07, WD - 0.1)); lensEdges.position.copy(lens.position); head.add(lensEdges);
    const BEAMS = 4;
    const beamMat = new THREE.LineBasicMaterial({ color: 0xe5482f, transparent: true, opacity: 0.9 });
    const beamGeo = new THREE.BufferGeometry(); beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((BEAMS * 2 + 2) * 3), 3));
    const beamLines = new THREE.LineSegments(beamGeo, beamMat); beams.add(beamLines);
    const spot = kit.flash(0.22); spot.material.opacity = 0.9; beams.add(spot);

    /* ================= seven Binary Ink Developers ================= */
    const bidCols = [INK.c, INK.m, INK.y, INK.k, ...SPARE.map((s) => s.hex)];
    const BR = 0.1;
    const bids = BID_A.map((a, j) => {
      const g = new THREE.Group(); g.rotation.z = a * D2R; root.add(g);
      const slide = new THREE.Group(); g.add(slide);
      const inkC = new THREE.Color(bidCols[j]);
      const devMat = toon(new THREE.Color(bidCols[j]).lerp(new THREE.Color('#c3ccd8'), j < 4 ? 0.15 : 0.35).getHex());
      const dev = new THREE.Group(); dev.position.set(RP + BR + 0.004, 0, 0); slide.add(dev);
      const devRoll = part(zCyl(BR, WD - 0.06, 36), devMat); dev.add(devRoll);
      const dm = markLine(0.05, BR - 0.06); dm.position.z = WD / 2; devRoll.add(dm);
      const at = (ang, dist) => [dev.position.x + dist * Math.cos(ang * D2R), dist * Math.sin(ang * D2R)];
      const sq = part(zCyl(0.045, WD - 0.1, 24), M.steel); sq.position.set(...at(-100, BR + 0.047), 0); slide.add(sq);
      const cl = part(zCyl(0.05, WD - 0.1, 24), M.steel); cl.position.set(...at(78, BR + 0.052), 0); slide.add(cl);
      const sp = part(zCyl(0.06, WD - 0.1, 24), toon('#e6dcc6')); sp.position.set(...at(40, BR + 0.11 + 0.052 + 0.06), 0); slide.add(sp);
      const el = part(sector(BR + 0.03, BR + 0.05, -70, 18, WD - 0.12), M.copper); el.position.copy(dev.position); slide.add(el);
      const pool = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, WD - 0.2), new THREE.MeshBasicMaterial({ color: inkC, transparent: true, opacity: j < 4 ? 0.42 : 0.3, depthWrite: false }));
      pool.position.set(RP + 0.43, 0, 0); slide.add(pool);
      const box = ghost(new THREE.BoxGeometry(0.58, 0.36, WD + 0.06)); box.position.set(RP + 0.3, 0, 0); slide.add(box);
      return { g, slide, devRoll, sq, cl, sp, box, spare: j > 3, e: 0 };
    });

    /* ================= pre-transfer erase LED bar ================= */
    const [ex, ey] = polar(0, 0, RP + 0.09, A_ERASE);
    const erase = part(new THREE.BoxGeometry(0.07, 0.07, WD - 0.1), toon('#b4dcfa')); erase.position.set(ex, ey, 0); erase.rotation.z = A_ERASE * D2R; root.add(erase);
    // the LED flood: a fan of light from the bar onto the plate
    const floodMat = new THREE.MeshBasicMaterial({ color: 0x5fb4ff, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    const eraseGlow = new THREE.Mesh(sector(RP + 0.002, RP + 0.055, A_ERASE - 4, A_ERASE + 4, WD - 0.12), floodMat); root.add(eraseGlow);

    /* ================= PIP cleaning station ================= */
    const [sx, sy] = polar(0, 0, RP + 0.09 + 0.003, A_CLEAN);
    const sponge = part(zCyl(0.09, WD - 0.1, 28), toon('#e6dcc6')); sponge.position.set(sx, sy, 0); root.add(sponge);
    const spMark = markLine(0.04, 0.04); spMark.position.z = WD / 2 - 0.04; sponge.add(spMark);
    const [wx, wy] = polar(0, 0, RP + 0.12, A_CLEAN + 16);
    const wiper = part(new THREE.BoxGeometry(0.24, 0.025, WD - 0.1), M.rubber); wiper.position.set(wx, wy, 0); wiper.rotation.z = (A_CLEAN + 16 + 32) * D2R; root.add(wiper);
    const cleanBox = ghost(sector(RP + 0.03, RP + 0.34, A_CLEAN - 9, A_CLEAN + 26, WD + 0.1)); housings.add(cleanBox);

    /* ================= blanket (ITM) drum with heater hood ================= */
    const itm = new THREE.Group(); itm.position.set(IC[0], IC[1], 0); root.add(itm);
    itm.add(part(zCyl(RI - 0.012, WD + 0.04, 72), M.alloy));
    const itmUni = { ...common(), uRot: { value: 0 }, uTh: { value: 0 }, uBase: { value: 0 } };
    itm.add(new THREE.Mesh(skinGeo(RI, WD - 0.06), new THREE.ShaderMaterial({ uniforms: itmUni, vertexShader: VERT_DRUM, fragmentShader: FRAG_ITM, side: THREE.DoubleSide })));
    itm.add(part(zCyl(0.12, WD + 0.5, 24), M.dark));
    const itmMark = markLine(0.22, 0.14); itmMark.position.z = WD / 2 + 0.03; itm.add(itmMark);
    const hood = ghost(sector(RI + 0.24, RI + 0.31, -28, 98, WD + 0.2)); hood.position.copy(itm.position); housings.add(hood);
    const lampMat = toon(new THREE.Color('#d39a63').lerp(new THREE.Color('#e5482f'), 0.55).getHex());
    const lamps = [84, 54, 24, -6].map((a) => {
      const [lx, ly] = polar(IC[0], IC[1], RI + 0.14, a);
      const l = part(zCyl(0.04, WD - 0.1, 16), lampMat); l.position.set(lx, ly, 0); root.add(l); return l;
    });
    const [kx, ky] = polar(IC[0], IC[1], RI + 0.12, -20);
    const knife = part(new THREE.BoxGeometry(0.16, 0.04, WD - 0.1), M.dark); knife.position.set(kx, ky, 0); knife.rotation.z = -20 * D2R; root.add(knife);

    /* ================= impression drum with gripper ================= */
    const imp = new THREE.Group(); imp.position.set(CC[0], CC[1], 0); root.add(imp);
    imp.add(part(zCyl(RC, WD + 0.04, 56), M.alloy));
    imp.add(part(zCyl(0.09, WD + 0.5, 20), M.dark));
    const gripper = new THREE.Group(); gripper.rotation.z = (IMP_NIP + 3) * D2R; imp.add(gripper);
    gripper.add(part(new THREE.BoxGeometry(0.05, 0.06, WD), M.dark).translateX(RC - 0.02));
    const fingers = [];
    for (let k = 0; k < 6; k++) {
      const f = new THREE.Group(); f.position.set(RC + 0.012, 0.0, -WD / 2 + 0.17 + k * (WD - 0.34) / 5); gripper.add(f);
      f.add(part(new THREE.BoxGeometry(0.018, 0.09, 0.07).translate(0, -0.045, 0), M.steel));
      fingers.push(f);
    }
    const impMark = markLine(0.12, 0.06); impMark.position.z = WD / 2 + 0.03; imp.add(impMark);

    /* ================= paper path: one route from feeder to stacker ================= */
    const route = [];
    const bez = (p0, t0, p3, t3, n) => {
      const L = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
      const p1 = [p0[0] + t0[0] * L / 3, p0[1] + t0[1] * L / 3], p2 = [p3[0] - t3[0] * L / 3, p3[1] - t3[1] * L / 3];
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        route.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
      }
    };
    route.push([X1 + LS, YP], [X1, YP]);
    const Fp = polar(CC[0], CC[1], RS, F_ANG), Dp = polar(CC[0], CC[1], RS, D_ANG);
    bez([X1, YP], [-1, 0], Fp, [-Math.sin(F_ANG * D2R), Math.cos(F_ANG * D2R)], 40);
    const iF = route.length - 1;
    for (let a = F_ANG + 1; a <= D_ANG + 1080; a += 1) route.push(polar(CC[0], CC[1], RS, a));
    const iD = route.length - 1;
    bez(Dp, [-Math.sin(D_ANG * D2R), Math.cos(D_ANG * D2R)], [1.0, YP], [-1, 0], 40);
    route.push([XEND, YP]);
    const rs = [0];
    for (let i = 1; i < route.length; i++) rs.push(rs[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
    const sF = rs[iF], sD = rs[iD], sEnd = rs[rs.length - 1];
    function routeAt(s, out) {
      s = Math.min(Math.max(s, 0), sEnd);
      let lo = 0, hi = rs.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rs[mid] <= s) lo = mid; else hi = mid; }
      const t = (s - rs[lo]) / Math.max(1e-9, rs[hi] - rs[lo]);
      out[0] = route[lo][0] + (route[hi][0] - route[lo][0]) * t;
      out[1] = route[lo][1] + (route[hi][1] - route[lo][1]) * t;
      return out;
    }
    // sheet n: front edge reaches F when the gripper does; separation j of sheet n starts at theta 1440n + 360j
    const T_GRAB = -(IMP_NIP - F_ANG);                    // -95
    const leadOf = (n, theta) => Math.min(sEnd, Math.max(LS, sF + (theta - (1440 * n + T_GRAB)) * VS));
    const T_REST = T_GRAB + (sEnd - sF) / VS;             // when sheet 0 comes to rest on the stacker
    const T_START = T_GRAB - (sF - LS) / VS;              // when sheet 0 leaves the feeder pile

    const NS = 110;
    const sheets = [0, 1, 2].map(() => {
      const g = new THREE.BufferGeometry();
      const rho = [], vv = [], idx = [];
      for (let i = 0; i <= NS; i++) for (let j = 0; j <= 1; j++) { rho.push((i / NS) * (1 - GAP)); vv.push(j); }
      for (let i = 0; i < NS; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((NS + 1) * 2 * 3), 3));
      g.setAttribute('aRho', new THREE.Float32BufferAttribute(rho, 1));
      g.setAttribute('aV', new THREE.Float32BufferAttribute(vv, 1));
      g.setIndex(idx);
      const uni = { ...common(), uLocal: { value: 0 }, uSheet: { value: 0 } };
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VERT_SHEET, fragmentShader: FRAG_SHEET, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      mesh.frustumCulled = false;
      const edgeGeo = new THREE.BufferGeometry(); edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((NS + 1) * 2 * 3 + 3), 3));
      const edge = new THREE.Line(edgeGeo, lineMat); edge.frustumCulled = false;
      paper.add(mesh, edge);
      return { mesh, edge, uni, n: null };
    });
    const tmp2 = [0, 0];
    function placeSheet(sh, n, theta) {
      const lead = leadOf(n, theta);
      const pos = sh.mesh.geometry.attributes.position, ep = sh.edge.geometry.attributes.position;
      const z0 = -SHEET_W / 2, z1 = SHEET_W / 2;
      for (let i = 0; i <= NS; i++) {
        routeAt(lead - (i / NS) * LS, tmp2);
        pos.setXYZ(i * 2, tmp2[0], tmp2[1], z0); pos.setXYZ(i * 2 + 1, tmp2[0], tmp2[1], z1);
        ep.setXYZ(i, tmp2[0], tmp2[1], z1); ep.setXYZ(2 * NS + 1 - i, tmp2[0], tmp2[1], z0);
      }
      routeAt(lead, tmp2); ep.setXYZ(2 * NS + 2, tmp2[0], tmp2[1], z1);
      pos.needsUpdate = true; ep.needsUpdate = true;
      sh.mesh.geometry.computeBoundingSphere();
      sh.uni.uLocal.value = theta - 1440 * n;
      sh.uni.uSheet.value = n;
      sh.n = n;
    }

    // feeder: pile on a lifting table; stacker: pile on a lowering table
    const feederTable = part(new THREE.BoxGeometry(LS + 0.2, 0.06, SHEET_W + 0.2), M.dark); paper.add(feederTable);
    const feederPile = part(new THREE.BoxGeometry(LS, 1, SHEET_W), M.ceramic); paper.add(feederPile);
    const feederFrame = ghost(new THREE.BoxGeometry(LS + 0.5, 0.9, SHEET_W + 0.5)); feederFrame.position.set(X1 + LS / 2, YP - 0.33, 0); housings.add(feederFrame);
    const stackTable = part(new THREE.BoxGeometry(LS + 0.2, 0.06, SHEET_W + 0.2), M.dark); paper.add(stackTable);
    const stackPile = part(new THREE.BoxGeometry(LS, 1, SHEET_W), M.ceramic); paper.add(stackPile);
    const stackFrame = ghost(new THREE.BoxGeometry(LS + 0.5, 0.9, SHEET_W + 0.5)); stackFrame.position.set(XEND + LS / 2, YP - 0.33, 0); housings.add(stackFrame);
    const rollers = [];
    for (const x of [2.95, 3.35, 0.75, 0.35]) {
      const r = part(zCyl(0.045, SHEET_W + 0.1, 16), M.steel); r.position.set(x, YP - 0.05, 0); paper.add(r); rollers.push(r);
    }
    // inline spectrophotometer over the delivery path
    const spectro = new THREE.Group(); spectro.position.set(0.95, YP + 0.3, 0.45); paper.add(spectro);
    spectro.add(part(new THREE.BoxGeometry(0.34, 0.2, 0.34), M.valve));
    spectro.add(part(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 20).translate(0, -0.13, 0), M.dark));
    paper.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2.6, YP - 0.6, 0), new THREE.Vector3(6.8, YP - 0.6, 0)]), lineMat));

    /* ================= pose ================= */
    const cTmp = new THREE.Color();
    const engaged = [0, 0, 0, 0];
    function pose(theta) {
      const base = Math.floor(theta / 1440);
      const thLocal = theta - 1440 * base;
      const aP = theta / 2, aI = -theta / 2;
      pip.rotation.z = mod(aP, 360) * D2R;
      itm.rotation.z = mod(aI, 360) * D2R;
      imp.rotation.z = mod(theta, 360) * D2R;
      pipUni.uRot.value = mod(aP, 360); pipUni.uTh.value = thLocal; pipUni.uBase.value = base;
      itmUni.uRot.value = mod(aI, 360); itmUni.uTh.value = thLocal; itmUni.uBase.value = base;

      // rollers driven by the plate surface
      charge.rotation.z = -mod(aP * RP / CR, 360) * D2R;
      balance.rotation.z = mod(aP * RP / 0.055, 360) * D2R;
      sponge.rotation.z = mod(aP * RP / 0.09, 360) * D2R;   // sponge runs against the plate to scrub it

      // laser: a polygon mirror sweeps the beams across the drum; dark in the gap between frames
      poly.rotation.x = mod(theta * 60, 360) * D2R;
      const lf = frameAt(theta, D_LASER);
      const on = lf.rho < 1 - GAP;
      const zs = -0.92 + 1.84 * mod(theta * 1.0, 1);
      const bp = beamGeo.attributes.position;
      const hy = head.position.y;
      bp.setXYZ(0, 0.38, hy + 0.17, 0.72); bp.setXYZ(1, 0, hy + 0.08, 0);   // diode to mirror
      for (let b = 0; b < BEAMS; b++) {
        const dx = (b - (BEAMS - 1) / 2) * 0.012;
        bp.setXYZ(2 + b * 2, dx, hy + 0.06, 0);
        bp.setXYZ(3 + b * 2, dx, RP + 0.004, zs);
      }
      bp.needsUpdate = true;
      beamLines.visible = on; spot.visible = on;
      spot.position.set(0, RP + 0.01, zs);

      // BIDs: the one whose colour is passing slides in; the others stand off
      for (let j = 0; j < 4; j++) engaged[j] = bidEngage(j, theta);
      bids.forEach((b, j) => {
        const e = j < 4 ? engaged[j] : 0;
        b.slide.position.x = 0.07 * (1 - e);
        const spin = mod(aP * RP / BR, 360) * D2R;
        b.devRoll.rotation.z = -spin * (0.3 + 0.7 * e);
        b.sq.rotation.z = spin * (BR / 0.045) * 0.25;
        b.cl.rotation.z = spin * (BR / 0.05) * 0.25;
        b.sp.rotation.z = -spin * 0.4;
      });

      // gripper: closed from F, open after handing the sheet to the delivery
      const tg = mod(theta - T_GRAB, 1440);
      const rel = 1080 + (D_ANG - IMP_NIP) - T_GRAB;     // 1210
      const open = tg < 6 ? 1 - tg / 6 : tg > rel ? Math.min(1, (tg - rel) / 6) : 0;
      fingers.forEach((f) => { f.rotation.z = -0.9 * open; });

      // sheets: the one on the drum, the one before it (delivery or stacker), the next one (feeder)
      const n0 = Math.floor((theta - T_GRAB) / 1440);
      [n0 - 1, n0, n0 + 1].forEach((n, k) => placeSheet(sheets[k], n, theta));
      const done = Math.floor((theta - T_REST) / 1440);
      const pileS = 0.03 + 0.006 * mod(done, 24);
      stackPile.scale.y = pileS; stackPile.position.set(XEND + LS / 2, YP - 0.004 - pileS / 2, 0);
      stackTable.position.set(XEND + LS / 2, YP - 0.004 - pileS - 0.03, 0);
      const taken = Math.floor((theta - T_START) / 1440);
      const pileF = 0.03 + 0.006 * (23 - mod(taken, 24));
      feederPile.scale.y = pileF; feederPile.position.set(X1 + LS / 2, YP - 0.004 - pileF / 2, 0);
      feederTable.position.set(X1 + LS / 2, YP - 0.004 - pileF - 0.03, 0);
      rollers.forEach((r) => { r.rotation.z = -mod(theta * VS / 0.045, Math.PI * 2); });
    }

    const v3 = new THREE.Vector3();
    const sepName = (i) => SEP[i];
    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'housings') housings.visible = on;
        if (key === 'paper') paper.visible = on;
        if (key === 'beams') beams.visible = on;
      },
      callouts: [
        { n: 1, name: 'Laser writing head', at: (v) => v.set(-0.5, 2.15, WD / 2 + 0.1) },
        { n: 2, name: 'Charge roller', at: (v) => v.set(crx, cry, WD / 2 - 0.05) },
        { n: 3, name: 'Photo imaging plate (PIP)', at: (v) => v.set(...polar(0, 0, RP, 118), WD / 2 - 0.1) },
        { n: 4, name: 'Binary ink developers ×7', at: (v) => v.set(...polar(0, 0, RP + 0.55, 200), WD / 2) },
        { n: 5, name: 'Pre-transfer erase', at: (v) => v.set(ex, ey, WD / 2 - 0.05) },
        { n: 6, name: 'Blanket drum (ITM)', at: (v) => v.set(...polar(IC[0], IC[1], RI, 200), WD / 2 - 0.1) },
        { n: 7, name: 'Heater lamps', at: (v) => lamps[1].getWorldPosition(v).setZ(WD / 2 - 0.05) },
        { n: 8, name: 'Impression drum', at: (v) => v.set(...polar(CC[0], CC[1], RC, -40), WD / 2) },
        { n: 9, name: 'Gripper', at: (v) => gripper.localToWorld(v.set(RC, 0, WD / 2 - 0.1)) },
        { n: 10, name: 'Cleaning station', at: (v) => v.set(sx, sy, WD / 2 - 0.05) },
        { n: 11, name: 'Feeder', at: (v) => v.set(X1 + LS * 0.7, YP - 0.15, SHEET_W / 2) },
        { n: 12, name: 'Stacker', at: (v) => v.set(XEND + LS * 0.3, YP - 0.15, SHEET_W / 2) },
        { n: 13, name: 'Inline spectrophotometer', at: (v) => spectro.localToWorld(v.set(0, 0.1, 0.17)) },
      ],
      readouts: [
        { label: 'Laser writes', value: () => { const f = frameAt(state.theta, D_LASER); return f.rho < 1 - GAP ? `${sepName(f.sep)}, sheet ${f.sheet}` : 'gap between frames'; } },
        { label: 'Developer on', value: () => { const j = engaged.findIndex((e) => e > 0.5); return j < 0 ? 'switching BIDs' : { text: `BID ${j + 1}, ${SEP[j]}`, cls: 'on' }; } },
        { label: 'Blanket carries', value: () => {
          const ks = new Set();
          for (let d = 0; d <= LEG_ITM; d += 20) { const f = frameAt(state.theta, d); if (f.rho < 1 - GAP) ks.add(SEP[f.sep]); }
          return { text: `${[...ks].join(' + ')} at ~105 °C`, cls: 'hot' };
        } },
        { label: 'Sheet', value: ({ phi }) => { const n = Math.floor((state.theta - T_GRAB) / 1440); const j = Math.floor(phi / 360); return `No. ${String(mod(n, 1000)).padStart(3, '0')}, ${j} of 4 colours down`; } },
        { label: 'Gripper', value: () => { const tg = mod(state.theta - T_GRAB, 1440); return tg > 1080 + (D_ANG - IMP_NIP) - T_GRAB ? 'open, waiting for next sheet' : { text: 'holding the sheet', cls: 'on' }; } },
      ],
    };
  },
};

function xCylG(THREE, r, len) { return new THREE.CylinderGeometry(r, r, len, 20).rotateZ(Math.PI / 2); }
