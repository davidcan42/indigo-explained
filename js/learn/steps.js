/* =========================================================================
   The ten steps. Each: one line, one hint, one thing to touch.
   Numbers come from index.html and its sources (see README "Accuracy notes").
   ========================================================================= */
import { THREE } from '../kit.js';
import { art } from './art.js';

const V = () => new THREE.Vector3();
const narrow = () => innerWidth / innerHeight < 0.8;
const doItForMe = (ctx, fn) => ctx.button('Do it for me', fn, 'link');

export const STEPS = [
  /* 1 ------------------------------------------------------------------ */
  {
    title: 'Start', scene: 'press', icon: '●', nextLabel: 'Show me how',
    line: 'Every sheet an Indigo prints can be <em>different</em>.',
    hint: 'Press Print and look closely at the sheets.',
    doneHint: 'Same press, same run, five different sheets. Let’s see how.',
    shot: { target: [2.05, -0.75, 0], dir: [0.55, 0.32, 1], half: [4.9, 3.3] },
    controls(ctx, s) { ctx.button('Print 5 sheets <span aria-hidden="true">▸</span>', () => this.auto(ctx, s), 'chip go'); },
    enter(ctx, s) { this._cue = ctx.cue((v) => s.stackerPoint(v), 'tap the press'); },
    down(ctx, s) { this.auto(ctx, s); return false; },
    auto(ctx, s) {
      s.print(5);
      this._cue?.show(false);
      ctx.complete(this.doneHint);
    },
    update(ctx, s, dt) { s.update(dt); },
  },

  /* 2 ------------------------------------------------------------------ */
  {
    title: 'Charge', scene: 'bench', icon: '↕',
    line: 'First the plate gets an even charge: about <em>−950 V</em>.',
    hint: 'Drag the charge roller up over the plate.',
    doneHint: 'Charged. The whole plate now sits at about −950 V.',
    shot: { target: [0, 1.0, 0.3], dir: [0.3, 0.3, 1], half: [2.2, 1.8] },
    controls(ctx, s) { doItForMe(ctx, () => this.auto(ctx, s)); },
    enter(ctx, s) {
      s.stage(2);
      ctx.cursor('grab');
      this._cue = ctx.cue((v) => s.crPoint(v), 'drag up');
      ctx.tag('Charge roller', (v) => s.crPoint(v).add(new THREE.Vector3(-2.15, 0, 0)), { side: 'left' });
      this._v = ctx.tag('−950 V', (v) => { const c = s.st.charge; if (!c) return null; const a = (c[0] + c[1]) / 2; return v.set(0.95, s.consts.PC.y + Math.sin(a), Math.cos(a)); }, { cls: 'blue big' }).show(false);
    },
    down(ctx) { this._cue?.show(false); return true; },
    move(ctx, s, p) { s.chargeTo(s.angleAt(p, s.consts.CHARGE_LO, s.consts.CHARGE_HI, 0.15)); },
    auto(ctx, s) {
      this._cue?.show(false);
      if (ctx.RM) s.chargeTo(s.consts.CHARGE_HI); else s.tween('cr', s.consts.CHARGE_HI, 1.4);
    },
    update(ctx, s, dt) {
      if (s.st.anims.some((a) => a.key === 'cr')) s.chargeTo(s.st.cr);
      s.update(dt);
      this._v?.show(!!s.st.charge);
      if (!ctx.done && s.chargedFrac() >= 0.99) ctx.complete(this.doneHint);
    },
  },

  /* 3 ------------------------------------------------------------------ */
  {
    title: 'Write', scene: 'bench', icon: '✎', still: true,
    line: 'The laser doesn’t print. It <em>removes</em> charge where it shines.',
    hint: 'Draw on the plate with your finger or mouse.',
    doneHint: 'Your drawing is now a pattern of charge: about −50 V on the lines, −950 V around them.',
    shot: { target: [0, 1.05, 0.35], dir: [0.1, 0.3, 1], half: [1.85, 1.5] },
    controls(ctx, s) {
      ctx.button('Surprise me', () => this.auto(ctx, s), 'chip');
      ctx.button('Clear', () => { art.clear(); s.st.dirty = true; this._queue = null; }, 'link');
    },
    enter(ctx, s) {
      s.stage(3);
      ctx.cursor('pen');
      this._queue = null;
      this._last = null;
      this._cue = ctx.cue((v) => s.framePoint(0.5, 0.5, v), 'draw here').show(art.empty);
      ctx.tag('Laser head', (v) => v.set(-1.25, s.laser.position.y + 0.14, s.laser.position.z + 0.24), { side: 'left' });
      this._bg = ctx.tag('−950 V', (v) => { const [x, y] = this._bgSpot || [0.95, 0.08]; return s.framePoint(x, y, v); }, { cls: 'blue' });
      this._ln = ctx.tag('−50 V', (v) => (this._last ? v.copy(this._last) : (art.empty ? null : s.framePoint(...s.linePoint(), v))), { side: 'left' });
      this._bgSpot = s.emptySpot();
    },
    down(ctx, s, p) {
      const h = s.penAt(p);
      if (!h) return false;
      this._queue = null;
      this._cue?.show(false);
      this._lifted = true;
      this._pen(s, h);
      return true;
    },
    move(ctx, s, p) { this._pen(s, s.penAt(p)); },
    // draw only inside the image area; leaving it lifts the pen
    _pen(s, h) {
      if (!h || !h.inside) { s.beamTo(null); this._lifted = true; return; }
      const fx = Math.min(0.975, Math.max(0.025, h.fx)), fy = Math.min(0.96, Math.max(0.04, h.fy));
      if (this._lifted) art.begin(fx, fy); else art.add(fx, fy);
      this._lifted = false;
      s.beamTo(h.point); this._last = h.point.clone();
      s.st.dirty = true;
    },
    up(ctx, s) {
      s.beamTo(null);
      this._bgSpot = s.emptySpot();
      s.refreshSamples();
      if (!art.empty) ctx.complete(this.doneHint);
    },
    auto(ctx, s) {
      art.clear();
      this._cue?.show(false);
      this._queue = art.doodleMoves();
      if (ctx.RM) { while (this._queue.length) this._play(s); this.up(ctx, s); }
    },
    _play(s) {
      const m = this._queue.shift();
      if (m.down) art.begin(...m.p); else art.add(...m.p);
      this._last = s.framePoint(m.p[0], m.p[1], V());
      s.beamTo(this._last);
    },
    update(ctx, s, dt) {
      if (this._queue) {
        for (let k = 0; k < Math.max(1, Math.round(dt * 95)) && this._queue.length; k++) this._play(s);
        s.st.dirty = true;
        if (!this._queue.length) { this._queue = null; this.up(ctx, s); }
      }
      s.update(dt);
    },
    exit(ctx, s) { s.beamTo(null); },
  },

  /* 4 ------------------------------------------------------------------ */
  {
    title: 'Ink', scene: 'bench', icon: '↕',
    line: 'Ink jumps only to your lines. <em>All or nothing.</em>',
    hint: 'Roll the ink developer up over the plate.',
    doneHint: 'The charged ink is pulled onto the −50 V lines and pushed back from the −950 V background.',
    shot: { target: [0, 0.95, 0.35], dir: [0.32, 0.22, 1], half: [2.2, 1.75] },
    controls(ctx, s) { doItForMe(ctx, () => this.auto(ctx, s)); },
    enter(ctx, s) {
      const seeded = art.empty;
      s.stage(4);
      if (seeded) ctx.setHint('We drew one for you. Roll the ink developer up over the plate.', '↕');
      ctx.cursor('grab');
      this._cue = ctx.cue((v) => s.bidPoint(v).add(new THREE.Vector3(1.0, 0, 0)), 'drag up');
      const sp = s.emptySpot(), ln = s.linePoint();
      ctx.tag('Ink roller −450 V', (v) => s.bidPoint(v), { side: 'left', cls: 'mag' });
      ctx.tag('Lines −50 V', (v) => s.framePoint(ln[0], ln[1], v));
      ctx.tag('Background −950 V', (v) => s.framePoint(sp[0], sp[1], v), { cls: 'blue', side: sp[0] > 0.5 ? 'right' : 'left' });
    },
    down(ctx) { this._cue?.show(false); return true; },
    move(ctx, s, p) { s.inkTo(s.angleAt(p, s.consts.BID_LO, s.consts.BID_HI, 0.2)); },
    auto(ctx, s) { this._cue?.show(false); this._auto = true; },
    update(ctx, s, dt) {
      if (this._auto && !s.st.anims.length) {
        const a = Math.min(s.consts.BID_HI, s.st.bidA + dt * 1.3);
        s.inkTo(ctx.RM ? s.consts.BID_HI : a);
        if (s.st.bidA >= s.consts.BID_HI) this._auto = false;
      }
      s.update(dt);
      if (!ctx.done && s.inkedFrac() >= 0.999) ctx.complete(this.doneHint);
    },
    exit() { this._auto = false; },
  },

  /* 5 ------------------------------------------------------------------ */
  {
    title: 'Blanket', scene: 'bench', icon: '◔',
    line: 'On the hot blanket the ink becomes a <em>tacky film</em>.',
    hint: 'Watch your drawing roll onto the blanket…',
    doneHint: 'At about 100 °C the oil boils off and the particles fuse into one thin film.',
    shot: { target: [0, 0.0, 0.3], dir: [0.36, 0.04, 1], half: [2.0, 2.2] },
    controls(ctx, s) {
      const el = ctx.el(`<label class="slider"><span class="lab">Blanket heat</span>
        <input type="range" min="25" max="165" step="1" value="25" disabled aria-label="Blanket temperature">
        <output>25 °C</output></label>`);
      this._range = el.querySelector('input'); this._out = el.querySelector('output');
      this._range.addEventListener('input', () => this._heat(ctx, s, +this._range.value));
    },
    _heat(ctx, s, c) {
      s.setHeat(c);
      this._out.textContent = `${c} °C`;
      this._t?.set(`Blanket ${c} °C`).cls('hot', c >= 80);
      if (c >= 95 && !ctx.done) ctx.complete(this.doneHint);
    },
    enter(ctx, s) {
      s.stage(5);
      ctx.tag('Plate', (v) => v.set(-1.42, s.consts.PC.y + 0.55, 0.85), { side: 'left' });
      this._t = ctx.tag('Blanket 25 °C', (v) => v.set(-1.42, s.consts.BC.y - 0.35, 0.95), { side: 'left' });
      this._mir = ctx.tag('Mirrored, as on the press', (v) => s.blanketPoint(0.98, 0.95, v)).show(false);
      this._heatCue = null;
      this._autoHeat = false;
      s.transfer(() => {
        this._range.disabled = false;
        this._mir.show(true);
        ctx.setHint('Now turn the blanket heat up to about 100 °C.', '↔');
        this._heatCue = ctx.cue((v) => s.blanketPoint(0.12, 0.2, v), 'heat it up');
        if (this._autoHeat) this._go(ctx, s);
      });
    },
    _go(ctx, s) { this._range.value = 100; this._heat(ctx, s, 100); this._heatCue?.show(false); },
    auto(ctx, s) { if (this._range.disabled) this._autoHeat = true; else this._go(ctx, s); },
    update(ctx, s, dt) {
      if (this._heatCue && +this._range.value > 30) this._heatCue.show(false);
      s.update(dt);
    },
  },

  /* 6 ------------------------------------------------------------------ */
  {
    title: 'Paper', scene: 'bench', icon: '↓',
    line: 'The paper takes <em>all</em> of the ink. Nothing stays behind.',
    hint: 'Pull the sheet towards you.',
    doneHint: '100 % transfer: the blanket comes back clean, so the next sheet can be a different image.',
    shot: { target: [0, -1.95, 1.2], dir: [0.32, 0.42, 1], half: [1.95, 1.35] },
    controls(ctx, s) { doItForMe(ctx, () => this.auto(ctx, s)); },
    enter(ctx, s) {
      this._autoPull = false;
      s.stage(6);
      ctx.cursor('grab');
      this._cue = ctx.cue((v) => s.sheetEdge(v), 'pull');
      this._left = ctx.tag('On the blanket: 100 %', (v) => v.set(-1.42, s.consts.BC.y - 0.2, 0.98), { side: 'left' });
      this._paper = ctx.tag('On the paper: 0 %', (v) => s.sheetEdge(v).add(new THREE.Vector3(0.45, 0, -0.1)), { cls: 'mag' });
    },
    down(ctx, s, p) {
      if (s.st.anims.length) return false;
      this._cue?.show(false);
      this._y0 = p.y; this._s0 = s.st.s6;
      return true;
    },
    move(ctx, s, p) {
      const k = 110 * Math.min(1, innerHeight / 900);
      s.pullTo(this._s0 + (p.y - this._y0) / k);
    },
    auto(ctx, s) { this._cue?.show(false); this._autoPull = true; },
    update(ctx, s, dt) {
      if (this._autoPull && !s.st.anims.length) { this._autoPull = false; s.tween('s6', s.consts.S6_END, 2.2); }
      s.update(dt);
      const left = Math.round(s.leftOnBlanket() * 100);
      this._left?.set(`On the blanket: ${left} %`);
      this._paper?.set(`On the paper: ${100 - left} %`);
      if (!ctx.done && s.st.s6 >= s.consts.S6_END - 0.02) ctx.complete(this.doneHint);
    },
  },

  /* 7 ------------------------------------------------------------------ */
  {
    title: 'ElectroInk', scene: 'micro', icon: '⇄',
    line: 'ElectroInk particles are <em class="nw">1–2 µm</em>. Dry toner’s are <span class="nw">5–9 µm</span>.',
    hint: 'Switch to dry toner and compare.',
    doneHint: 'ElectroInk leaves a film so thin the paper still shows through: closer to offset than to toner.',
    shot: () => (narrow() ? { target: [0.3, 0.2, 0], dir: [0.12, 0.36, 1], half: [3.1, 2.3] } : { target: [0, 0.2, 0], dir: [0.12, 0.36, 1], half: [4.6, 2.2] }),
    controls(ctx, s) {
      const seg = ctx.el('<div class="seg" role="group" aria-label="Ink"><button class="chip on" type="button" data-m="e" aria-pressed="true">ElectroInk</button><button class="chip" type="button" data-m="t" aria-pressed="false">Dry toner</button></div>');
      this._seg = seg;
      seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this._mode(ctx, s, b.dataset.m); });
      ctx.button('Replay', () => s.replay(), 'link');
    },
    _mode(ctx, s, m) {
      s.setMode(m);
      this._seen.add(m);
      [...this._seg.children].forEach((b) => { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-pressed', String(b.dataset.m === m)); });
      this._p.set(m === 'e' ? '1–2 µm particles' : '5–9 µm particles');
      this._l.set(m === 'e' ? 'Film under 1 µm' : 'A crust on top');
      if (!ctx.done) ctx.setHint(m === 'e' ? 'Switch to dry toner and compare.' : 'Toner’s big particles pile up on the paper and are fused there into a crust. Now switch back.', '⇄');
    },
    enter(ctx, s) {
      this._seen = new Set(['e']);
      this._p = ctx.tag('1–2 µm particles', (v) => (s.landed && !s.fused && !s.onBlanket ? s.particlePoint(v) : null), { cls: 'big' });
      this._l = ctx.tag('Film under 1 µm', (v) => (s.fused ? s.layerPoint(v) : null), { cls: 'big' });
      ctx.tag('Paper (cut)', (v) => s.paperPoint(v));
      ctx.tag('Hot blanket', (v) => (s.st.mode === 'e' ? s.blanketPoint(v) : null), { cls: 'hot' });
      this._f = ctx.tag('Fused into a film on the blanket', (v) => (s.onBlanket ? s.filmPoint(v) : null));
      ctx.tag('10 µm', (v) => s.barPoint(v).add(new THREE.Vector3(0.56, 0, 0)));
      s.setMode('e');
    },
    auto(ctx, s) { this._mode(ctx, s, 't'); this._mode(ctx, s, 'e'); },
    update(ctx, s, dt) {
      s.update(dt);
      if (!ctx.done && this._seen.size === 2 && s.fused) ctx.complete(this.doneHint);
    },
  },

  /* 8 ------------------------------------------------------------------ */
  {
    title: 'Colour', scene: 'modes', icon: '⇄',
    line: 'One colour per turn, or <em>all at once</em>.',
    hint: 'Multi-shot: the sheet stays on the drum for one turn per colour.',
    doneHint: 'Multi-shot for most sheets, one-shot for rolls and tricky stocks, EPM when speed matters.',
    shot: () => (narrow() ? { target: [-0.55, -0.35, 0], dir: [0.16, 0.1, 1], half: [2.35, 2.75] } : { target: [0.35, 0.3, 0], dir: [0.18, 0.1, 1], half: [3.75, 1.95] }),
    HINTS: {
      multi: 'Multi-shot: the sheet stays on the drum for one turn per colour.',
      one: 'One-shot: colours stack on the blanket, then go to paper together.',
      epm: 'EPM: cyan, magenta and yellow only. Black is built from the three: 3 turns, up to 33 % more sheets.',
    },
    controls(ctx, s) {
      const seg = ctx.el('<div class="seg" role="group" aria-label="Printing mode"><button class="chip on" type="button" data-m="multi" aria-pressed="true">Multi-shot</button><button class="chip" type="button" data-m="one" aria-pressed="false">One-shot</button><button class="chip" type="button" data-m="epm" aria-pressed="false">EPM</button></div>');
      this._seg = seg;
      seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this._mode(ctx, s, b.dataset.m); });
    },
    _mode(ctx, s, m) {
      s.setMode(m);
      [...this._seg.children].forEach((b) => { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-pressed', String(b.dataset.m === m)); });
      ctx.setHint(this.HINTS[m], '⇄', ctx.done);
    },
    layout(ctx, s) { s.layout(narrow()); },
    enter(ctx, s) {
      s.layout(narrow());
      s.setMode('multi');
      this._turn = ctx.tag('', (v) => s.cPoint(v), { cls: 'big' });
      ctx.tag('Blanket', (v) => s.bPoint(v), { side: 'left' });
      ctx.tag('The sheet so far', (v) => s.previewPoint(v));
      ctx.tag('Plate', (v) => s.platePoint(v), { side: 'left' });
    },
    auto(ctx, s) { s.st.seen.add('multi'); s.st.seen.add('one'); this._mode(ctx, s, 'epm'); },
    update(ctx, s, dt) {
      s.update(dt);
      this._turn?.set(s.st.label);
      if (!ctx.done && s.st.seen.size >= 3) { ctx.complete(this.doneHint); }
    },
  },

  /* 9 ------------------------------------------------------------------ */
  {
    title: 'LEPx', scene: 'lepx', icon: '±',
    line: 'LEPx lines up <em>six engines</em> along one belt.',
    hint: 'Add colours and watch what happens to the speed.',
    doneHint: 'Up to 6 colours in one lap at 120 m/min. 7 to 12 take two laps, at 60 m/min.',
    shot: () => (narrow() ? { target: [0.6, -0.4, 0], dir: [0.18, 0.2, 1], half: [4.2, 2.6] } : { target: [-1.6, 0.25, 0], dir: [0.2, 0.18, 1], half: [7.0, 3.2] }),
    controls(ctx, s) {
      const el = ctx.el(`<div class="stepper" role="group" aria-label="Colours">
        <button type="button" data-d="-1" aria-label="Fewer colours">−</button><output>4 colours</output><button type="button" data-d="1" aria-label="More colours">+</button></div>`);
      this._out = el.querySelector('output');
      this._minus = el.querySelector('[data-d="-1"]'); this._plus = el.querySelector('[data-d="1"]');
      el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this._set(ctx, s, s.st.colours + +b.dataset.d); });
      const bars = ctx.el(`<div class="bars" aria-live="polite">
        <div><span>HP Indigo 7000</span><span class="track"><span class="fill"></span></span><em></em></div>
        <div class="lx"><span>LEPx (V12)</span><span class="track"><span class="fill"></span></span><em></em></div></div>`);
      this._bars = bars.querySelectorAll('div');
    },
    _set(ctx, s, n) {
      s.setColours(n);
      n = s.st.colours;
      this._out.textContent = `${n} colour${n > 1 ? 's' : ''}`;
      this._minus.disabled = n <= 1; this._plus.disabled = n >= 12;
      // classic LEP (HP Indigo 7000): 14,400 separations an hour in every mode, so sheets/hour = 14,400 / colours; up to 7 inks
      const [cl, lx] = this._bars;
      const classic = n <= 7 ? 14400 / n : 0;
      cl.querySelector('.fill').style.width = `${(classic / 14400) * 100}%`;
      cl.querySelector('em').textContent = n <= 7 ? `${Math.round(classic).toLocaleString('en-US')} sph` : 'max 7 inks';
      lx.querySelector('.fill').style.width = `${(s.speed() / 120) * 100}%`;
      lx.querySelector('em').textContent = `${s.speed()} m/min`;
      this._speed?.set(n <= 6 ? `${n} colour${n > 1 ? 's' : ''} · 1 lap · 120 m/min` : `${n} colours · 2 laps (2nd BIDs) · 60 m/min`).cls('hot', n > 6);
      if (!ctx.done && (n > 6 || s.st.tried.size >= 4)) ctx.complete(this.doneHint);
    },
    enter(ctx, s) {
      this._speed = ctx.tag('', (v) => s.beltPoint(v), { cls: 'big' });
      ctx.tag('Engine 1', (v) => s.enginePoint(0, v));
      ctx.tag('Label web', (v) => s.webPoint(v), { side: 'left' });
      this._set(ctx, s, s.st.colours);
    },
    auto(ctx, s) { this._set(ctx, s, 8); },
    update(ctx, s, dt) { s.update(dt); },
  },

  /* 10 ----------------------------------------------------------------- */
  {
    title: 'Your print', scene: 'bench', icon: '★',
    line: 'That’s an Indigo. <em>Here’s your print.</em>',
    hint: 'Print another. Every sheet can be different.',
    doneHint: 'You charged, wrote, inked, heated and printed. Print another: each one is different.',
    shot: () => (narrow() ? { target: [0, -0.2, 1.0], dir: [0.06, 0.2, 1], half: [1.75, 1.9] } : { target: [0, -0.2, 0.95], dir: [0.06, 0.2, 1], half: [2.9, 1.65] }),
    controls(ctx, s) {
      ctx.button('Print another <span aria-hidden="true">▸</span>', () => this.auto(ctx, s), 'chip go');
      ctx.button('Save as image', () => {
        const c = s.printImage(2);
        c.toBlob((b) => {
          if (!b) return;
          const a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = `my-indigo-print-${String(Math.max(1, s.printCount)).padStart(4, '0')}.png`;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        });
      }, 'chip');
      const a = document.createElement('a');
      a.href = 'index.html'; a.className = 'link'; a.textContent = 'Read the full explainer';
      ctx.el('<span class="sp"></span>');
      document.getElementById('ctrl').appendChild(a);
    },
    layout(ctx, s) { s.layoutFan(narrow()); },
    enter(ctx, s) {
      s.layoutFan(narrow());
      s.finale();
      ctx.complete(this.doneHint, '★');
      this._n = ctx.tag('', (v) => s.printPoint(v), { cls: 'mag' });
    },
    auto(ctx, s) { s.printAnother(); },
    update(ctx, s, dt) { s.update(dt); this._n?.set(`No. ${String(s.printCount).padStart(4, '0')}`).show(s.printCount > 1); },
    restart(ctx) { art.clear(); ctx.scenes.bench?.reset(); },
  },
];

