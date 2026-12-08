/* =========================================================================
   Step 8: multi-shot, one-shot and EPM. Blanket drum and impression drum seen
   end-on; ink layers show as coloured bands on the drums' front faces (drawn
   far thicker than the real sub-micron films). A preview card shows the picture
   building up.
   Multi-shot: the gripper holds the sheet for one turn per colour.
   One-shot: all colours stack on the blanket, then transfer together.
   EPM: CMY only, black built from the three, so 3 turns instead of 4
   (index.html sources 2, 4, 7, 14, 19).
   ========================================================================= */
import { THREE, clamp01 } from '../../kit.js';

const TAU = Math.PI * 2;
const RB = 1, RC = 0.5, DEPTH = 1.0;
const BC = new THREE.Vector3(-0.75, 0.5, 0);
const NIP_DIR = -50 * Math.PI / 180;                       // from blanket centre towards the impression drum
const CC = new THREE.Vector3(BC.x + (RB + RC + 0.012) * Math.cos(NIP_DIR), BC.y + (RB + RC + 0.012) * Math.sin(NIP_DIR), 0);
const PHI_NB = NIP_DIR, PHI_NC = NIP_DIR + Math.PI;        // nip angle on each drum
const PHI_PLATE = 150 * Math.PI / 180;                     // where the plate touches the blanket
const S = 0.84 * TAU;                                      // sheet length round the impression drum
const L = S * RC / RB;                                     // the same length on the blanket
const TH = 0.05;                                           // drawn layer thickness
export const INKS = [
  { key: 'c', name: 'cyan', hex: '#1597d3' }, { key: 'm', name: 'magenta', hex: '#d42a7f' },
  { key: 'y', name: 'yellow', hex: '#e2ab00' }, { key: 'k', name: 'black', hex: '#2b3242' },
];

/* ---------- the picture, as four separations ---------- */
const PW = 440, PH = 314;
function sep(j, epm) {
  const c = document.createElement('canvas'); c.width = PW; c.height = PH;
  const x = c.getContext('2d');
  x.fillStyle = INKS[j].hex;
  const blackShapes = () => {
    // boat, sail and birds
    x.beginPath(); x.moveTo(250, 228); x.lineTo(345, 228); x.lineTo(330, 246); x.lineTo(262, 246); x.fill();
    x.fillRect(296, 128, 4, 100);
    x.beginPath(); x.moveTo(302, 132); x.lineTo(302, 222); x.lineTo(346, 222); x.fill();
    x.lineWidth = 3; x.strokeStyle = INKS[j].hex;
    for (const [bx, by] of [[120, 70], [150, 92], [182, 64]]) { x.beginPath(); x.moveTo(bx - 12, by - 6); x.quadraticCurveTo(bx - 4, by - 9, bx, by); x.quadraticCurveTo(bx + 4, by - 9, bx + 12, by - 6); x.stroke(); }
  };
  if (j === 0) {
    x.globalAlpha = 0.28; x.fillRect(0, 0, PW, 190); x.globalAlpha = 1;
    x.beginPath(); x.moveTo(0, 210);
    for (let px = 0; px <= PW; px += 10) x.lineTo(px, 206 + Math.sin(px / 26) * 5);
    x.lineTo(PW, PH); x.lineTo(0, PH); x.fill();
    x.beginPath(); x.moveTo(0, 214); x.quadraticCurveTo(80, 120, 190, 214); x.fill();
  }
  if (j === 1) { x.globalAlpha = 0.5; x.beginPath(); x.arc(330, 92, 46, 0, TAU); x.fill(); x.globalAlpha = 1; }
  if (j === 2) {
    x.beginPath(); x.arc(330, 92, 46, 0, TAU); x.fill();
    x.beginPath(); x.moveTo(0, 214); x.quadraticCurveTo(80, 120, 190, 214); x.fill();
  }
  if (j === 3 || (epm && j < 3)) blackShapes();
  return c;
}
const seps = { std: [0, 1, 2, 3].map((j) => sep(j, false)), epm: [0, 1, 2].map((j) => sep(j, true)) };

