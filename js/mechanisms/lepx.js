/* =========================================================================
   Mechanism: HP Indigo V12 / LEPx engine, side section (simplified).
   Driver variable theta = blanket-belt travel. One cycle (360) = one full belt loop.
   phi follows one spot on the belt, starting where it meets engine 1.

   From HP's LEP/LEPx white paper (2020) and the V12 brochure: up to six imaging
   engines in a row, each with a charge unit, a Photo Imaging Drum (PID), a fixed LED
   head (more than 20,000 LEDs across the web, no moving parts) and two BIDs. A heated
   blanket BELT several metres long passes every engine and collects all the colours,
   then hands the whole stack to the web in one go (one-shot). Up to 6 colours in one
   belt turn at 120 m/min; 7 to 12 colours take two turns at 60 m/min.
   Exact engine spacing, roller sizes and heater positions are not published: they are
   drawn to read clearly, not to scale.
   ========================================================================= */
import { HUES, D2R, mod, clamp01, smooth } from '../kit.js';

const L = 9.0;                // straight run of the belt
const RB = 0.8;               // belt end rollers
const TOTAL = 2 * L + 2 * Math.PI * RB;
const RP = 0.5;               // photo imaging drum
const RIMP = 0.72;            // impression drum
const BW = 1.6;               // belt / web width drawn
const UNIT_M = 0.3;           // 1 scene unit ~ 0.3 m, so the loop is ~7 m ("several metres")
const EX = Array.from({ length: 6 }, (_, i) => 3.6 - 1.44 * i);   // engine contact x on the lower run
const INKS = [
  { name: 'yellow', hex: '#e2ab00', alt: '#f4f6f9' },
  { name: 'magenta', hex: '#d42a7f', alt: '#e98fc0' },
  { name: 'cyan', hex: '#1597d3', alt: '#86c8ea' },
  { name: 'black', hex: '#4a5263', alt: '#b9c1cc' },
  { name: 'orange', hex: '#f07a2a', alt: '#45b36b' },
  { name: 'violet', hex: '#6d4fc6', alt: '#ff6fb1' },
];
// path coordinate s: 0 at the right roller's bottom, lower run runs right to left
const sOfX = (x) => L / 2 - x;
const S_E = EX.map(sOfX);
const S_NIP = L + (Math.PI * RB) / 2;          // leftmost point of the left roller: the impression nip
const s2t = (s) => (s / TOTAL) * 360;
const PHI0 = S_E[0];                            // phi 0 = spot meets engine 1
const phiS = (phi) => mod(PHI0 + (phi / 360) * TOTAL, TOTAL);
const B = [0, s2t(S_E[5] - PHI0) + 2, s2t(S_NIP - 0.35 - PHI0), s2t(S_NIP + 0.6 - PHI0)];
function layers(phi) {
  const s = phiS(phi);
  if (s > S_NIP) return 0;
  let n = 0; for (const se of S_E) if (s >= se) n++;
  return n;
}

const GL_LABEL = /* glsl */`
uniform vec3 uInks[6];
// one die-cut label every 2.2 units along the belt; six separations, one per engine
float label(int i, float u, float v) {
  float P = 2.2;
  float lu = fract(u / P) * P / 1.9, lv = (v - 0.1) / 0.8;
  if (lu < 0.0 || lu > 1.0 || lv < 0.0 || lv > 1.0) return 0.0;
  if (i == 0) return max(1.0 - smoothstep(0.27, 0.29, length((vec2(lu, lv) - vec2(0.36, 0.6)) * vec2(1.6, 1.0))), step(lv, 0.3));   // yellow sun + field
  if (i == 1) return 1.0 - smoothstep(0.23, 0.25, length((vec2(lu, lv) - vec2(0.26, 0.62)) * vec2(1.6, 1.0)));
  if (i == 2) return step(lv, 0.28 + 0.07 * sin(lu * 14.0));                       // cyan wave (green on yellow)
  if (i == 3) return max(step(0.55, lu) * step(lu, 0.93) * (step(0.78, lv) * step(lv, 0.86) + step(0.66, lv) * step(lv, 0.7)),
                         1.0 - step(0.015, min(min(lu, 1.0 - lu), min(lv, 1.0 - lv))));
  if (i == 4) return 1.0 - smoothstep(0.11, 0.13, length((vec2(lu, lv) - vec2(0.74, 0.42)) * vec2(1.6, 1.0)));
  return step(abs(fract((lu + lv) * 2.5) - 0.5), 0.08) * step(0.35, lv);          // violet guilloche lines
}
vec3 stack(float n, float u, float v) {
  vec3 col = vec3(1.0);
  for (int i = 0; i < 6; i++) if (float(i) < n) col *= mix(vec3(1.0), uInks[i], 0.95 * label(i, u, v));
  return col;
}
`;

