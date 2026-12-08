/* =========================================================================
   Drums and sheets that carry a 2D canvas on their surface.

   Drum: axis along X. Its own angle theta is measured round the axis from the
   front (+Z) towards the top (+Y): a point at theta sits at
   (y, z) = (r sin theta, r cos theta). With spin.rotation.x = rot, that point is
   at world angle theta - rot.
   Canvas mapping: x across the canvas runs along the axis (left to right);
   canvas row y = (PI - theta) / 2PI * H, so the middle row is the front and
   rows above it sit higher on the drum. An upright picture drawn round the
   middle row reads upright from the front.
   ========================================================================= */
import { THREE } from '../kit.js';

const TAU = Math.PI * 2;

export function makeDrum(kit, { r, len, ppu = 190, base = '#e2e7de', cap = null, seg = 128 }) {
  const { part, M, outlineMat, lineMat } = kit;
  const W = Math.round(len * ppu), H = Math.round(TAU * r * ppu);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, kit.renderer.capabilities.getMaxAnisotropy());

  const geo = new THREE.CylinderGeometry(r, r, len, seg, 1, true, Math.PI, TAU).rotateZ(Math.PI / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, 1 - v, u); }
  uv.needsUpdate = true;

  const spin = new THREE.Group();
  const mat = kit.toon('#ffffff', { map: tex });
  const mesh = new THREE.Mesh(geo, mat);
  spin.add(mesh);
  spin.add(new THREE.Mesh(geo, outlineMat));
  // end caps, rim lines and an axle stub
  const capGeo = new THREE.CircleGeometry(r, 72);
  for (const s of [-1, 1]) {
    const c = part(capGeo.clone().rotateY((s * Math.PI) / 2), cap || M.alloy, { outline: false });
    c.position.x = (s * len) / 2;
    spin.add(c);
    const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 96 }, (_, k) => new THREE.Vector3((s * len) / 2, Math.sin((k / 96) * TAU) * r, Math.cos((k / 96) * TAU) * r))), lineMat);
    spin.add(rim);
    const hub = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
      Array.from({ length: 48 }, (_, k) => new THREE.Vector3((s * len) / 2 + s * 0.001, Math.sin((k / 48) * TAU) * r * 0.62, Math.cos((k / 48) * TAU) * r * 0.62))), lineMat);
    spin.add(hub);
  }
  spin.add(part(kit.xCyl(Math.min(0.09, r * 0.16), len + 0.36, 20), M.dark));
  // a red timing mark on the right end, so the turning shows
  const mark = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(len / 2 + 0.003, 0, r * 0.66), new THREE.Vector3(len / 2 + 0.003, 0, r * 0.96)]), new THREE.LineBasicMaterial({ color: 0xe5482f }));
  spin.add(mark);

  const group = new THREE.Group();
  group.add(spin);

  const d = {
    group, spin, mesh, canvas, ctx, tex, W, H, r, len, ppu, base,
    rowOf: (theta) => { const y = ((Math.PI - theta) / TAU) * H; return ((y % H) + H) % H; },
    colOf: (x) => ((x + len / 2) / len) * W,
    /** Canvas rect of a frame centred on own angle thetaC, `arc` radians tall, `w` wide, centred on axis position xc. */
    frame(thetaC, arc, w, xc = 0) {
      const x = d.colOf(xc - w / 2), y = d.rowOf(thetaC + arc / 2);
      return { x, y, w: w * ppu, h: arc * r * ppu, thetaC, arc, xc, ww: w };
    },
    /** World position (in the drum group's frame) of frame point (fx, fy), with the drum at rotation rot. */
    framePoint(fr, fx, fy, out = new THREE.Vector3(), rot = spin.rotation.x, lift = 0) {
      const th = fr.thetaC + fr.arc / 2 - fy * fr.arc - rot;
      return out.set(fr.xc - fr.ww / 2 + fx * fr.ww, (r + lift) * Math.sin(th), (r + lift) * Math.cos(th));
    },
    /** Canvas pixel for a ray hit uv. */
    uvToCanvas: (u) => [u.x * W, (1 - u.y) * H],
    clear(col = base) { ctx.fillStyle = col; ctx.fillRect(0, 0, W, H); },
    refresh() { tex.needsUpdate = true; },
  };
  return d;
}

/**
 * A sheet of paper lying flat in the XZ plane, printed face up. Canvas top = far edge (-Z),
 * so an upright picture reads upright when seen from the front and above.
 */
export function makeSheet(kit, { w, l, ppu = 200, t = 0.008, paper = '#fbfbf7' }) {
  const W = Math.round(w * ppu), H = Math.round(l * ppu);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, kit.renderer.capabilities.getMaxAnisotropy());
  const plain = kit.toon(paper);
  const top = kit.toon('#ffffff', { map: tex });
  const geo = new THREE.BoxGeometry(w, t, l);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, [plain, plain, top, plain, plain, plain]));
  const edges = new THREE.EdgesGeometry(geo, 30);
  g.add(new THREE.LineSegments(edges, kit.lineMat));
  const s = {
    group: g, canvas, ctx, tex, W, H, w, l, ppu, paper,
    clear(col = paper) { ctx.fillStyle = col; ctx.fillRect(0, 0, W, H); },
    refresh() { tex.needsUpdate = true; },
    dispose() { geo.dispose(); edges.dispose(); tex.dispose(); top.dispose(); plain.dispose(); },
  };
  return s;
}
