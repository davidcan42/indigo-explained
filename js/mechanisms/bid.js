/* =========================================================================
   Mechanism: HP Indigo Binary Ink Developer (BID), cross-section close-up.
   Driver variable theta = developer-roller degrees. One cycle = one turn (360).
   phi = how far one spot of the roller surface has travelled since it left the
   plate nip. The roller turns clockwise; the plate above turns counter-clockwise,
   so both surfaces move the same way in the nip.

   Voltages are the measured values for an HP Indigo 7000 BID in HP patent
   US20150055984 (electrode -1010 to -1350 V, developer -450 to -500 V, squeegee
   -750 to -800 V, cleaner -190 to -240 V) and the plate values from Lee, Gila &
   Tagansky (2011): background charged to about -950 V, laser-exposed dots near -50 V.
   Solids: about 2-3 % in the tank, 20-25 % on the roller after the squeegee.
   Gaps and layer thicknesses are drawn many times too big so you can see them.
   ========================================================================= */
import { HUES, D2R, mod, clamp01, smooth } from '../kit.js';

const RD = 0.6;               // developer roller (drawn size; the real one is a few centimetres)
const RPIP = 4.0;             // the plate drum, only a slice of it shows
const PIPC = [0, RD + RPIP + 0.004];
const DEPTH = 1.3;            // roller length shown (a slice of the full width)
const INK_HEX = '#c8227a';    // this BID holds magenta
const W_CLEAN = 20, W_EL0 = -40, W_EL1 = -150, W_SQ = 160;     // stations, world angle on the roller
const phiOf = (w) => mod(90 - w, 360);                             // world angle -> phi
const P_CLEAN = phiOf(W_CLEAN), P_EL0 = phiOf(W_EL0), P_EL1 = phiOf(W_EL1), P_SQ = phiOf(W_SQ);   // 70, 130, 240, 290
const REAL_R_M = 0.025;       // estimated developer roller radius in metres, for real-time speed

// relative layer thickness on the roller at phi, for a spot that met background (bg = 1) or an image dot (bg = 0)
function layer(phi, bg = 1) {
  phi = mod(phi, 360);
  if (phi < P_CLEAN) return bg * 0.55;                                     // what the plate did not take
  if (phi < P_EL0) return bg * 0.55 * (1 - smooth(P_CLEAN, P_CLEAN + 8, phi));
  if (phi < P_EL1) return smooth(P_EL0, P_EL1, phi);                       // plating builds a wet layer
  if (phi < P_SQ - 6) return 1;
  return 1 - 0.45 * smooth(P_SQ - 6, P_SQ + 2, phi);                       // squeegee packs it down
}
function solids(phi) {
  phi = mod(phi, 360);
  if (phi < P_EL0) return 0;
  if (phi < P_EL1) return 2.5 + 7.5 * smooth(P_EL0, P_EL1, phi);
  if (phi < P_SQ - 6) return 10;
  return 10 + 12 * smooth(P_SQ - 6, P_SQ + 2, phi);
}

const GL_PATTERN = /* glsl */`
// halftone dots: the image the laser wrote on the plate. s runs along the plate surface, z across it.
float dots(float s, float z) {
  float cell = 0.16;
  vec2 q = vec2(s, z) / cell;
  vec2 f = fract(q) - 0.5;
  float tone = 0.5 + 0.5 * sin(floor(q.x) * 0.45 + floor(q.y) * 0.9);
  float r = 0.12 + 0.36 * tone;
  return 1.0 - smoothstep(r - 0.04, r + 0.04, length(f));
}
`;