export default function modes(ctx) {
  const { kit } = ctx;
  const { part, M, lineMat, toon } = kit;
  const group = new THREE.Group();
  const zCyl = (r, len, seg = 64) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);

  /* ---------- drums ---------- */
  const B = new THREE.Group(); B.position.copy(BC); group.add(B);
  const bSpin = part(zCyl(RB, DEPTH, 96), toon('#c9d1de'));
  B.add(bSpin);
  bSpin.add(part(zCyl(0.09, DEPTH + 0.3, 16), M.dark));
  const bMark = kit.markLine(0.3, 0.6); bMark.position.z = DEPTH / 2 + 0.003; bSpin.add(bMark);
  const C = new THREE.Group(); C.position.copy(CC); group.add(C);
  const cSpin = part(zCyl(RC, DEPTH, 72), M.alloy);
  C.add(cSpin);
  cSpin.add(part(zCyl(0.07, DEPTH + 0.3, 16), M.dark));
  // the sheet, wrapped on the impression drum (rotates with it)
  const sheetLat = new THREE.Mesh(new THREE.CylinderGeometry(RC + 0.008, RC + 0.008, DEPTH - 0.1, 64, 1, true, 0, S).rotateX(Math.PI / 2), toon('#fbfbf7', { side: THREE.DoubleSide }));
  cSpin.add(sheetLat);
  // the plate drum, which hands one colour at a time to the blanket
  const ph = new THREE.Group();
  ph.position.set(BC.x + (2 * RB + 0.008) * Math.cos(PHI_PLATE), BC.y + (2 * RB + 0.008) * Math.sin(PHI_PLATE), 0);
  const pSpin = part(zCyl(RB, DEPTH, 96), toon('#e2e7de'));
  pSpin.add(part(zCyl(0.09, DEPTH + 0.3, 16), M.dark));
  const pMark = kit.markLine(0.3, 0.6); pMark.position.z = DEPTH / 2 + 0.003; pSpin.add(pMark);
  ph.add(pSpin);
  group.add(ph);

  /* ---------- layer bands on the front faces, rebuilt every frame ---------- */
  const bands = [];
  function band(i) {
    if (!bands[i]) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      m.renderOrder = 2; group.add(m); bands[i] = m;
    }
    return bands[i];
  }
  let nb = 0;
  function ring(center, r0, r1, a0, a1, hex, z = DEPTH / 2 + 0.004) {
    if (a1 - a0 < 0.002) return;
    const m = band(nb++);
    m.geometry.dispose();
    m.geometry = new THREE.RingGeometry(r0, r1, Math.max(4, Math.ceil((a1 - a0) * 16)), 1, a0, a1 - a0);
    m.material.color.set(hex);
    m.position.set(center.x, center.y, z + nb * 0.0004);
    m.visible = true;
  }

  /* ---------- preview card ---------- */
  const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
  const cx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const PV_W = 1.75, PV_H = PV_W * PH / PW;
  const pvGeo = new THREE.PlaneGeometry(PV_W, PV_H);
  const preview = new THREE.Group();
  preview.add(new THREE.Mesh(pvGeo, new THREE.MeshBasicMaterial({ map: tex, fog: false })));
  preview.add(new THREE.LineSegments(new THREE.EdgesGeometry(pvGeo), lineMat));
  preview.position.set(2.45, 0.35, 0.3);
  preview.rotation.y = -0.18;
  group.add(preview);
  function paintPreview(layers) {
    cx.globalCompositeOperation = 'source-over';
    cx.fillStyle = '#fbfbf7'; cx.fillRect(0, 0, PW, PH);
    cx.globalCompositeOperation = 'multiply';
    for (const [img, f] of layers) {
      if (f <= 0) continue;
      cx.drawImage(img, 0, 0, PW, PH * f, 0, 0, PW, PH * f);
    }
    cx.globalCompositeOperation = 'source-over';
    tex.needsUpdate = true;
  }

  /* ---------- timeline ---------- */
  const st = { mode: 'multi', t: 0, seen: new Set(), label: '' };
  const TURN = 1.25;                       // seconds per impression-drum turn (multi) or blanket turn (one-shot)
  function length(mode) { return mode === 'one' ? (4 + L / TAU + 0.25) * TURN : ((mode === 'epm' ? 3 : 4) + 0.15) * TURN; }
  const HOLD = 2.2;

  function compute() {
    nb = 0;
    const mode = st.mode;
    const n = mode === 'epm' ? 3 : 4;
    const inks = INKS.slice(0, n);
    const img = mode === 'epm' ? seps.epm : seps.std;
    const total = length(mode);
    const t = ctx.RM ? total : Math.min(st.t, total);
    const preview = [];
    if (mode !== 'one') {
      const tau = t / TURN - 0.15;                   // impression-drum turns; 0 = sheet's front edge at the nip
      const lead = PHI_NC + TAU * tau;
      cSpin.rotation.z = lead;
      bSpin.rotation.z = -tau * TAU * RC / RB;
      pSpin.rotation.z = -bSpin.rotation.z;
      const k = Math.floor(Math.max(0, tau)), f = tau - Math.floor(tau);
      for (let j = 0; j < n; j++) {
        let span = 0;
        if (tau >= 0) span = j < k ? S : j === k ? Math.min(f * TAU, S) : 0;
        if (tau >= n) span = S;
        if (span > 0) ring(CC, RC + 0.012 + j * TH, RC + 0.012 + (j + 1) * TH, lead - span, lead, inks[j].hex);
        preview.push([img[j], span / S]);
        // the separation on the blanket, heading for the nip
        const uLead = (j - tau) * TAU * RC / RB;
        // only the part the plate has already laid down (upstream of the plate nip it isn't there yet)
        const u0 = Math.max(0, uLead), u1 = Math.min(uLead + L, PHI_PLATE - PHI_NB);
        if (u1 > u0) ring(BC, RB + 0.004, RB + 0.004 + TH, PHI_NB + u0, PHI_NB + u1, inks[j].hex);
      }
      st.label = tau < 0 ? 'Gripper takes the sheet' : tau >= n ? `${n} turns, ${n} colours: done` : `Turn ${k + 1} of ${n}: ${inks[k].name}`;
    } else {
      const tb = t / TURN - 0.1;                      // blanket turns
      bSpin.rotation.z = -tb * TAU;
      pSpin.rotation.z = -bSpin.rotation.z;
      const uLead = (n - tb) * TAU;                    // the stack's front edge, measured upstream of the impression nip
      cSpin.rotation.z = PHI_NC + (tb - n) * TAU * RB / RC;
      const dPlate = PHI_PLATE - PHI_NB;
      let collected = 0;
      for (let j = 0; j < n; j++) {
        const tj = j + 1 - dPlate / TAU;               // blanket turn when this colour starts arriving from the plate
        const cov = clamp01((tb - tj) * TAU / L) * L;
        if (cov > 0) {
          collected = j + 1;
          const a0 = Math.max(0, uLead), a1 = Math.min(uLead + cov, uLead + L);
          if (a1 > a0) ring(BC, RB + 0.004 + j * TH, RB + 0.004 + (j + 1) * TH, PHI_NB + a0, PHI_NB + a1, inks[j].hex);
        }
      }
      const span = clamp01((tb - n) * TAU * RB / RC / S) * S;
      const lead = PHI_NC + (tb - n) * TAU * RB / RC;
      for (let j = 0; j < n; j++) {
        if (span > 0) ring(CC, RC + 0.012 + j * TH, RC + 0.012 + (j + 1) * TH, lead - span, lead, inks[j].hex);
        preview.push([img[j], span / S]);
      }
      st.label = tb < n ? (collected ? `Blanket turn ${Math.min(n, Math.max(1, Math.ceil(tb - 0.5)))}: ${collected} of ${n} colours collected` : 'The blanket collects the colours first') : span >= S ? 'All colours landed at once' : 'One transfer: all colours at once';
    }
    for (let i = nb; i < bands.length; i++) bands[i].visible = false;
    paintPreview(preview);
    return t >= total;
  }

  // the sheet trails its front edge: cylinder theta [0, S] -> local angles [-S, 0]; cSpin turns local 0 to `lead`
  sheetLat.rotation.z = Math.PI / 2 - S;

  return {
    group, st, INKS,
    setMode(m) { st.mode = m; st.t = 0; st.seen.add(m); compute(); },
    /** Phones: put the preview under the drums instead of beside them. */
    layout(narrow) {
      if (narrow) { preview.position.set(-0.55, -2.25, 0.3); preview.rotation.y = 0; }
      else { preview.position.set(2.45, 0.35, 0.3); preview.rotation.y = -0.18; }
    },
    update(dt) {
      if (!ctx.RM) {
        st.t += dt;
        if (st.t > length(st.mode) + HOLD) st.t = 0;
      }
      compute();
    },
    get finished() { return ctx.RM || st.t >= length(st.mode); },
    cPoint: (out = new THREE.Vector3()) => out.set(CC.x + RC * 0.75, CC.y - RC * 0.95, DEPTH / 2),
    bPoint: (out = new THREE.Vector3()) => out.set(BC.x - RB * 0.6, BC.y + RB * 0.95, DEPTH / 2),
    previewPoint: (out = new THREE.Vector3()) => out.set(preview.position.x - PV_W * 0.48, preview.position.y + PV_H / 2 + 0.16, preview.position.z),
    platePoint: (out = new THREE.Vector3()) => out.copy(ph.position).add(new THREE.Vector3(-0.35, 0.55, DEPTH / 2)),
  };
}