export default {
  id: 'lepx',
  meta: {
    pageTitle: 'How the HP Indigo V12 (LEPx) Works | Inkworks',
    fig: 'Fig. 03',
    caption: 'HP Indigo V12 · LEPx · six engines on one blanket belt · simplified',
    title: 'How LEPx stacks <em>six colours</em> on one belt',
    lede: 'Instead of one engine printing colour after colour, the V12 lines up six. A long heated belt collects every colour as it passes, then lays the whole stack on the label web in one go.',
    titleBlock: { title: 'LEPx belt engine', dwg: 'HPI-V12-003', scale: 'NTS' },
    alt: 'Interactive 3D side section of the HP Indigo V12 LEPx engine with six imaging engines under a blanket belt and a label web',
    layout: 'sheet',
    home: { href: 'index.html', label: 'Indigo, explained' },
  },
  cycle: 360,
  start: 4,
  phases: [
    { name: 'Collect', nick: 'gather', list: 'Collect', short: 'COLLECT', key: 'Collecting inks', color: HUES.blue,
      text: 'The belt runs over six imaging engines. Each one charges its drum, writes the image with a fixed bar of LEDs, inks it from a BID and rolls that colour onto the belt, exactly on top of the colours before it.' },
    { name: 'Melt', nick: 'heat', list: 'Melt', short: 'MELT', key: 'Heated', color: HUES.ochre,
      text: 'The belt is heated, so the stack of up to six ink films softens into one tacky layer and most of the oil leaves. Nothing has touched the label yet.' },
    { name: 'Transfer', nick: 'one-shot', list: 'Transfer', short: 'TRANSFER', key: 'Onto the web', color: HUES.red,
      text: 'At the impression drum the belt presses the web. The cooler label stock grabs the whole multi-colour film at once, so every colour lands in the same instant. That is one-shot printing.' },
    { name: 'Return', nick: 'reset', list: 'Return', short: 'RETURN', key: 'Clean return', color: HUES.grey,
      text: 'The belt comes back clean, because the ink let go completely. It loops round to engine 1 for the next image. With 7 to 12 colours it takes two laps per image, so the press slows from 120 to 60 m/min.' },
  ],
  bounds: () => B,
  instances: { count: 1, label: 'One spot on the belt', short: 'Spot', offset: [0] },
  driver: {
    inputLabel: 'Web speed',
    inputHint: 'Up to 120 m/min with six colours or fewer (HP V12 specification).',
    input: 1,
    target: (x) => 20 + 100 * x,
    inputFormat: (x) => `${Math.round(20 + 100 * x)} m/min`,
    inertia: 1.2,
    degPerSec: (mpm) => (mpm / 60 / (TOTAL * UNIT_M)) * 360,
  },
  speeds: [60, 15, 4, 1],
  speed: 15,
  gauge: { max: 140, red: 120, minor: 5, major: 20, label: 'WEB · M/MIN', unit: 'm/min', value: (s) => s.rate, readout: (v) => Math.round(v) },
  plot: { label: 'Ink layers on one spot of the belt', x: (phi) => phi / 360, y: (phi) => layers(phi), yUnit: 'inks', xTicks: ['engine 1', 'one belt loop', 'engine 1'], yMin: 6.6 },
  chart: { label: 'Belt chart', note: 'One loop of the blanket belt. Ticks: engines 2 to 6. Drag to scrub.',
    markers: S_E.slice(1).map((s) => ({ at: s2t(s - PHI0), kind: 'tick' })) },
  layers: [
    { key: 'housing', label: 'Housings', on: true },
    { key: 'web', label: 'Web', on: true },
  ],
  view: { target: [-1.6, 0.1, 0], dir: [0.2, 0.16, 1], radius: 5.7, radiusFigure: 5.4, radiusCompact: 7.2, minDist: 8, maxDist: 60,
    box: [[-8.6, -2.75, -1.0], [5.5, 3.6, 1.0]] },
  compactCallouts: [1, 2, 3, 5, 7, 8],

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
      return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -depth / 2);
    };
    const inkCols = INKS.map((k) => new THREE.Color(k.hex));
    const housing = new THREE.Group(); root.add(housing);
    const webG = new THREE.Group(); root.add(webG);
    const bidBoxes = [];

    /* a strip along a polyline, with its path coordinate as an attribute */
    function strip(pts, ss, width) {
      const pos = [], sa = [], vv = [], idx = [];
      pts.forEach(([x, y], i) => { for (let j = 0; j <= 1; j++) { pos.push(x, y, (j - 0.5) * width); sa.push(ss[i]); vv.push(j); } });
      for (let i = 0; i < pts.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aS', new THREE.Float32BufferAttribute(sa, 1));
      g.setAttribute('aV', new THREE.Float32BufferAttribute(vv, 1));
      g.setIndex(idx);
      return g;
    }
    const VERT = `attribute float aS; attribute float aV; varying float vS; varying float vV;
      void main() { vS = aS; vV = aV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
    const edgesOf = (pts, width, closed) => {
      const g = new THREE.Group();
      for (const z of [-width / 2, width / 2]) {
        const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new THREE.Vector3(x, y, z)));
        g.add(closed ? new THREE.LineLoop(geo, lineMat) : new THREE.Line(geo, lineMat));
      }
      return g;
    };

    /* ================= blanket belt ================= */
    const beltPts = [], beltS = [];
    const R2 = RB + 0.012;
    const N = 900;
    for (let k = 0; k <= N; k++) {
      const s = (k / N) * TOTAL;
      let x, y;
      if (s <= L) { x = L / 2 - s; y = -R2; }
      else if (s <= L + Math.PI * RB) { const a = 270 - ((s - L) / (Math.PI * RB)) * 180; [x, y] = polar(-L / 2, 0, R2, a); }
      else if (s <= 2 * L + Math.PI * RB) { x = -L / 2 + (s - L - Math.PI * RB); y = R2; }
      else { const a = 90 - ((s - 2 * L - Math.PI * RB) / (Math.PI * RB)) * 180; [x, y] = polar(L / 2, 0, R2, a); }
      beltPts.push([x, y]); beltS.push(s);
    }
    const beltUni = { uTravel: { value: 0 }, uInks: { value: inkCols }, uSE: { value: S_E } };
    const belt = new THREE.Mesh(strip(beltPts, beltS, BW), new THREE.ShaderMaterial({
      uniforms: beltUni, vertexShader: VERT, side: THREE.DoubleSide,
      fragmentShader: `${GL_LABEL}
        uniform float uTravel; uniform float uSE[6]; varying float vS; varying float vV;
        void main() {
          float n = 0.0;
          if (vS <= ${S_NIP.toFixed(3)}) { for (int i = 0; i < 6; i++) if (vS >= uSE[i]) n += 1.0; }
          vec3 rubber = vec3(0.80, 0.83, 0.88);
          vec3 col = rubber * stack(n, vS - uTravel, vV);
          gl_FragColor = vec4(col, 1.0);
        }` }));
    root.add(belt);
    root.add(edgesOf(beltPts.slice(0, -1), BW, true));
    const rollers = [-L / 2, L / 2].map((x) => {
      const r = part(zCyl(RB, BW + 0.1, 56), M.alloy); r.position.set(x, 0, 0); root.add(r);
      r.add(part(zCyl(0.1, BW + 0.5, 16), M.dark));
      const m = markLine(0.2, 0.2); m.position.z = BW / 2 + 0.06; r.add(m);
      return r;
    });
    // belt heaters inside the loop, over the lower run, and a conditioning roller on the return
    const heaters = [];
    for (let k = 0; k < 7; k++) {
      const h = part(zCyl(0.06, BW - 0.1, 14), toon(new THREE.Color('#d39a63').lerp(new THREE.Color('#e5482f'), 0.55).getHex()));
      h.position.set(-3.9 + k * 0.42, -RB + 0.2, 0); root.add(h); heaters.push(h);
    }
    const heatHood = ghost(new THREE.BoxGeometry(3.3, 0.36, BW + 0.1)); heatHood.position.set(-2.65, -RB + 0.26, 0); housing.add(heatHood);
    const cond = part(zCyl(0.16, BW, 24), M.steel); cond.position.set(1.4, R2 + 0.17, 0); root.add(cond);

    /* ================= six imaging engines ================= */
    const engines = EX.map((x, i) => {
      const cy = -R2 - RP - 0.004;
      const g = new THREE.Group(); g.position.set(x, cy, 0); root.add(g);
      const drum = part(zCyl(RP, BW + 0.04, 48), M.alloy); g.add(drum);
      drum.add(part(zCyl(0.07, BW + 0.4, 14), M.dark));
      const dm = markLine(0.12, 0.12); dm.position.z = BW / 2 + 0.03; drum.add(dm);
      const inkArc = new THREE.Mesh(sector(RP + 0.002, RP + 0.03, -110, 90, BW - 0.06), new THREE.MeshBasicMaterial({ color: inkCols[i], transparent: true, opacity: 0.85, depthWrite: false }));
      g.add(inkArc);
      const charge = part(zCyl(0.08, BW - 0.06, 20), M.dark); charge.position.set(...polar(0, 0, RP + 0.084, 150), 0); g.add(charge);
      const led = part(new THREE.BoxGeometry(0.16, 0.26, BW + 0.1), M.valve); led.position.set(...polar(0, 0, RP + 0.16, 192), 0); led.rotation.z = 192 * D2R; g.add(led);
      const ledGlow = new THREE.Mesh(sector(RP + 0.002, RP + 0.08, 189, 195, BW - 0.1), new THREE.MeshBasicMaterial({ color: 0x8dbcf2, transparent: true, opacity: 0.45, depthWrite: false })); g.add(ledGlow);
      const bidDevs = [[250, INKS[i].hex, true], [292, INKS[i].alt, false]].map(([a, hex, active]) => {
        const bg = new THREE.Group(); bg.rotation.z = a * D2R; g.add(bg);
        const dev = part(zCyl(0.1, BW - 0.08, 24), toon(new THREE.Color(hex).lerp(new THREE.Color('#c3ccd8'), active ? 0.1 : 0.4).getHex()));
        dev.position.set(RP + (active ? 0.104 : 0.15), 0, 0); bg.add(dev);
        const m = markLine(0.04, 0.05); m.position.z = BW / 2; dev.add(m);
        const pool = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, BW - 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), transparent: true, opacity: active ? 0.4 : 0.22, depthWrite: false }));
        pool.position.set(RP + 0.33, 0, 0); bg.add(pool);
        const box = ghost(new THREE.BoxGeometry(0.46, 0.3, BW + 0.04)); box.position.set(RP + 0.28, 0, 0); bg.add(box); bidBoxes.push(box);
        return { bg, dev, box };
      });
      const frame = ghost(new THREE.BoxGeometry(1.28, 1.6, BW + 0.2)); frame.position.set(x, cy - 0.32, 0); housing.add(frame);
      return { g, drum, charge, bidDevs };
    });

    /* ================= web path with impression drum, priming, unwinder, rewinder ================= */
    const IC = [-L / 2 - R2 - RIMP - 0.016, 0];
    const imp = part(zCyl(RIMP, BW + 0.1, 56), M.alloy); imp.position.set(IC[0], IC[1], 0); root.add(imp);
    imp.add(part(zCyl(0.1, BW + 0.5, 16), M.dark));
    const im = markLine(0.2, 0.2); im.position.z = BW / 2 + 0.06; imp.add(im);
    const RW = RIMP + 0.006;
    const UNW = [-7.5, -2.15], REW = [-7.4, 2.55];
    const webPts = [];
    const lineTo = (a, b, n) => { for (let k = 1; k <= n; k++) webPts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); };
    const bottom = polar(IC[0], IC[1], RW, 270), top = polar(IC[0], IC[1], RW, 90);
    webPts.push([UNW[0] + 0.62, UNW[1]]);
    lineTo(webPts[0], [IC[0] - 0.9, -1.55], 20);
    lineTo([IC[0] - 0.9, -1.55], [bottom[0] - 0.05, bottom[1] - 0.02], 10);
    for (let a = 270; a <= 450; a += 2) webPts.push(polar(IC[0], IC[1], RW, a));
    const iNipW = webPts.findIndex(([x]) => x > IC[0] + RW - 0.001);
    lineTo(top, [IC[0] - 0.5, 1.9], 12);
    lineTo([IC[0] - 0.5, 1.9], [REW[0] + 0.55, REW[1] - 0.2], 12);
    const webS = [0];
    for (let k = 1; k < webPts.length; k++) webS.push(webS[k - 1] + Math.hypot(webPts[k][0] - webPts[k - 1][0], webPts[k][1] - webPts[k - 1][1]));
    const sWebNip = webS[iNipW];
    const webUni = { uTravel: { value: 0 }, uInks: { value: inkCols } };
    const web = new THREE.Mesh(strip(webPts, webS, BW - 0.1), new THREE.ShaderMaterial({
      uniforms: webUni, vertexShader: VERT, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      fragmentShader: `${GL_LABEL}
        uniform float uTravel; varying float vS; varying float vV;
        void main() {
          vec3 stock = vec3(0.985, 0.985, 0.975);
          float n = vS > ${sWebNip.toFixed(3)} ? 6.0 : 0.0;
          float u = vS - uTravel - ${(sWebNip - S_NIP).toFixed(3)};
          vec3 col = stock * stack(n, u, vV);
          // die-cut outline of each label, printed or not
          float lu = fract(u / 2.2) * 2.2 / 1.9, lv = (vV - 0.1) / 0.8;
          float cut = (lu > 1.0 || lv < 0.0 || lv > 1.0) ? 0.0 : 1.0 - step(0.012, min(min(lu, 1.0 - lu), min(lv, 1.0 - lv)));
          col = mix(col, vec3(0.55, 0.6, 0.68), 0.5 * cut);
          gl_FragColor = vec4(col, 1.0);
        }` }));
    webG.add(web);
    webG.add(edgesOf(webPts, BW - 0.1, false));
    const unw = part(zCyl(0.62, BW - 0.05, 48), M.ceramic); unw.position.set(UNW[0], UNW[1] - 0.62 + 0.0, 0); webG.add(unw);
    unw.position.set(UNW[0], UNW[1] - 0.62, 0);
    const unwCore = part(zCyl(0.16, BW + 0.3, 20), M.dark); unw.add(unwCore);
    const rew = part(zCyl(0.55, BW - 0.05, 48), M.ceramic); rew.position.set(REW[0], REW[1] - 0.2 + 0.55, 0); webG.add(rew);
    rew.add(part(zCyl(0.16, BW + 0.3, 20), M.dark));
    const um = markLine(0.3, 0.2); um.position.z = BW / 2; unw.add(um);
    const rm = markLine(0.25, 0.2); rm.position.z = BW / 2; rew.add(rm);
    const idlers = [[IC[0] - 0.9, -1.55 - 0.09], [IC[0] - 0.5, 1.9 + 0.09]].map(([x, y]) => { const r = part(zCyl(0.08, BW, 16), M.steel); r.position.set(x, y, 0); webG.add(r); return r; });
    const primer = ghost(new THREE.BoxGeometry(0.9, 0.55, BW + 0.2)); primer.position.set(-7.0, -1.75, 0); primer.rotation.z = Math.atan2(-1.55 - UNW[1], IC[0] - 0.9 - UNW[0] - 0.62); housing.add(primer);
    const primeRoll = part(zCyl(0.12, BW - 0.1, 20), toon('#dfe8d2')); primeRoll.position.set(-7.02, -1.98, 0); webG.add(primeRoll);
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-8.8, -2.85, 0), new THREE.Vector3(5.6, -2.85, 0)]), lineMat));

    /* ================= pose ================= */
    function pose(theta) {
      const travel = (theta / 360) * TOTAL;
      beltUni.uTravel.value = mod(travel, 2.2 * 1000);
      webUni.uTravel.value = mod(travel, 2.2 * 1000);
      rollers.forEach((r) => { r.rotation.z = -mod(travel / RB, Math.PI * 2); });
      imp.rotation.z = mod(travel / RIMP, Math.PI * 2);
      engines.forEach((e) => {
        e.drum.rotation.z = mod(travel / RP, Math.PI * 2);
        e.charge.rotation.z = -mod(travel / 0.08, Math.PI * 2);
        e.bidDevs.forEach((b) => { b.dev.rotation.z = -mod(travel / 0.1, Math.PI * 2); });
      });
      cond.rotation.z = -mod(travel / 0.16, Math.PI * 2);
      unw.rotation.z = -mod(travel / 0.62, Math.PI * 2);
      rew.rotation.z = -mod(travel / 0.55, Math.PI * 2);
      idlers.forEach((r) => { r.rotation.z = mod(travel / 0.08, Math.PI * 2); });
      primeRoll.rotation.z = mod(travel / 0.12, Math.PI * 2);
    }

    const E = engines;
    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'housing') { housing.visible = on; bidBoxes.forEach((b) => { b.visible = on; }); }
        if (key === 'web') webG.visible = on;
      },
      callouts: [
        { n: 1, name: 'Blanket belt (heated)', at: (v) => v.set(0.6, R2, BW / 2) },
        { n: 2, name: 'Photo imaging drum ×6', at: (v) => E[1].g.localToWorld(v.set(-RP * 0.7, -RP * 0.3, BW / 2)) },
        { n: 3, name: 'LED imaging head', at: (v) => E[2].g.localToWorld(v.set(...polar(0, 0, RP + 0.16, 192), BW / 2)) },
        { n: 4, name: 'Charge roller', at: (v) => E[3].g.localToWorld(v.set(...polar(0, 0, RP + 0.084, 150), BW / 2)) },
        { n: 5, name: 'Two BIDs per engine', at: (v) => E[4].g.localToWorld(v.set(...polar(0, 0, RP + 0.3, 270), BW / 2)) },
        { n: 6, name: 'Belt heaters', at: (v) => v.set(-3.0, -RB + 0.2, BW / 2) },
        { n: 7, name: 'Impression drum', at: (v) => v.set(IC[0] - RIMP * 0.6, -RIMP * 0.5, BW / 2) },
        { n: 8, name: 'Label web', at: (v) => v.set(IC[0] - 0.7, 1.75, (BW - 0.1) / 2) },
        { n: 9, name: 'Unwinder', at: (v) => v.set(UNW[0] - 0.4, UNW[1] - 0.9, BW / 2) },
        { n: 10, name: 'Rewinder', at: (v) => v.set(REW[0] - 0.35, REW[1] + 0.6, BW / 2) },
        { n: 11, name: 'Inline priming', at: (v) => v.set(-7.02, -1.98, BW / 2) },
        { n: 12, name: 'Belt roller', at: (v) => v.set(L / 2 + RB * 0.5, RB * 0.5, BW / 2) },
      ],
      readouts: [
        { label: 'Inks on this spot', value: ({ phi }) => { const n = layers(phi); return n ? { text: INKS.slice(0, n).map((k) => k.name).join(' + '), cls: 'on' } : 'none, belt is clean'; } },
        { label: 'Belt', value: ({ phase }) => (phase === 1 ? { text: 'heated, ink film softening', cls: 'hot' } : phase === 2 ? { text: 'pressing the web', cls: 'hot' } : 'running past engines') },
        { label: 'Laps per image', value: () => '1 for 1–6 inks, 2 for 7–12' },
        { label: 'Web printed', value: ({ s }) => `${Math.max(0, (s.theta / 360) * TOTAL * UNIT_M).toFixed(1)} m since start` },
      ],
    };
  },
};
