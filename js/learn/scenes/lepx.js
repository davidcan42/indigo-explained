/* =========================================================================
   Step 9: LEPx (HP Indigo V12). Reuses js/mechanisms/lepx.js unchanged and
   drives how many colours are printed: engines beyond that count stay idle
   (no LED light, no ink on the drum, nothing laid on the belt).
   Up to 6 colours: one belt lap, 120 m/min. 7 to 12: two laps, 60 m/min,
   using each engine's second BID (index.html sources 2, 17).
   ========================================================================= */
import { THREE } from '../../kit.js';
import lepx from '../../mechanisms/lepx.js';

export default function lepxScene(ctx) {
  const { kit } = ctx;
  const group = new THREE.Group();
  const state = { theta: lepx.start, phi: [0], focus: 0, layers: {}, mech: {}, rate: 0, playing: true };
  const api = { state, phaseOf: () => 0, phiOf: () => 0, bounds: () => [0], cycle: lepx.cycle };
  const model = lepx.build(kit, api);
  group.add(model.root);
  model.setLayer('housing', true);
  model.setLayer('web', true);

  // find the belt and web shaders, and the six engines, without touching lepx.js
  let belt = null, web = null;
  model.root.traverse((o) => {
    const u = o.material?.uniforms;
    if (!u) return;
    if (u.uSE) belt = o;
    else if (u.uTravel && u.uInks) web = o;
  });
  const SE = belt ? [...belt.material.uniforms.uSE.value] : [];
  if (web) {
    const m = web.material;
    m.uniforms.uN = { value: 6 };
    m.fragmentShader = 'uniform float uN;\n' + m.fragmentShader.replace('? 6.0 : 0.0', '? uN : 0.0');
    m.needsUpdate = true;
  }
  const engines = model.root.children
    .filter((c) => c.isGroup && Math.abs(c.position.y + 1.316) < 0.02)
    .sort((a, b) => b.position.x - a.position.x);
  const glow = engines.map((g) => g.children.filter((c) => c.isMesh && c.material?.isMeshBasicMaterial));

  const st = { colours: 4, tried: new Set([4]) };
  function apply() {
    const n = st.colours, active = Math.min(6, n);
    if (belt) belt.material.uniforms.uSE.value = SE.map((s, i) => (i < active ? s : 1e5));
    if (web) web.material.uniforms.uN.value = active;
    glow.forEach((list, i) => list.forEach((m) => { m.visible = i < active; }));
  }
  apply();

  const speed = () => (st.colours <= 6 ? 120 : 60);
  return {
    group, st, speed,
    setColours(n) { st.colours = Math.max(1, Math.min(12, n)); st.tried.add(st.colours); apply(); },
    update(dt) {
      if (!ctx.RM) state.theta += lepx.driver.degPerSec(speed()) * 0.3 * dt;
      model.pose(state.theta, 0, state);
    },
    enginePoint: (i, out = new THREE.Vector3()) => (engines[i] ? out.copy(engines[i].position).add(new THREE.Vector3(0, -0.95, 0.85)) : null),
    beltPoint: (out = new THREE.Vector3()) => out.set(-1.2, -0.85, 0.8),
    webPoint: (out = new THREE.Vector3()) => out.set(-6.6, 1.0, 0.75),
  };
}
