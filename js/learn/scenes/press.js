/* =========================================================================
   Step 1: the Fig. 01 press model running, and a stack of sheets that are all
   different. Reuses js/mechanisms/press.js unchanged.
   ========================================================================= */
import { THREE } from '../../kit.js';
import press from '../../mechanisms/press.js';
import { drawCard } from '../cards.js';

export const VIEW = { target: [2.05, -0.75, 0], dir: [0.55, 0.32, 1], half: [4.9, 3.4] };

export default function pressScene(ctx) {
  const { kit } = ctx;
  const group = new THREE.Group();
  const state = { theta: press.start, phi: [0], focus: 0, layers: {}, mech: {}, rate: 0, playing: true };
  const api = { state, phaseOf: () => 0, phiOf: () => 0, bounds: () => [0], cycle: press.cycle };
  const model = press.build(kit, api);
  group.add(model.root);
  model.setLayer?.('housings', true);
  model.pose(state.theta, 0, state);

  /* ---------- flying sheets ---------- */
  const CW = 0.92, CH = 1.3;
  const geo = new THREE.PlaneGeometry(CW, CH);
  const edges = new THREE.EdgesGeometry(geo);
  const cards = [];
  let printed = 0;
  const dir = new THREE.Vector3(...VIEW.dir).normalize();
  const right = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const center = new THREE.Vector3(...VIEW.target).addScaledVector(dir, 3.0).addScaledVector(up, -0.25);
  const OUT = new THREE.Vector3(0.2, -3.2, 0.4);    // the stacker

  function makeCard(n) {
    const cv = document.createElement('canvas');
    cv.width = 368; cv.height = 520;
    drawCard(cv.getContext('2d'), cv.width, cv.height, n);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: false }));
    g.add(mesh);
    g.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: kit.INK, fog: false })));
    group.add(g);
    return { g, tex, mesh, t: 0, delay: 0, from: OUT.clone(), to: new THREE.Vector3(), spin: 0, n, leaving: false };
  }

  function print(count = 5) {
    // the previous run drops away
    cards.forEach((c) => { c.leaving = true; c.t = 0; c.from.copy(c.g.position); });
    for (let k = 0; k < count; k++) {
      const c = makeCard(printed++);
      const off = k - (count - 1) / 2;
      c.to.copy(center).addScaledVector(right, off * 1.05).addScaledVector(up, -Math.abs(off) * 0.12);
      c.spin = off * -0.07;
      c.delay = ctx.RM ? 0 : k * 0.16;
      c.g.position.copy(OUT);
      c.g.scale.setScalar(ctx.RM ? 1 : 0.2);
      cards.push(c);
    }
    if (ctx.RM) update(10);
  }

  const look = new THREE.Vector3();
  function update(dt) {
    if (!ctx.RM) {
      state.theta += 55 * dt;
      model.pose(state.theta, 0, state);
    }
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i];
      if (c.leaving) {
        c.t += dt / 0.6;
        c.g.position.copy(c.from).addScaledVector(up, -c.t * c.t * 6);
        if (c.t >= 1 || ctx.RM) {
          group.remove(c.g); c.tex.dispose(); c.mesh.material.dispose(); c.g.children[1].material.dispose(); cards.splice(i, 1);
        }
        continue;
      }
      if (c.delay > 0) { c.delay -= dt; continue; }
      c.t = Math.min(1, c.t + dt / 0.9);
      const k = 1 - Math.pow(1 - c.t, 3);
      // an arc up out of the press, then into the fan
      c.g.position.lerpVectors(c.from, c.to, k).addScaledVector(up, Math.sin(k * Math.PI) * 1.4);
      c.g.scale.setScalar(0.2 + 0.8 * k);
      look.copy(ctx.camera.position);
      c.g.lookAt(look);
      c.g.rotateZ(c.spin * k + (1 - k) * 2.5);
    }
  }

  return {
    group, print, update,
    get count() { return cards.filter((c) => !c.leaving).length; },
    cardPoint: (i, out = new THREE.Vector3()) => { const c = cards.filter((q) => !q.leaving)[i]; return c ? out.copy(c.g.position).addScaledVector(up, 0.75) : null; },
    stackerPoint: (out = new THREE.Vector3()) => out.copy(OUT).add(new THREE.Vector3(0, 0.25, 0)),
  };
}
