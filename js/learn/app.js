/* =========================================================================
   Indigo, hands-on: the step engine.
   One WebGL renderer (Inkworks kit), one scene. Each step names the 3D scene it
   uses, a camera shot, one line of text, a hint, optional card controls and
   pointer handlers. The camera fits each shot into the space between the top
   bar and the card, on any screen.
   ========================================================================= */
import { makeKit, THREE, D2R } from '../kit.js';
import { STEPS } from './steps.js';

const rmQuery = matchMedia('(prefers-reduced-motion: reduce)');
let RM = rmQuery.matches;
rmQuery.addEventListener?.('change', (e) => { RM = e.matches; });
const $ = (id) => document.getElementById(id);

// three.js r169 needs WebGL2
function webglOK() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

if (!webglOK()) { $('fallback').hidden = false; } else {
  try { main(); } catch (e) { console.warn('3D unavailable:', e); $('fallback').hidden = false; }
}

function main() {
  const canvas = $('gl');
  const kit = makeKit(canvas);
  const { renderer, scene, camera } = kit;
  kit.controls.enabled = false;
  kit.controls.dispose?.();
  camera.fov = 30;
  scene.fog = new THREE.Fog(0xf8f9fb, 10, 60);

  /* ---------------- camera rig ---------------- */
  const tanHalf = Math.tan((camera.fov / 2) * D2R);
  const cam = { target: new THREE.Vector3(), dir: new THREE.Vector3(0, 0.3, 1).normalize(), half: [2, 2], fog: [1.4, 3.6] };
  let from = null, to = null, tw = 1;
  const safe = { top: 0, bottom: 0, W: 1, H: 1 };
  function measure() {
    safe.W = innerWidth; safe.H = innerHeight;
    safe.top = document.querySelector('.lbar').getBoundingClientRect().bottom + 6;
    safe.bottom = Math.max(safe.top + 120, $('card').getBoundingClientRect().top - 6);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(safe.W, safe.H, false);
  }
  function shot(s, instant = false) {
    if (!s) return;
    const next = {
      target: new THREE.Vector3(...s.target),
      dir: new THREE.Vector3(...s.dir).normalize(),
      half: s.half.slice(), fog: (s.fog || [1.4, 3.6]).slice(),
    };
    if (instant || RM) { Object.assign(cam, next); from = to = null; tw = 1; return; }
    from = { target: cam.target.clone(), dir: cam.dir.clone(), half: cam.half.slice(), fog: cam.fog.slice() };
    to = next; tw = 0;
  }
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const dirTmp = new THREE.Vector3();
  let sway = 0;
  function placeCamera(dt, t) {
    if (to) {
      tw = Math.min(1, tw + dt / 1.15);
      const k = ease(tw);
      cam.target.lerpVectors(from.target, to.target, k);
      cam.dir.lerpVectors(from.dir, to.dir, k).normalize();
      cam.half = [0, 1].map((i) => from.half[i] + (to.half[i] - from.half[i]) * k);
      cam.fog = [0, 1].map((i) => from.fog[i] + (to.fog[i] - from.fog[i]) * k);
      if (tw >= 1) { from = to = null; }
    }
    const still = RM || cur?.still || drag;
    sway += ((still ? 0 : Math.sin(t * 0.21) * 2.4) - sway) * Math.min(1, dt * 2);
    const { W, H, top, bottom } = safe;
    const aspect = W / H;
    const hR = bottom - top, cy = (top + bottom) / 2;
    camera.aspect = aspect;
    camera.setViewOffset(W, H, 0, H / 2 - cy, W, H);
    const dist = Math.max(cam.half[0] / (tanHalf * aspect * 0.94), cam.half[1] / (tanHalf * (hR / H) * 0.94));
    dirTmp.copy(cam.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, sway * D2R);
    camera.position.copy(cam.target).addScaledVector(dirTmp, dist);
    camera.lookAt(cam.target);
    camera.near = Math.max(0.05, dist * 0.05); camera.far = dist * 8;
    camera.updateProjectionMatrix();
    scene.fog.near = dist * cam.fog[0]; scene.fog.far = dist * cam.fog[1];
    kit.outlineMat.uniforms.uPx.value = (2 * tanHalf / H) * 1.3;
  }

  /* ---------------- labels pinned to 3D points, and the "touch here" cue ---------------- */
  const tagLayer = $('tags');
  const pins = new Set();
  const proj = new THREE.Vector3();
  function pin(el, at, side) {
    tagLayer.appendChild(el);
    const p = { el, at: typeof at === 'function' ? at : () => at, side, on: true, w: 0, h: 0 };
    pins.add(p);
    return p;
  }
  function tag(text, at, { cls = '', side = 'right' } = {}) {
    const el = document.createElement('div');
    el.className = `tag ${cls} ${side === 'left' ? 'left' : ''}`;
    el.innerHTML = '<i></i><b></b>';
    el.querySelector('b').textContent = text;
    const p = pin(el, at, side);
    return {
      el,
      set(t) { const b = el.querySelector('b'); if (b.textContent !== t) { b.textContent = t; p.w = 0; } return this; },
      show(on = true) { p.on = on; el.classList.toggle('off', !on); return this; },
      cls(c, on) { el.classList.toggle(c, on); return this; },
      at(fn) { p.at = typeof fn === 'function' ? fn : () => fn; return this; },
    };
  }
  function cue(at, label = '', side = 'right') {
    const el = document.createElement('div');
    el.className = `cue ${side === 'left' ? 'left' : ''}`;
    if (label) { const s = document.createElement('span'); s.textContent = label; el.appendChild(s); }
    const p = pin(el, at, 'cue');
    return { el, show(on = true) { p.on = on; el.classList.toggle('off', !on); return this; }, at(fn) { p.at = typeof fn === 'function' ? fn : () => fn; return this; } };
  }
  function clearPins() { for (const p of pins) p.el.remove(); pins.clear(); }
  function placePins() {
    for (const p of pins) {
      const v = p.at(proj);
      if (!v) { p.el.style.visibility = 'hidden'; continue; }
      proj.copy(v).project(camera);
      if (proj.z > 1) { p.el.style.visibility = 'hidden'; continue; }
      const x = (proj.x * 0.5 + 0.5) * safe.W, y = (-proj.y * 0.5 + 0.5) * safe.H;
      p.el.style.visibility = '';
      if (p.side === 'cue') { p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; continue; }
      if (!p.w) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; }
      const left = p.side === 'left' ? x - p.w + 3.5 : x - 3.5;
      // keep labels on screen
      const cx = Math.max(6, Math.min(safe.W - p.w - 6, left));
      p.el.style.transform = `translate(${cx.toFixed(1)}px, ${(y - p.h / 2).toFixed(1)}px)`;
    }
  }

  /* ---------------- scenes, built on first use ---------------- */
  const scenes = {};
  const pending = {};
  function getScene(name) {
    // cache the promise, so quick clicks never build a scene twice
    pending[name] ||= import(`./scenes/${name}.js`).then((mod) => {
      const s = mod.default(ctx);
      s.group.visible = false;
      scene.add(s.group);
      scenes[name] = s;
      return s;
    });
    return pending[name];
  }

  /* ---------------- card ---------------- */
  const card = $('card'), kick = $('kick'), line = $('line'), ctrl = $('ctrl');
  const hint = $('hint'), hintIc = $('hintIc'), hintText = $('hintText');
  const next = $('next'), back = $('back'), prog = $('prog'), count = $('count');
  const visited = new Set([0]), finished = new Set();
  STEPS.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Step ${i + 1}: ${s.title}`);
    b.addEventListener('click', () => { if (visited.has(i)) go(i); });
    prog.appendChild(b);
  });
  function paintProgress() {
    [...prog.children].forEach((b, i) => {
      b.className = [visited.has(i) ? 'seen' : '', finished.has(i) ? 'done' : '', i === idx ? 'cur' : ''].join(' ');
      b.disabled = !visited.has(i);
      if (i === idx) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    count.textContent = `${idx + 1} / ${STEPS.length}`;
    back.disabled = idx === 0;
  }
  function setHint(text, icon = '↕', ok = false) {
    hintText.textContent = text;
    hintIc.textContent = icon;
    hint.classList.toggle('ok', ok);
  }

  /* ---------------- step context ---------------- */
  let idx = -1, cur = null, curScene = null, sceneName = '', token = 0, doneNow = false;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ctx = {
    kit, THREE, scenes,
    get RM() { return RM; },
    tag, cue, shot, setHint,
    // done on this visit (re-entering a step resets its scene, so it must be done again)
    get done() { return doneNow; },
    complete(text, icon = '✓') {
      doneNow = true;
      if (!finished.has(idx)) { finished.add(idx); paintProgress(); }
      setHint(text, icon, true);
      next.classList.add('ready');
    },
    /** Raycast from a pointer (client px) against objects. */
    hit(p, objects) {
      ndc.set((p.x / safe.W) * 2 - 1, -(p.y / safe.H) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObjects(Array.isArray(objects) ? objects : [objects], false)[0] || null;
    },
    ray(p) { ndc.set((p.x / safe.W) * 2 - 1, -(p.y / safe.H) * 2 + 1); raycaster.setFromCamera(ndc, camera); return raycaster.ray; },
    /** Screen position (client px) of a world point. */
    screen(v) { proj.copy(v).project(camera); return [(proj.x * 0.5 + 0.5) * safe.W, (-proj.y * 0.5 + 0.5) * safe.H]; },
    camera,
    button(label, onClick, cls = 'chip') {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.innerHTML = label;
      b.addEventListener('click', onClick);
      ctrl.appendChild(b);
      return b;
    },
    el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); const n = d.firstChild; ctrl.appendChild(n); return n; },
    go: (i) => go(i),
    get index() { return idx; },
    cursor(c) { canvas.classList.remove('grab', 'grabbing', 'pen'); if (c) canvas.classList.add(c); },
    relayout() { requestAnimationFrame(measure); },
  };

  async function go(i) {
    i = Math.max(0, Math.min(STEPS.length - 1, i));
    const my = ++token;
    if (cur) { try { cur.exit?.(ctx); } catch (e) { console.warn(e); } }
    clearPins();
    ctrl.textContent = '';
    next.classList.remove('ready');
    ctx.cursor('');
    drag = null;
    idx = i; cur = STEPS[i]; doneNow = false;
    if (curScene) curScene.group.visible = curScene.group.visible && STEPS[i].scene === sceneName;
    const prevScene = curScene;
    curScene = null;
    visited.add(i);
    history.replaceState(null, '', `#${i + 1}`);

    kick.innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b>${cur.title}`;
    line.innerHTML = cur.line;
    setHint(cur.hint, cur.icon || '↕');
    next.innerHTML = `${cur.nextLabel || (i === STEPS.length - 1 ? 'Start over' : 'Next')} <span aria-hidden="true">${i === STEPS.length - 1 ? '↺' : '→'}</span>`;
    card.classList.remove('swap'); void card.offsetWidth; card.classList.add('swap');
    paintProgress();

    const s = await getScene(cur.scene);
    if (my !== token) return;
    if (prevScene && prevScene !== s) prevScene.group.visible = false;
    s.group.visible = true;
    curScene = s; sceneName = cur.scene;
    cur.controls?.(ctx, s);
    measure();
    cur.enter?.(ctx, s);
    if (cur.shot) shot(typeof cur.shot === 'function' ? cur.shot(ctx, s) : cur.shot, first);
    first = false;
  }
  let first = true;

  next.addEventListener('click', () => {
    if (idx === STEPS.length - 1) { STEPS[idx].restart?.(ctx); finished.clear(); visited.clear(); visited.add(0); go(0); } else go(idx + 1);
  });
  back.addEventListener('click', () => go(idx - 1));
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); }
    if (e.key === 'ArrowLeft' && idx > 0) { e.preventDefault(); go(idx - 1); }
  });

  /* ---------------- pointer ---------------- */
  let drag = null;
  const P = (e) => ({ x: e.clientX, y: e.clientY, id: e.pointerId });
  canvas.addEventListener('pointerdown', (e) => {
    // one finger at a time, primary button only
    if (!cur?.down || !curScene || drag || !e.isPrimary || e.button > 0) return;
    const p = P(e);
    if (cur.down(ctx, curScene, p) !== false) {
      drag = p;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      if (canvas.classList.contains('grab')) canvas.classList.add('grabbing');
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur || !curScene) return;
    if (drag && e.pointerId === drag.id) cur.move?.(ctx, curScene, P(e));
    else cur.hover?.(ctx, curScene, P(e));
  });
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    canvas.classList.remove('grabbing');
    cur?.up?.(ctx, curScene, P(e));
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  /* ---------------- loop ---------------- */
  // phones turning sideways: re-frame the step and re-run its responsive layout
  let wasNarrow = innerWidth / innerHeight < 0.8;
  addEventListener('resize', () => {
    measure();
    const n = innerWidth / innerHeight < 0.8;
    if (n !== wasNarrow && cur && curScene) {
      wasNarrow = n;
      cur.layout?.(ctx, curScene);
      if (typeof cur.shot === 'function') shot(cur.shot(ctx, curScene));
    }
  });
  new ResizeObserver(measure).observe(card);
  measure();

  const clock = new THREE.Clock();
  let t = 0;
  function step(dt) {
    t += dt;
    placeCamera(dt, t);
    if (cur && curScene) {
      try { cur.update?.(ctx, curScene, dt, t); } catch (e) { console.error(e); }
    }
    renderer.render(scene, camera);
    placePins();
  }
  function frame() {
    step(Math.min(clock.getDelta(), 0.05));
    requestAnimationFrame(frame);
  }

  const start = Math.max(1, Math.min(STEPS.length, parseInt(location.hash.slice(1), 10) || 1)) - 1;
  for (let k = 0; k <= start; k++) visited.add(k);
  go(start).then(() => requestAnimationFrame(frame));

  // for automated checks
  window.__learn = {
    go, get index() { return idx; }, get done() { return doneNow; },
    auto: () => cur?.auto?.(ctx, curScene),
    /** Advance time by `sec` in fixed steps (headless browsers barely run rAF). */
    tick(sec, dt = 1 / 30) { for (let k = 0; k < Math.round(sec / dt); k++) step(dt); clock.getDelta(); },
    pointer(type, x, y) { canvas.dispatchEvent(new PointerEvent(`pointer${type}`, { clientX: x, clientY: y, pointerId: 7, bubbles: true, isPrimary: true, pointerType: 'mouse', buttons: type === 'up' ? 0 : 1 })); },
    renderer, scenes,
  };
}
