/* =========================================================================
   The bench: a simplified LEP engine seen from the front, big enough to touch.
   Plate drum (PIP) on top, blanket drum (ITM) under it, impression drum and a
   sheet under that. One drawing travels the whole way:
     charge (step 2) -> laser exposure (3) -> ink (4) -> blanket + heat (5) -> paper (6).
   Turning: plate front moves down, blanket front moves up, impression front
   moves down, so the plate hands the image to the blanket (mirrored) and the
   blanket hands it to paper (right-reading again), as on the press.
   Facts used: plate charged to about -950 V, exposed dots about -50 V,
   developer roller -450 V, blanket ~100 C, 100 % transfer (index.html sources 3, 4, 5, 8).
   ========================================================================= */
import { THREE, smooth, clamp01 } from '../../kit.js';
import { makeDrum, makeSheet } from '../surface.js';
import { art, drawStrokes, inkImage, blitRows, mask } from '../art.js';

const TAU = Math.PI * 2;
const R = 1, LEN = 2.8;
const PC = new THREE.Vector3(0, 1, 0);
const BC = new THREE.Vector3(0, -1.004, 0);
const RC = 0.5;
const SHEET_T = 0.008;
const SHEET_Y = BC.y - R - SHEET_T / 2;
const CC = new THREE.Vector3(0, SHEET_Y - SHEET_T / 2 - RC - 0.002, 0);
const TC = 0.08, ARC = 1.54, FW = 2.2;          // the drawing's frame on the plate: centre angle, height (rad), width
const MAG = '#d42a7f';
const COL = { bare: '#e2e7de', charged: '#d5e0f1', latent: '#a3b1c9', minus: '#2f7de1', rubber: '#c9d1de' };
const CHARGE_LO = -1.0, CHARGE_HI = 1.45;       // charge roller travel (plate angle)
const BID_LO = -0.85, BID_HI = 1.2;              // ink roller travel
const RR = 0.15, RD = 0.2;                       // charge roller and developer roller radii
const ROW_TOP = TC + ARC / 2;                    // plate angle of the drawing's top row
// rows of the drawing (0 = top) that have passed the plate->blanket nip after plate turn s
const rowCutPlate = (s) => (ROW_TOP + Math.PI / 2 - s) / ARC;
// rows that have passed the blanket->paper nip after blanket turn s6 (counted from the end of step 5)
const rowCutPaper = (s6) => (1.5 * Math.PI - s6 + ROW_TOP) / ARC;
const S6_FIRST = 1.5 * Math.PI + ROW_TOP - ARC;  // first row (bottom of the drawing) reaches the paper
const S6_PRE = S6_FIRST - 0.06;
// the sheet's leading (near) margin is wider: it peeks out of the nip before printing, and holds the footer
const SHEET_MT = 0.3, SHEET_MB = 0.75, SHEET_W = 2.5, SHEET_L = ARC * R + SHEET_MT + SHEET_MB;
const S6_END = 1.5 * Math.PI + TC + (0.08 + ARC / 2 + SHEET_MT) / R;
const SHEET_DZ = (SHEET_MB - SHEET_MT) / 2;     // sheet centre ahead of the drawing's centre

