/* =========================================================================
   Step 7: under the microscope. A slice of paper (1 unit = 10 um) and ink
   particles landing on it. ElectroInk: 1-2 um particles that fuse into a film
   under 1 um thick, so the paper's texture shows through. Dry toner: 5-9 um
   particles that pile up and fuse into a crust on top (index.html sources 2, 5).
   Paper roughness and the toner crust thickness are illustrative, not measured.
   ========================================================================= */
import { THREE, smooth, clamp01 } from '../../kit.js';

const W = 8, D = 2.6, BASE = -1.1;
const MAG = '#d42a7f';
const h = (x) => 0.16 * Math.sin(1.7 * x + 0.4) + 0.09 * Math.sin(4.3 * x + 1) + 0.05 * Math.sin(9.1 * x + 2);

function profileShape(top, bottom, n = 220) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2, bottom(-W / 2));
  for (let i = 0; i <= n; i++) { const x = -W / 2 + (W * i) / n; s.lineTo(x, top(x)); }
  for (let i = n; i >= 0; i--) { const x = -W / 2 + (W * i) / n; s.lineTo(x, bottom(x)); }
  return s;
}
const extrude = (shape) => new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -D / 2);

export default function micro(ctx) {
  const { kit } = ctx;
  const { toon, lineMat } = kit;
  const group = new THREE.Group();

  // paper slice: fibres run front to back
  const paperGeo = extrude(profileShape(h, () => BASE));
  const paper = new THREE.Group();
  paper.add(new THREE.Mesh(paperGeo, toon('#f2eee4')));
  paper.add(new THREE.LineSegments(new THREE.EdgesGeometry(paperGeo, 40), lineMat));
  paper.add(new THREE.Mesh(paperGeo, kit.outlineMat));
  group.add(paper);
  // fibre hints on the cut face
  const fib = new THREE.Group();
  for (let k = 0; k < 26; k++) {
    const x = -W / 2 + 1.6 + ((k * 0.613) % 1) * (W - 0.5), y = BASE + 0.15 + ((k * 0.377) % 1) * 0.75;
    if (y > h(x) - 0.12 || x > W / 2 - 0.3) continue;
    const r = 0.06 + ((k * 0.21) % 1) * 0.07;
    fib.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 20 }, (_, j) => new THREE.Vector3(x + Math.cos(j / 20 * 6.283) * r * 1.6, y + Math.sin(j / 20 * 6.283) * r, D / 2 + 0.002))),
      new THREE.LineBasicMaterial({ color: 0xb9b2a2 })));
  }
  group.add(fib);

  // fused results: a thin film that follows the paper, or a crust that buries it
  const filmMat = toon(MAG, { transparent: true, opacity: 0 });
  const film = new THREE.Mesh(extrude(profileShape((x) => h(x) + 0.075, (x) => h(x) + 0.004)), filmMat);
  group.add(film);
  const crustTop = 0.52;
  const crustMat = toon('#c8418a', { transparent: true, opacity: 0 });
  const crustGeo = extrude(profileShape((x) => crustTop + 0.04 * Math.sin(x * 0.7), (x) => h(x) + 0.004));
  const crust = new THREE.Group();
  crust.add(new THREE.Mesh(crustGeo, crustMat));
  const crustEdges = new THREE.LineSegments(new THREE.EdgesGeometry(crustGeo, 40), new THREE.LineBasicMaterial({ color: kit.INK, transparent: true, opacity: 0 }));
  crust.add(crustEdges);
  // gloss streaks on the crust
  const glossMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
  for (const [x0, z] of [[-2.6, 0.5], [0.4, -0.3], [2.2, 0.7]]) {
    crust.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, crustTop + 0.045 + 0.04 * Math.sin(x0 * 0.7), z), new THREE.Vector3(x0 + 0.9, crustTop + 0.045 + 0.04 * Math.sin((x0 + 0.9) * 0.7), z - 0.2)]), glossMat));
  }
  group.add(crust);

  // ElectroInk fuses on the hot blanket first, then the whole film goes to the paper
  const BY = 1.3;
  const blanket = new THREE.Group();
  const bGeo = new THREE.BoxGeometry(W, 0.4, D).translate(0, BY + 0.2, 0);
  blanket.add(new THREE.Mesh(bGeo, toon('#e3c2b4')));
  blanket.add(new THREE.LineSegments(new THREE.EdgesGeometry(bGeo), lineMat));
  blanket.add(new THREE.Mesh(bGeo, kit.outlineMat));
  group.add(blanket);
  const flatMat = toon(MAG, { transparent: true, opacity: 0 });
  const flat = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, 0.075, D - 0.02), flatMat);
  group.add(flat);

  // particles
  const sphere = new THREE.IcosahedronGeometry(1, 2);
  const pMat = toon(MAG);
  const N_E = 900, N_T = 70;
  const eMesh = new THREE.InstancedMesh(sphere, pMat, N_E);
  const tMesh = new THREE.InstancedMesh(sphere, toon('#cf3d86'), N_T);
  group.add(eMesh, tMesh);
  const rnd = (i) => { const x = Math.sin(i * 91.7 + 3.1) * 43758.5; return x - Math.floor(x); };
  const eP = Array.from({ length: N_E }, (_, i) => {
    const x = -W / 2 + 0.15 + rnd(i) * (W - 0.3), z = -D / 2 + 0.1 + rnd(i + 999) * (D - 0.2);
    const r = 0.05 + rnd(i + 77) * 0.05;          // 1-2 um across
    return { x, z, r, y: BY - r - rnd(i + 31) * 0.1, delay: rnd(i + 5) * 0.7 };
  });
  const tP = Array.from({ length: N_T }, (_, i) => {
    const x = -W / 2 + 0.4 + rnd(i + 3) * (W - 0.8), z = -D / 2 + 0.35 + rnd(i + 1999) * (D - 0.7);
    const r = 0.25 + rnd(i + 177) * 0.2;           // 5-9 um across
    const stack = i % 4 === 0 ? 0.36 : 0;
    return { x, z, r, y: h(x) + r * 0.85 + stack, delay: rnd(i + 55) * 0.9 };
  });

  // scale bar: 10 um
  const bar = new THREE.Group();
  const by = BASE + 0.2, bx = -W / 2 + 0.35;
  bar.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(bx, by, D / 2), new THREE.Vector3(bx + 1, by, D / 2)]), lineMat));
  for (const x of [bx, bx + 1]) bar.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, by - 0.07, D / 2), new THREE.Vector3(x, by + 0.07, D / 2)]), lineMat));
  group.add(bar);

  const st = { mode: 'e', t: 0, playing: true };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const FALL = 1.1, FUSE_AT = 2.1, FUSE = 1.0, TR_AT = 3.4, TR = 1.0;

  function place(mesh, list, show, t, arrive) {
    list.forEach((p, i) => {
      const k = clamp01((t - p.delay) / FALL);
      const fall = 1 - k * k;
      const fuse = smooth(FUSE_AT, FUSE_AT + FUSE, t);
      const s = show ? p.r * (1 - fuse * 0.999) * (arrive ? k : 1) : 0;
      v.set(p.x, p.y + fall * (arrive ? -0.5 : 3.2), p.z);
      sc.setScalar(Math.max(s, 1e-5));
      mesh.setMatrixAt(i, m4.compose(v, q, sc));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  function apply() {
    const t = ctx.RM ? 99 : st.t;
    const fuse = smooth(FUSE_AT, FUSE_AT + FUSE, t);
    const e = st.mode === 'e';
    place(eMesh, eP, e, t, true);
    place(tMesh, tP, !e, t, false);
    blanket.visible = e;
    // the fused film leaves the blanket and lands on the paper, taking its shape
    const tr = smooth(TR_AT, TR_AT + TR, t);
    flat.position.set(0, BY - 0.04 - tr * (BY - 0.06), 0);
    flatMat.opacity = e ? fuse * (1 - smooth(0.75, 1, tr)) : 0;
    flat.visible = flatMat.opacity > 0;
    filmMat.opacity = e ? smooth(0.75, 1, tr) : 0;
    filmMat.transparent = filmMat.opacity < 1;
    film.visible = filmMat.opacity > 0;
    crustMat.opacity = st.mode === 't' ? fuse : 0;
    crustMat.transparent = fuse < 1;
    crustEdges.material.opacity = st.mode === 't' ? fuse * 0.85 : 0;
    glossMat.opacity = st.mode === 't' ? fuse : 0;
    crust.visible = st.mode === 't' && fuse > 0;
  }

  return {
    group, st,
    get fused() { return ctx.RM || st.t > (st.mode === 'e' ? TR_AT + TR : FUSE_AT + FUSE * 0.6); },
    get onBlanket() { return st.mode === 'e' && !ctx.RM && st.t > FUSE_AT + FUSE * 0.5 && st.t < TR_AT + TR; },
    get landed() { return ctx.RM || st.t > FALL + 0.6; },
    setMode(m) { st.mode = m; st.t = 0; apply(); },
    replay() { st.t = 0; apply(); },
    update(dt) { if (!ctx.RM) st.t += dt; apply(); },
    barPoint: (out = new THREE.Vector3()) => out.set(bx + 0.5, by, D / 2),
    particlePoint: (out = new THREE.Vector3()) => (st.mode === 'e' ? out.set(-1.1, BY - 0.2, D / 2) : out.set(-1.6, h(-1.6) + 0.75, D / 2 - 0.3)),
    blanketPoint: (out = new THREE.Vector3()) => out.set(-W / 2 + 0.6, BY + 0.3, D / 2),
    filmPoint: (out = new THREE.Vector3()) => out.set(1.7, flat.position.y, D / 2),
    layerPoint: (out = new THREE.Vector3()) => (st.mode === 'e' ? out.set(1.7, h(1.7) + 0.08, D / 2) : out.set(1.7, crustTop + 0.02, D / 2)),
    paperPoint: (out = new THREE.Vector3()) => out.set(2.4, BASE + 0.35, D / 2),
  };
}