export default {
  id: 'bid',
  meta: {
    pageTitle: 'How a Binary Ink Developer Works | Inkworks',
    fig: 'Fig. 02',
    caption: 'Binary Ink Developer · cross-section · scale exaggerated',
    title: 'How a BID puts <em>liquid ink</em> on the plate',
    lede: 'Four rollers and two voltages turn a thin, oily ink into a paste and lay it on only the dots the laser wrote. All or nothing: that is the "binary".',
    titleBlock: { title: 'Binary ink developer', dwg: 'HPI-BID-002', scale: 'NTS' },
    alt: 'Interactive 3D cross-section of an HP Indigo binary ink developer under the photo imaging plate',
    layout: 'sheet',
    home: { href: 'index.html', label: 'Indigo, explained' },
  },
  cycle: 360,
  start: 200,
  phases: [
    { name: 'Clean', nick: 'wipe', list: 'Clean', short: 'CLEAN', key: 'Clean off', color: HUES.grey,
      text: 'Leaving the plate, the roller still carries ink wherever the plate had no image. The cleaner roller, at about -200 V, pulls that ink off. A wiper blade and a sponge roller strip the cleaner, and the ink drains back to the tank.' },
    { name: 'Plate', nick: 'charge', list: 'Plate', short: 'PLATE', key: 'Plating', color: HUES.blue,
      text: 'Thin ink, only 2 to 3 percent solids, floods the gap under the electrode. The electrode sits near -1,350 V and the roller at -450 V, so the field shoves the negative ink particles onto the roller in an even, wet layer.' },
    { name: 'Squeeze', nick: 'pack', list: 'Squeeze', short: 'SQUEEZE', key: 'Squeezed', color: HUES.ochre,
      text: 'The squeegee roller, at about -750 V, presses on the layer. Oil is squeezed out and the particles pack into a paste of 20 to 25 percent solids, firm enough to move as one film.' },
    { name: 'Develop', nick: 'print', list: 'Develop', short: 'DEVELOP', key: 'Onto plate', color: HUES.red,
      text: 'The paste touches the plate. Where the laser hit, the plate is at only -50 V, so the ink is pulled across. The rest of the plate is at -950 V, more negative than the roller, so the ink is pushed back. Each dot gets all the ink or none.' },
  ],
  bounds: () => [0, P_CLEAN + 45, P_EL1 + 6, P_SQ + 25],
  instances: { count: 1, label: 'One spot on the roller', short: 'Spot', offset: [0] },
  driver: {
    inputLabel: 'Process speed',
    inputHint: 'Plate surface speed. HP Indigo 7000: 2.15 m/s. Real-time roller turns use an estimated 25 mm roller radius.',
    input: 0.55,
    target: (x) => 0.6 + 2.4 * x,
    inputFormat: (x) => `${(0.6 + 2.4 * x).toFixed(2)} m/s`,
    inertia: 1.8,
    degPerSec: (v) => (v / (2 * Math.PI * REAL_R_M)) * 360,
  },
  speeds: [400, 100, 20, 1],
  speed: 400,
  gauge: { max: 3.5, red: 3.0, minor: 0.25, major: 0.5, tick: (v) => (v % 1 ? v.toFixed(1) : String(v)), label: 'PLATE SPEED · M/S', unit: 'm/s', value: (s) => s.rate, readout: (v) => v.toFixed(2) },
  plot: { label: 'Ink layer on one spot (relative)', x: (phi) => phi / 360, y: (phi) => layer(phi, 0) * 10,
    yUnit: 'layer', xTicks: ['plate nip', 'one roller turn', 'plate nip'], yMin: 11 },
  chart: { label: 'Roller chart', note: 'One turn of the developer roller. Drag to scrub.', markers: [{ at: P_CLEAN, kind: 'tick' }, { at: P_SQ, kind: 'tick' }] },
  layers: [
    { key: 'housing', label: 'Housing', on: true },
    { key: 'flow', label: 'Ink flow', on: true },
  ],
  view: { target: [0.15, 0.25, 0], dir: [0.42, 0.3, 1], radius: 2.25, radiusFigure: 2.35, radiusCompact: 2.7, minDist: 3, maxDist: 25,
    box: [[-1.6, -1.75, -0.75], [1.9, 1.45, 0.75]] },
  compactCallouts: [1, 2, 3, 4, 10],

  build(kit, { state }) {
    const { THREE, part, ghost, toon, M, lineMat, markLine, stream, scene } = kit;
    const root = new THREE.Group();
    scene.add(root);
    const zCyl = (r, len, seg = 48) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
    const polar = (cx, cy, r, a) => [cx + r * Math.cos(a * D2R), cy + r * Math.sin(a * D2R)];
    const sector = (r0, r1, a0, a1, depth) => {
      const s = new THREE.Shape();
      s.absarc(0, 0, r1, a0 * D2R, a1 * D2R, false);
      s.absarc(0, 0, r0, a1 * D2R, a0 * D2R, true);
      return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 48 }).translate(0, 0, -depth / 2);
    };
    const inkC = new THREE.Color(INK_HEX);
    const mk = (len, r0) => { const m = markLine(len, r0); m.position.z = DEPTH / 2 + 0.002; return m; };

    /* a static shell around a centre, angle by angle, so a shader can colour it by world angle */
    function shellGeo(r0, a0, a1, depth, thick = null, seg = 240) {
      const pos = [], ang = [], vv = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const a = a0 + (a1 - a0) * (i / seg), c = Math.cos(a * D2R), s = Math.sin(a * D2R);
        const r = thick ? r0 + thick(a) : r0;
        for (let j = 0; j <= 1; j++) { pos.push(r * c, r * s, (j - 0.5) * depth); ang.push(a); vv.push(j); }
      }
      for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aAng', new THREE.Float32BufferAttribute(ang, 1));
      g.setAttribute('aV', new THREE.Float32BufferAttribute(vv, 1));
      g.setIndex(idx);
      return g;
    }
    const VERT = `attribute float aAng; attribute float aV; varying float vAng; varying float vV;
      void main() { vAng = aAng; vV = aV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

    const housing = new THREE.Group(); root.add(housing);
    const flow = new THREE.Group(); root.add(flow);

    /* ================= the plate (a slice of the PIP drum) ================= */
    const plateUni = { uS: { value: 0 }, uInk: { value: inkC } };
    const plate = new THREE.Mesh(shellGeo(RPIP, 236, 304, DEPTH + 0.3), new THREE.ShaderMaterial({
      uniforms: plateUni, vertexShader: VERT, side: THREE.DoubleSide,
      fragmentShader: `${GL_PATTERN}
        uniform float uS; uniform vec3 uInk; varying float vAng; varying float vV;
        void main() {
          float s = uS + ${RPIP.toFixed(2)} * (270.0 - vAng) * ${D2R.toFixed(6)};
          float img = dots(s, vV * ${(DEPTH + 0.3).toFixed(2)});
          vec3 charged = vec3(0.835, 0.878, 0.945), lat = vec3(0.62, 0.68, 0.78);
          vec3 col = vAng < 270.0 ? mix(charged, lat, img) : mix(charged, uInk, img);
          float edge = smoothstep(236.0, 241.0, vAng) * (1.0 - smoothstep(299.0, 304.0, vAng));
          gl_FragColor = vec4(mix(vec3(0.97, 0.975, 0.98), col, edge), 1.0);
        }` }));
    plate.position.set(PIPC[0], PIPC[1], 0);
    root.add(plate);
    const plateBody = ghost(sector(RPIP - 0.35, RPIP - 0.01, 236, 304, DEPTH + 0.3)); plateBody.position.copy(plate.position); root.add(plateBody);

    /* ================= developer roller + ink layer ================= */
    const dev = part(zCyl(RD, DEPTH, 72), toon('#d9dee6')); root.add(dev);
    dev.add(part(zCyl(0.11, DEPTH + 0.5, 20), M.dark));
    for (let k = 0; k < 3; k++) { const m = markLine(0.12, RD - 0.16); m.rotation.z = (k * 120) * D2R; m.position.z = DEPTH / 2 + 0.002; dev.add(m); }
    const LAYER_T = 0.075;
    const filmUni = { uTh: { value: 0 }, uInk: { value: inkC } };
    const film = new THREE.Mesh(shellGeo(RD + 0.003, -270, 90, DEPTH - 0.02, (a) => LAYER_T * layer(phiOf(a)) + 0.0005, 720), new THREE.ShaderMaterial({
      uniforms: filmUni, vertexShader: VERT, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      fragmentShader: `${GL_PATTERN}
        uniform float uTh; uniform vec3 uInk; varying float vAng; varying float vV;
        void main() {
          float phi = mod(90.0 - vAng, 360.0);
          float a = 0.0; vec3 col = uInk;
          if (phi < ${P_CLEAN.toFixed(1)}) {
            // leftovers: the negative of the image, imprinted at the nip phi degrees ago
            float s = ${RD.toFixed(2)} * (uTh - phi) * ${D2R.toFixed(6)};
            a = 0.85 * (1.0 - dots(s, vV * ${(DEPTH - 0.02).toFixed(2)}));
          } else if (phi < ${P_EL0.toFixed(1)}) {
            a = 0.0;
          } else if (phi < ${(P_SQ - 6).toFixed(1)}) {
            float k = smoothstep(${P_EL0.toFixed(1)}, ${P_EL1.toFixed(1)}, phi);
            a = 0.25 + 0.2 * k; col = mix(vec3(1.0), uInk, 0.55);        // wet, dilute layer
          } else {
            float k = smoothstep(${(P_SQ - 6).toFixed(1)}, ${(P_SQ + 2).toFixed(1)}, phi);
            a = mix(0.45, 0.95, k); col = mix(mix(vec3(1.0), uInk, 0.55), uInk, k);   // packed paste
          }
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
        }` }));
    film.renderOrder = 3;
    root.add(film);

    /* ================= squeegee, electrodes, cleaner, wiper, sponge, squeezer ================= */
    const RSQ = 0.2, RCL = 0.22, RSP = 0.3, RSZ = 0.12;
    const sqPos = polar(0, 0, RD + RSQ + LAYER_T * 0.5, W_SQ);
    const squeegee = part(zCyl(RSQ, DEPTH, 40), M.steel); squeegee.position.set(...sqPos, 0); root.add(squeegee);
    squeegee.add(mk(0.06, RSQ - 0.09));
    const electrode = part(sector(RD + 0.16, RD + 0.22, W_EL1 + 4, W_EL0 - 4, DEPTH), M.copper); root.add(electrode);
    const backEl = part(sector(RD + 0.16, RD + 0.22, W_EL1 - 26, W_EL1 - 6, DEPTH), M.copper); root.add(backEl);
    const gapMat = new THREE.MeshBasicMaterial({ color: inkC, transparent: true, opacity: 0.14, depthWrite: false });
    const gapInk = new THREE.Mesh(sector(RD + 0.003, RD + 0.16, W_EL1 + 2, W_EL0 - 2, DEPTH - 0.02), gapMat); root.add(gapInk);
    const clPos = polar(0, 0, RD + RCL + 0.004, W_CLEAN);
    const cleaner = part(zCyl(RCL, DEPTH, 40), M.steel); cleaner.position.set(...clPos, 0); root.add(cleaner);
    cleaner.add(mk(0.06, RCL - 0.09));
    const cleanerFilm = new THREE.Mesh(sector(RCL + 0.002, RCL + 0.02, 120, 330, DEPTH - 0.04), new THREE.MeshBasicMaterial({ color: inkC, transparent: true, opacity: 0.55, depthWrite: false }));
    cleanerFilm.position.copy(cleaner.position); root.add(cleanerFilm);
    const spPos = polar(clPos[0], clPos[1], RCL + RSP + 0.004, -32);
    const sponge = part(zCyl(RSP, DEPTH, 40), toon('#e6dcc6')); sponge.position.set(...spPos, 0); root.add(sponge);
    sponge.add(mk(0.08, RSP - 0.12));
    const wiperPos = polar(clPos[0], clPos[1], RCL + 0.12, 62);
    const wiper = part(new THREE.BoxGeometry(0.3, 0.035, DEPTH), M.rubber); wiper.position.set(...wiperPos, 0); wiper.rotation.z = (62 - 70) * D2R; root.add(wiper);
    const szPos = polar(spPos[0], spPos[1], RSP + RSZ + 0.004, -100);
    const squeezer = part(zCyl(RSZ, DEPTH, 28), M.steel); squeezer.position.set(...szPos, 0); root.add(squeezer);

    /* ================= ink tray, inlet, housing ================= */
    const trayY = -1.45;
    const pool = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, DEPTH - 0.06), new THREE.MeshBasicMaterial({ color: inkC, transparent: true, opacity: 0.2, depthWrite: false }));
    pool.position.set(0.2, trayY, 0); flow.add(pool);
    const tray = ghost(new THREE.BoxGeometry(3.0, 0.3, DEPTH + 0.05)); tray.position.set(0.2, trayY + 0.03, 0); housing.add(tray);
    const inletCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.9, trayY - 0.15, 0), new THREE.Vector3(-0.55, -0.95, 0), new THREE.Vector3(-0.32, -0.62, 0)]);
    const inlet = part(new THREE.TubeGeometry(inletCurve, 30, 0.06, 12), M.glass, { edges: false, outline: false }); root.add(inlet);
    root.add(kit.ghostRings(inletCurve, 0.06, 5));
    const box = ghost(new THREE.BoxGeometry(3.25, 1.95, DEPTH + 0.12)); box.position.set(0.2, -0.62, 0); housing.add(box);

    /* ================= flows: thin ink in, oil squeezed out, ink back to the tank ================= */
    const elMid = (W_EL0 + W_EL1) / 2;
    const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);
    const inStream = stream([v(-0.95, trayY - 0.1, 0.1), v(-0.58, -0.95, 0.1), v(-0.34, -0.62, 0.15), v(...polar(0, 0, RD + 0.1, W_EL1 + 8), 0.2),
      v(...polar(0, 0, RD + 0.08, elMid), 0.25), v(...polar(0, 0, RD + 0.05, W_EL0 + 10), 0.3)], inkC, { parent: flow, count: 46, size: 5 });
    const oilStream = stream([v(...polar(0, 0, RD + 0.06, W_SQ - 18), 0.35), v(-0.95, -0.1, 0.4), v(-1.15, -0.7, 0.35), v(-1.05, trayY + 0.1, 0.3)],
      new THREE.Color(HUES.ochre), { parent: flow, count: 26, size: 5 });
    const backStream = stream([v(...polar(clPos[0], clPos[1], RCL + 0.04, 90), 0.4), v(...polar(spPos[0], spPos[1], RSP + 0.05, 20), 0.45),
      v(spPos[0] + RSP + 0.1, spPos[1] - 0.4, 0.4), v(1.45, trayY + 0.12, 0.35)], new THREE.Color(HUES.grey), { parent: flow, count: 28, size: 5 });

    /* ================= pose ================= */
    let last = state.theta;
    function pose(theta, dt, s) {
      const step = Math.abs(theta - last) < 180 ? theta - last : 0;
      last = theta;
      dev.rotation.z = -mod(theta, 360) * D2R;                                 // clockwise
      const surf = RD * theta * D2R;                                            // surface travel
      plateUni.uS.value = surf;
      filmUni.uTh.value = theta;
      squeegee.rotation.z = mod(surf / RSQ, Math.PI * 2);
      cleaner.rotation.z = mod(surf / RCL, Math.PI * 2);
      sponge.rotation.z = -mod(surf / RSP * 0.6, Math.PI * 2);
      squeezer.rotation.z = mod(surf / RSZ * 0.6, Math.PI * 2);
      const k = Math.max(0, step);
      inStream.advance(k * 0.0035); oilStream.advance(k * 0.004); backStream.advance(k * 0.004);
      const moving = s.playing || s.tween || s.scrubbing ? 1 : 0.6;
      inStream.mat.opacity = 0.9 * moving; oilStream.mat.opacity = 0.85 * moving; backStream.mat.opacity = 0.85 * moving;
    }

    const at = (p, z = DEPTH / 2) => (vv) => vv.set(p[0], p[1], z);
    return {
      root,
      pose,
      setLayer(key, on) {
        if (key === 'housing') housing.visible = on;
        if (key === 'flow') flow.visible = on;
      },
      callouts: [
        { n: 1, name: 'Developer roller (−450 V)', at: at(polar(0, 0, RD * 0.8, 200)) },
        { n: 2, name: 'Squeegee roller (−750 V)', at: at(sqPos) },
        { n: 3, name: 'Electrode (−1,350 V)', at: at(polar(0, 0, RD + 0.19, -95)) },
        { n: 4, name: 'Cleaner roller (−200 V)', at: at(clPos) },
        { n: 5, name: 'Wiper blade', at: at(wiperPos) },
        { n: 6, name: 'Sponge roller', at: at(spPos) },
        { n: 7, name: 'Squeezer roller', at: at(szPos) },
        { n: 8, name: 'Ink inlet (2–3 % solids)', at: (vv) => inletCurve.getPointAt(0.35, vv) },
        { n: 9, name: 'Ink return to tank', at: at([1.2, trayY + 0.05]) },
        { n: 10, name: 'Photo imaging plate', at: at(polar(PIPC[0], PIPC[1], RPIP, 252), (DEPTH + 0.3) / 2) },
        { n: 11, name: 'Ink paste (20–25 % solids)', at: at(polar(0, 0, RD + 0.05, 125)) },
      ],
      readouts: [
        { label: 'This spot', value: ({ phi }) => {
          if (phi < P_CLEAN) return 'gave its ink to an image dot';
          if (phi < P_EL0) return 'clean, bare roller';
          if (phi < P_SQ - 6) return { text: `wet layer, ~${solids(phi).toFixed(0)} % solids`, cls: 'on' };
          return { text: `paste, ~${solids(phi).toFixed(0)} % solids`, cls: 'on' };
        } },
        { label: 'Field acting', value: ({ phase }) => ['cleaner −200 V pulls leftovers', 'electrode −1,350 V pushes ink on', 'squeegee −750 V packs it', 'plate dots −50 V pull ink off'][phase] },
        { label: 'Plate', value: () => 'dots −50 V, background −950 V' },
        { label: 'Roller turns', value: ({ s }) => `${Math.round((s.rate / (2 * Math.PI * REAL_R_M)) * 60).toLocaleString('en-US')} rpm (est.)` },
      ],
    };
  },
};