export default function bench(ctx) {
  const { kit } = ctx;
  const { part, ghost, M, toon } = kit;
  const group = new THREE.Group();

  /* ---------- drums ---------- */
  const P = makeDrum(kit, { r: R, len: LEN, base: COL.bare });
  P.group.position.copy(PC); group.add(P.group);
  const B = makeDrum(kit, { r: R, len: LEN, base: COL.rubber, cap: M.steel });
  B.group.position.copy(BC); group.add(B.group);
  const C = makeDrum(kit, { r: RC, len: LEN, base: '#eef1f5', ppu: 60 });
  C.group.position.copy(CC); group.add(C.group);
  C.clear(); C.refresh();
  const FP = P.frame(TC, ARC, FW);
  const FB = B.frame(-TC, ARC, FW);
  const IW = Math.round(FP.w), IH = Math.round(FP.h);

  /* ---------- laser head over the plate ---------- */
  const laser = new THREE.Group();
  laser.position.set(0, PC.y + R + 0.34, 0.06);
  laser.add(part(new THREE.BoxGeometry(LEN + 0.2, 0.26, 0.46), M.valve));
  const slit = new THREE.Mesh(new THREE.BoxGeometry(LEN - 0.1, 0.02, 0.06), new THREE.MeshBasicMaterial({ color: 0xe5482f }));
  slit.position.set(0, -0.135, 0); laser.add(slit);
  group.add(laser);
  const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const beam = new THREE.Line(beamGeo, new THREE.LineBasicMaterial({ color: 0xe5482f, transparent: true, opacity: 0.9 }));
  beam.visible = false; beam.renderOrder = 6; group.add(beam);
  const spot = kit.flash(0.16); spot.visible = false; group.add(spot);

  /* ---------- charge roller and ink developer (BID), riding on the plate ---------- */
  const chargeRoller = new THREE.Group();
  const crSpin = part(kit.xCyl(RR, LEN - 0.2, 40), toon('#59616f'));
  chargeRoller.add(crSpin);
  crSpin.add(part(kit.xCyl(0.04, LEN + 0.2, 12), M.steel));
  group.add(chargeRoller);

  const bid = new THREE.Group();
  const devSpin = part(kit.xCyl(RD, LEN - 0.3, 40), toon('#c84e8c'));
  bid.add(devSpin);
  devSpin.add(part(kit.xCyl(0.05, LEN + 0.1, 12), M.steel));
  const bidBox = ghost(new THREE.BoxGeometry(LEN - 0.1, 0.42, 0.3));
  bidBox.position.set(0, 0, 0.32);       // set on the radial axis in placeRoller()
  bid.add(bidBox);
  const bidTray = new THREE.Mesh(new THREE.BoxGeometry(LEN - 0.3, 0.3, 0.2), new THREE.MeshBasicMaterial({ color: MAG, transparent: true, opacity: 0.18, depthWrite: false }));
  bid.add(bidTray);
  group.add(bid);
  function placeRoller(g, a, rr, outer = []) {
    const d = R + rr + 0.004;
    g.position.set(0, PC.y + d * Math.sin(a), d * Math.cos(a));
    g.rotation.x = -a;                     // local +Z points away from the plate
    for (const [obj, off] of outer) obj.position.set(0, 0, off);
  }

  /* ---------- heater lamps over the blanket (step 5) ---------- */
  const lamps = new THREE.Group();
  const lampMat = toon('#d39a63');
  for (const a of [-1.32, -1.58]) {
    const l = part(kit.xCyl(0.045, LEN - 0.2, 14), lampMat);
    l.position.set(0, BC.y + 1.2 * Math.sin(a), 1.2 * Math.cos(a));
    lamps.add(l);
  }
  const hood = ghost(new THREE.CylinderGeometry(1.36, 1.36, LEN, 24, 1, true, Math.PI - 1.75, 0.6).rotateZ(Math.PI / 2));
  hood.position.copy(BC);
  lamps.add(hood);
  group.add(lamps);

  /* ---------- the sheet ---------- */
  const sheet = makeSheet(kit, { w: SHEET_W, l: SHEET_L, ppu: 200 });
  group.add(sheet.group);
  const SA = { x: ((SHEET_W - FW) / 2) * 200, y: SHEET_MT * 200, w: FW * 200, h: ARC * R * 200 };

  /* ---------- ink particles (BID) and oil vapour (blanket) ---------- */
  const NP = 420;
  const pGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NP * 3), 3));
  const pMat = new THREE.PointsMaterial({ color: MAG, size: 4.5, sizeAttenuation: false, transparent: true, depthWrite: false });
  const pts = new THREE.Points(pGeo, pMat);
  pts.frustumCulled = false; pts.renderOrder = 4; group.add(pts);
  const parts = Array.from({ length: NP }, () => ({ life: 0, t: 0, a: new THREE.Vector3(), b: new THREE.Vector3(), back: false }));
  const vGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(160 * 3), 3));
  const vMat = new THREE.PointsMaterial({ color: 0x8a96aa, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false });
  const vap = new THREE.Points(vGeo, vMat);
  vap.frustumCulled = false; group.add(vap);
  const vp = Array.from({ length: 160 }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));

  /* ---------- state ---------- */
  const st = {
    stage: 2,
    charge: null,           // [lo, hi] plate angles charged
    latent: false,          // show the exposed drawing
    ink: null,              // [lo, hi] plate angles inked
    s: 0,                   // plate/blanket turn during the transfer (0..2PI)
    onBlanket: false,
    heat: 25,               // blanket temperature, C
    s6: 0,                  // blanket turn while printing
    printed: false,
    cr: CHARGE_LO, bidA: -2.1,
    dirty: true,
    anims: [],
  };
  let samples = [];

  function paintPlate() {
    P.clear();
    const c = P.ctx;
    if (st.charge) {
      const y0 = P.rowOf(st.charge[1]), y1 = P.rowOf(st.charge[0]);
      const x0 = P.colOf(-LEN / 2 + 0.08), x1 = P.colOf(LEN / 2 - 0.08);
      c.fillStyle = COL.charged; c.fillRect(x0, y0, x1 - x0, y1 - y0);
      c.fillStyle = COL.minus; c.globalAlpha = 0.6;
      const g = 17;
      for (let y = Math.ceil(y0 / g) * g; y < y1 - 4; y += g) {
        const off = (Math.round(y / g) % 2) * (g / 2);
        for (let x = x0 + 6 + off; x < x1 - 8; x += g) c.fillRect(x, y, 7, 2);
      }
      c.globalAlpha = 1;
      if (st.stage === 3) {
        // the image area you can draw in
        c.save(); c.setLineDash([10, 7]); c.strokeStyle = '#7b8aa6'; c.lineWidth = 2;
        c.strokeRect(FP.x + 1, FP.y + 1, FP.w - 2, FP.h - 2); c.restore();
      }
      if (st.latent && !art.empty) {
        c.save();
        c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
        drawStrokes(c, FP, { color: COL.latent });
        c.restore();
      }
    }
    if (st.ink && !art.empty) {
      const r0 = (ROW_TOP - st.ink[1]) / ARC, r1 = (ROW_TOP - st.ink[0]) / ARC;
      const cut = st.stage === 5 ? rowCutPlate(st.s) : 2;
      blitRows(c, inkImage(IW, IH, MAG, 0.5, { oil: false, cell: 4 }), FP, Math.max(0, r0), Math.min(1, r1, cut));
    }
    P.refresh();
  }
  function blanketColor() {
    const k = clamp01((st.heat - 25) / 140);
    return '#' + new THREE.Color(COL.rubber).lerp(new THREE.Color('#e9b59d'), k * 0.75).getHexString();
  }
  function paintBlanket() {
    B.clear(blanketColor());
    if (st.onBlanket && !art.empty) {
      const lv = smooth(25, 100, st.heat);
      const img = inkImage(IW, IH, MAG, lv, { oil: true, cell: 5 });
      const r0 = st.stage === 5 ? rowCutPlate(st.s) : 0;
      const r1 = st.stage >= 6 ? rowCutPaper(st.s6) : 1;
      blitRows(B.ctx, img, FB, Math.max(0, r0), Math.min(1, r1), { flipY: true });
    }
    B.refresh();
  }
  function paintSheet() {
    sheet.clear();
    if (st.stage >= 6 && !art.empty) {
      const r0 = Math.max(0, rowCutPaper(st.s6));
      blitRows(sheet.ctx, inkImage(Math.round(SA.w), Math.round(SA.h), MAG, 1, { oil: false }), SA, r0, 1);
    }
    sheet.refresh();
  }
  function paint() { paintPlate(); paintBlanket(); paintSheet(); st.dirty = false; }

  function pose() {
    P.spin.rotation.x = st.stage >= 5 ? st.s + (st.stage >= 6 ? st.s6 : 0) : 0;
    B.spin.rotation.x = -(st.stage >= 5 ? st.s + (st.stage >= 6 ? st.s6 : 0) : 0);
    const roll = Math.max(0, st.s6 - S6_PRE);
    C.spin.rotation.x = st.stage >= 6 ? (st.s6 * R) / RC : 0;
    placeRoller(chargeRoller, st.cr, RR);
    crSpin.rotation.x = (st.cr * R) / RR;
    placeRoller(bid, st.bidA, RD, [[bidBox, 0.36], [bidTray, 0.34]]);
    bid.visible = st.stage === 4;
    devSpin.rotation.x = (st.bidA * R) / RD;
    const z = R * (Math.max(st.s6, S6_PRE) - (1.5 * Math.PI + TC)) + SHEET_DZ;
    sheet.group.position.set(0, SHEET_Y, st.stage >= 6 ? z : 3);
    sheet.group.visible = st.stage === 6;
    C.group.visible = st.stage >= 6;
    lamps.visible = st.stage === 5;
    machine.visible = st.stage !== 10;
    void roll;
  }

  /* ---------- small tween helper (instant under reduced motion) ---------- */
  function tween(key, to, dur, done) {
    st.anims = st.anims.filter((a) => a.key !== key);
    if (ctx.RM || dur <= 0) { st[key] = to; st.dirty = true; done?.(); return; }
    st.anims.push({ key, from: st[key], to, t: 0, dur, done });
  }

  /* ---------- ink particles ---------- */
  const tmp = new THREE.Vector3();
  function spawn(a, b, back = false) {
    const p = parts.find((q) => q.life <= 0);
    if (!p) return;
    p.a.copy(a); p.b.copy(b); p.t = 0; p.life = 1; p.back = back;
    p.dur = 0.22 + Math.random() * 0.18;
  }
  function inkBand(h0, h1) {
    if (ctx.RM || !samples.length) return;
    const rc = BID_LO;
    for (const [fx, fy] of samples) {
      const th = ROW_TOP - fy * ARC;
      if (th < h0 || th > h1) continue;
      const target = P.framePoint(FP, fx, fy, new THREE.Vector3(), 0, 0.012).add(PC);
      const d = R + RD;
      const src = new THREE.Vector3(target.x, PC.y + d * Math.sin(h1), d * Math.cos(h1));
      spawn(src, target);
    }
    // a few particles head for the background and get pushed back
    for (let k = 0; k < 3; k++) {
      const th = h0 + Math.random() * (h1 - h0);
      const x = (Math.random() - 0.5) * FW;
      const target = new THREE.Vector3(x, PC.y + (R + 0.01) * Math.sin(th), (R + 0.01) * Math.cos(th));
      const d = R + RD;
      spawn(new THREE.Vector3(x, PC.y + d * Math.sin(h1), d * Math.cos(h1)), target, true);
    }
    void rc;
  }
  function stepParticles(dt) {
    const pos = pGeo.attributes.position;
    let any = false;
    parts.forEach((p, i) => {
      if (p.life <= 0) { pos.setXYZ(i, 0, -99, 0); return; }
      any = true;
      p.t += dt / p.dur;
      let k = p.t;
      if (p.back) k = p.t < 0.5 ? p.t : 1 - p.t;   // halfway, then back to the roller
      tmp.lerpVectors(p.a, p.b, Math.min(1, k * (p.back ? 1.2 : 1)));
      pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
      if (p.t >= 1) p.life = 0;
    });
    pos.needsUpdate = true;
    pts.visible = any;
  }
  function stepVapour(dt) {
    const pos = vGeo.attributes.position;
    const rate = st.stage === 5 && st.onBlanket && !ctx.RM ? smooth(45, 110, st.heat) * 70 : 0;
    let n = rate * dt + Math.random();
    for (const p of vp) {
      if (p.life <= 0 && n >= 1 && samples.length) {
        const [fx, fy] = samples[(Math.random() * samples.length) | 0];
        B.framePoint(FB, fx, 1 - fy, p.p, B.spin.rotation.x, 0.02).add(BC);
        p.v.set((Math.random() - 0.5) * 0.08, 0.35 + Math.random() * 0.25, 0.25 + Math.random() * 0.2);
        p.life = 1; n -= 1;
      }
    }
    vp.forEach((p, i) => {
      if (p.life <= 0) { pos.setXYZ(i, 0, -99, 0); return; }
      p.life -= dt / 1.3;
      p.p.addScaledVector(p.v, dt);
      pos.setXYZ(i, p.p.x, p.p.y, p.p.z);
    });
    pos.needsUpdate = true;
  }

  /* ---------- the stages ---------- */
  function stage(n) {
    if (n !== 10) clearPrints();
    st.anims = [];
    st.stage = n;
    beam.visible = spot.visible = false;
    parts.forEach((p) => { p.life = 0; });
    vp.forEach((p) => { p.life = 0; });
    if (n >= 4 && art.empty) art.seed();
    samples = art.samples(n === 4 ? 340 : 260);
    st.charge = n >= 3 && n <= 5 ? [CHARGE_LO, CHARGE_HI] : null;
    st.latent = n >= 3 && n <= 5;
    st.ink = n === 5 ? [BID_LO, BID_HI] : null;
    st.s = n >= 6 ? 0 : 0;
    st.onBlanket = n >= 6;
    st.heat = n >= 6 ? 100 : 25;
    st.s6 = n >= 10 ? S6_END : 0;
    st.printed = n >= 10;
    st.cr = n === 2 ? CHARGE_LO : 2.25;
    st.bidA = -1.3;
    if (n === 4) tween('bidA', BID_LO, 0.9);
    if (n >= 6) { st.stage = 6; if (n < 10) tween('s6', S6_PRE, 1.6); st.stage = n === 10 ? 10 : 6; }
    st.dirty = true;
    pose();
    paint();
  }

  // everything so far is the machine; prints live beside it
  const machine = new THREE.Group();
  [...group.children].forEach((c) => machine.add(c));
  group.add(machine);

  /* ---------- finale: your prints, each one different ---------- */
  const PRINT_INKS = ['#d42a7f', '#1597d3', '#2b3242', '#e2ab00', '#ff6fb1'];
  const prints = [];
  let printNo = 0;
  const SLOTS = [[0, 0, 0, 0], [-1.55, 0.18, -0.75, 0.1], [1.55, 0.14, -0.8, -0.09], [-2.9, 0.34, -1.5, 0.18], [2.9, 0.3, -1.55, -0.16]];
  const FIN = new THREE.Vector3(0, -0.3, 1.2);
  function drawPrint(c, W, H, n) {
    const color = PRINT_INKS[n % PRINT_INKS.length];
    c.fillStyle = sheet.paper; c.fillRect(0, 0, W, H);
    const k = W / SHEET_W;
    const rect = { x: ((SHEET_W - FW) / 2) * k, y: SHEET_MT * k, w: FW * k, h: ARC * R * k };
    blitRows(c, inkImage(Math.round(rect.w), Math.round(rect.h), color, 1, { oil: false }), rect, 0, 1);
    c.fillStyle = '#4a5263';
    c.font = `500 ${Math.round(k * 0.075)}px "Geist Mono", ui-monospace, monospace`;
    c.fillText('INDIGO, HANDS-ON', rect.x, SHEET_MT * k * 0.62);
    c.fillStyle = color;
    c.font = `500 ${Math.round(k * 0.11)}px "Geist Mono", ui-monospace, monospace`;
    const serial = `No. ${String(n + 1).padStart(4, '0')}`;
    c.fillText(serial, rect.x + rect.w - c.measureText(serial).width, H - SHEET_MB * k * 0.4);
    c.fillStyle = '#4a5263';
    c.font = `italic ${Math.round(k * 0.15)}px "Instrument Serif", Georgia, serif`;
    c.fillText('printed for you', rect.x, H - SHEET_MB * k * 0.4);
  }
  let fan = 1;
  const slotPose = (k, pos, quat) => {
    const [x, y, z, rz] = SLOTS[k];
    pos.set(FIN.x + x * fan, FIN.y + y * (fan < 1 ? 2.2 : 1), FIN.z + z);
    quat.setFromEuler(new THREE.Euler(Math.PI / 2 - 0.16, 0, rz));
  };
  function addPrint(fromPos) {
    const s = makeSheet(kit, { w: SHEET_W, l: SHEET_L, ppu: 200 });
    drawPrint(s.ctx, s.W, s.H, printNo);
    s.refresh();
    s.group.position.copy(fromPos);
    group.add(s.group);
    prints.unshift({ s, n: printNo++, t: 0, p0: fromPos.clone(), q0: new THREE.Quaternion(), p1: new THREE.Vector3(), q1: new THREE.Quaternion() });
    while (prints.length > SLOTS.length) { const old = prints.pop(); group.remove(old.s.group); old.s.dispose(); }
    prints.forEach((p, k) => {
      if (k > 0) { p.p0.copy(p.s.group.position); p.q0.copy(p.s.group.quaternion); p.t = 0; }
      slotPose(k, p.p1, p.q1);
    });
    if (ctx.RM) stepPrints(10);
  }
  function stepPrints(dt) {
    for (const p of prints) {
      if (p.t >= 1) continue;
      p.t = Math.min(1, p.t + dt / 1.1);
      const e = 1 - Math.pow(1 - p.t, 3);
      p.s.group.position.lerpVectors(p.p0, p.p1, e).y += Math.sin(e * Math.PI) * 0.5;
      p.s.group.quaternion.slerpQuaternions(p.q0, p.q1, e);
    }
  }
  function clearPrints() { prints.splice(0).forEach((p) => { group.remove(p.s.group); p.s.dispose(); }); }

  /** Plate angle under the pointer's screen height, for dragging a roller round the plate. */
  function angleAt(p, lo, hi, rr) {
    let best = lo, bd = Infinity;
    const d = R + rr;
    for (let k = 0; k <= 160; k++) {
      const a = lo + ((hi - lo) * k) / 160;
      const [, sy] = ctx.screen(tmp.set(0, PC.y + d * Math.sin(a), d * Math.cos(a)));
      const e = Math.abs(sy - p.y);
      if (e < bd) { bd = e; best = a; }
    }
    return best;
  }

  const api = {
    group, P, B, C, sheet, st, laser,
    stage,
    consts: { R, LEN, PC, BC, CC, TC, ARC, FW, S6_PRE, S6_END, SHEET_Y, CHARGE_LO, CHARGE_HI, BID_LO, BID_HI },
    tween,
    paint,
    // --- step 2: charge
    chargeTo(a) {
      a = Math.max(CHARGE_LO, Math.min(CHARGE_HI, a));
      st.cr = a;
      const lo = st.charge ? Math.min(st.charge[0], a) : Math.min(CHARGE_LO, a);
      const hi = st.charge ? Math.max(st.charge[1], a) : a;
      st.charge = hi - lo > 0.01 ? [lo, hi] : null;
      st.dirty = true;
    },
    chargedFrac: () => (st.charge ? clamp01((st.charge[1] - CHARGE_LO) / (CHARGE_HI - 0.08 - CHARGE_LO)) : 0),
    angleAt,
    crPoint: (out = new THREE.Vector3()) => { const d = R + RR; return out.set(LEN / 2 - 0.25, PC.y + d * Math.sin(st.cr), d * Math.cos(st.cr)); },
    // --- step 3: laser
    penAt(p) {
      const h = ctx.hit(p, P.mesh);
      if (!h || !h.uv) return null;
      const [cx, cy] = P.uvToCanvas(h.uv);
      const fx = (cx - FP.x) / FP.w, fy = (cy - FP.y) / FP.h;
      return { fx, fy, point: h.point, inside: fx > -0.01 && fx < 1.01 && fy > -0.01 && fy < 1.01 };
    },
    beamTo(point) {
      if (!point) { beam.visible = spot.visible = false; return; }
      const a = beamGeo.attributes.position;
      a.setXYZ(0, point.x, laser.position.y - 0.14, laser.position.z);
      a.setXYZ(1, point.x, point.y, point.z);
      a.needsUpdate = true;
      beamGeo.computeBoundingSphere();
      spot.position.copy(point);
      beam.visible = spot.visible = true;
    },
    framePoint(fx, fy, out = new THREE.Vector3()) { return P.framePoint(FP, fx, fy, out, P.spin.rotation.x, 0.01).add(PC); },
    blanketPoint(fx, fy, out = new THREE.Vector3()) { return B.framePoint(FB, fx, 1 - fy, out, B.spin.rotation.x, 0.01).add(BC); },
    /** A frame point well away from the drawing (for the background label). */
    emptySpot() {
      const m = mask(120, 84);
      const cands = [[0.93, 0.12], [0.06, 0.1], [0.93, 0.9], [0.06, 0.9], [0.5, 0.06], [0.75, 0.75], [0.3, 0.15]];
      for (const [fx, fy] of cands) {
        let clear = true;
        for (let dy = -6; dy <= 6 && clear; dy += 3) for (let dx = -6; dx <= 6; dx += 3) {
          const x = Math.round(fx * 119) + dx, y = Math.round(fy * 83) + dy;
          if (x < 0 || y < 0 || x > 119 || y > 83) continue;
          if (m.data[(y * 120 + x) * 4 + 3] > 40) { clear = false; break; }
        }
        if (clear) return [fx, fy];
      }
      return [0.95, 0.06];
    },
    linePoint() { return samples.length ? samples[(samples.length * 0.37) | 0] : [0.5, 0.5]; },
    refreshSamples(n = 260) { samples = art.samples(n); },
    // --- step 4: ink
    inkTo(a) {
      a = Math.max(BID_LO, Math.min(BID_HI, a));
      const prev = st.ink ? st.ink[1] : BID_LO;
      st.bidA = a;
      st.ink = [BID_LO, Math.max(prev, a)];
      if (a > prev) inkBand(prev, a);
      st.dirty = true;
    },
    inkedFrac: () => (st.ink ? clamp01((st.ink[1] - BID_LO) / (ROW_TOP + 0.05 - BID_LO)) : 0),
    bidPoint: (out = new THREE.Vector3()) => { const d = R + RD; return out.set(-LEN / 2 + 0.35, PC.y + d * Math.sin(st.bidA), d * Math.cos(st.bidA)); },
    // --- step 5
    transfer(done) { st.onBlanket = true; tween('s', TAU, 2.6, () => { st.charge = null; st.latent = false; st.ink = null; st.dirty = true; done?.(); }); },
    setHeat(c) { st.heat = c; st.dirty = true; },
    // --- step 6
    pullTo(s6) { st.s6 = Math.max(S6_PRE, Math.min(S6_END, s6)); st.dirty = true; },
    leftOnBlanket: () => clamp01(rowCutPaper(st.s6)),
    sheetEdge: (out = new THREE.Vector3()) => out.set(0.9, SHEET_Y + 0.01, sheet.group.position.z + SHEET_L / 2 - 0.12),
    sheetCenter: (out = new THREE.Vector3()) => out.set(0, SHEET_Y + 0.01, sheet.group.position.z),
    // --- step 10
    finale() {
      stage(10);
      if (!prints.length) addPrint(new THREE.Vector3(0, -2.9, 0.9));
    },
    printAnother() { addPrint(new THREE.Vector3(0, -2.9, 0.9)); },
    get printCount() { return printNo; },
    printPoint: (out = new THREE.Vector3()) => (prints[0] ? out.copy(prints[0].p1).add(new THREE.Vector3(SHEET_W * 0.3, SHEET_L * 0.5, 0.05)) : null),
    /** The newest print as an image, for saving. */
    printImage(scale = 2) {
      const c = document.createElement('canvas');
      c.width = Math.round(sheet.W * scale); c.height = Math.round(sheet.H * scale);
      drawPrint(c.getContext('2d'), c.width, c.height, prints[0] ? prints[0].n : 0);
      return c;
    },
    reset() { clearPrints(); printNo = 0; },
    layoutFan(narrow) {
      fan = narrow ? 0.3 : 1;
      prints.forEach((p, k) => { p.p0.copy(p.s.group.position); p.q0.copy(p.s.group.quaternion); p.t = 0; slotPose(k, p.p1, p.q1); });
      if (ctx.RM) stepPrints(10);
    },

    update(dt) {
      for (const a of st.anims) {
        a.t = Math.min(1, a.t + dt / a.dur);
        const k = a.t < 0.5 ? 2 * a.t * a.t : 1 - Math.pow(-2 * a.t + 2, 2) / 2;
        st[a.key] = a.from + (a.to - a.from) * k;
        st.dirty = true;
      }
      const finished = st.anims.filter((a) => a.t >= 1);
      st.anims = st.anims.filter((a) => a.t < 1);
      finished.forEach((a) => a.done?.());
      stepParticles(dt);
      stepVapour(dt);
      stepPrints(dt);
      pose();
      if (st.dirty) paint();
    },
  };
  return api;
}
