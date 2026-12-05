/* =========================================================================
   Live part views for the component catalogue on index.html.
   One hidden WebGL renderer holds the Fig. 01 press model. Every visible card
   gets its own camera on one part (press.spots) and its own driver angle; the
   frame is rendered off screen and copied into the card's 2D canvas.
   Drag a view sideways to turn it. Cards off screen cost nothing.
   ========================================================================= */
import { makeKit, THREE, D2R } from './kit.js';
import press from './mechanisms/press.js';

const canvases = [...document.querySelectorAll('canvas[data-spot]')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ink-supply and perfector diagrams are SVG with SMIL motion: hold them still for reduced motion
if (reduceMotion) document.querySelectorAll('svg.pv-anim').forEach((s) => s.pauseAnimations?.());

if (canvases.length) {
  try { start(); } catch (e) { console.warn('Part views unavailable:', e); document.documentElement.classList.add('no-webgl'); }
}

function start() {
  const glCanvas = document.createElement('canvas');
  const kit = makeKit(glCanvas);
  const { renderer, scene, camera } = kit;
  kit.controls.enabled = false;
  kit.controls.dispose?.();

  // the press model only needs theta to pose; readouts (unused here) read state
  const state = { theta: press.start, phi: [0], focus: 0, layers: {}, mech: {}, rate: 0, playing: true };
  const api = { state, phaseOf: () => 0, phiOf: () => 0, bounds: () => [0], cycle: press.cycle };
  const model = press.build(kit, api);
  if (model.root && !model.root.parent) scene.add(model.root);
  scene.fog = new THREE.Fog(0xf8f9fb, 1, 100);   // far parts fade into the paper

  const views = canvases.map((cv) => {
    const s = press.spots[cv.dataset.spot];
    if (!s) return null;
    const v = {
      cv, s, ctx: cv.getContext('2d'),
      theta: press.start + (s.t0 || 0),
      target: new THREE.Vector3(...s.target),
      dir: new THREE.Vector3(...s.dir).normalize(),
      yaw: 0, drag: null, visible: false, dirty: true, w: 0, h: 0,
    };
    // drag sideways to turn the part; vertical swipes still scroll the page
    cv.addEventListener('pointerdown', (e) => { v.drag = { x: e.clientX, yaw: v.yaw }; cv.setPointerCapture(e.pointerId); cv.classList.add('grab'); });
    cv.addEventListener('pointermove', (e) => {
      if (!v.drag) return;
      v.yaw = Math.max(-70, Math.min(70, v.drag.yaw + (e.clientX - v.drag.x) * 0.35));
      v.dirty = true;
    });
    const end = () => { v.drag = null; cv.classList.remove('grab'); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('dblclick', () => { v.yaw = 0; v.dirty = true; });
    return v;
  }).filter(Boolean);

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) { const v = views.find((x) => x.cv === en.target); if (v) { v.visible = en.isIntersecting; v.dirty = true; } }
  }, { rootMargin: '120px 0px' });
  views.forEach((v) => io.observe(v.cv));

  const pr = Math.min(devicePixelRatio || 1, 2);
  const dir = new THREE.Vector3();
  const tanHalf = Math.tan((camera.fov / 2) * D2R);
  let glW = 0, glH = 0;

  function draw(v, t) {
    const w = v.cv.clientWidth, h = v.cv.clientHeight;
    if (!w || !h) return;
    if (v.w !== w || v.h !== h) { v.w = w; v.h = h; v.cv.width = Math.round(w * pr); v.cv.height = Math.round(h * pr); }
    if (glW !== w || glH !== h) { glW = w; glH = h; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); }

    camera.aspect = w / h;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const dist = v.s.radius / Math.min(tanHalf, tanHalf * camera.aspect);
    const sway = reduceMotion || v.drag ? 0 : Math.sin(t * 0.25 + v.s.target[0]) * 5;   // slow, small look-around
    dir.copy(v.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, (v.yaw + sway) * D2R);
    camera.position.copy(v.target).addScaledVector(dir, dist);
    camera.lookAt(v.target);
    scene.fog.near = dist * 0.95;
    scene.fog.far = dist * 2.4;
    kit.outlineMat.uniforms.uPx.value = (2 * tanHalf / h) * 1.4;

    model.setLayer?.('housings', v.s.housings !== false);
    model.pose(v.theta, 0, state);
    renderer.render(scene, camera);
    v.ctx.clearRect(0, 0, v.cv.width, v.cv.height);
    v.ctx.drawImage(glCanvas, 0, 0, v.cv.width, v.cv.height);
    v.dirty = false;
  }

  const clock = new THREE.Clock();
  let t = 0;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;
    for (const v of views) {
      if (!v.visible) continue;
      if (!reduceMotion) { v.theta += v.s.speed * dt; v.dirty = true; }
      if (v.dirty) draw(v, t);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__parts = { views, renderer };
}
