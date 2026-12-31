/* Roster screen, animated 3D preview and the versus card. */
import * as THREE from 'three';
import { CHARS, UNIVERSES } from './roster.js';
import { KITS } from './abilities.js';
import { Animator } from './anim.js';
import { loadFighter } from './fighters.js';
import { environment } from './world.js';

const CSS = `
.f3s{position:absolute;inset:0;z-index:30;display:flex;flex-direction:column;background:#07080d;color:#eeeaf4;font:13px/1.35 Inter,system-ui,sans-serif;overflow:hidden;--c:#d9bd80}
.f3s *{box-sizing:border-box}
.f3s nav{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;padding:6px 8px 0}
.f3s button{font:inherit;color:inherit;cursor:pointer;background:#ffffff0c;border:1px solid #ffffff1f;border-radius:3px}
.f3s button:focus-visible{outline:2px solid #fff;outline-offset:1px}
.f3s nav button{padding:7px 4px;letter-spacing:.1em;text-transform:uppercase;font-weight:700;font-size:11px;min-width:0}
.f3s nav button small{display:block;font-weight:400;letter-spacing:.02em;text-transform:none;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.f3s nav button[aria-pressed=true]{background:linear-gradient(#ffffff26,#ffffff08);border-color:#d9bd80;color:#ffe3a8}
.f3s .body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:8px;padding:8px}
.f3s .stage{position:relative;min-height:0;border:1px solid #ffffff17;background:radial-gradient(ellipse at 50% 92%,color-mix(in srgb,var(--c) 45%,transparent),transparent 55%),linear-gradient(#141725,#07080d);border-radius:4px}
.f3s canvas.pv{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}
.f3s .plate{position:absolute;left:10px;bottom:8px;right:10px;pointer-events:none;text-shadow:0 2px 6px #000}
.f3s .plate h2{margin:0;font:800 clamp(22px,4.4vw,44px)/1 "Playfair Display",Georgia,serif;letter-spacing:.1em}
.f3s .plate span{color:var(--c);letter-spacing:.16em;text-transform:uppercase;font-size:11px;font-weight:700}
.f3s .wait{position:absolute;top:45%;left:0;right:0;text-align:center;opacity:.7;letter-spacing:.2em;font-size:11px}
.f3s .info{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px}
.f3s .row{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;flex:none}
.f3s .row button{padding:2px 2px 4px;border-bottom:3px solid var(--k);font-size:10px;font-weight:700;letter-spacing:.04em;overflow:hidden;min-width:0;background:linear-gradient(color-mix(in srgb,var(--k) 30%,#0000),#0000)}
.f3s .row canvas{width:100%;aspect-ratio:1;display:block}
.f3s .row button[aria-pressed=true]{border-color:#fff;border-bottom-color:var(--k);box-shadow:0 0 14px var(--k)}
.f3s dl{margin:0;display:grid;grid-template-columns:auto 1fr auto;gap:3px 8px;align-items:center;font-size:11px}
.f3s dt{letter-spacing:.12em;text-transform:uppercase;opacity:.65}.f3s dd{margin:0}
.f3s .f3s-meter{height:7px;background:#ffffff14;transform:skewX(-20deg)}.f3s .f3s-meter i{display:block;height:100%;background:var(--c);transition:width .3s}
.f3s .mv{margin:0;padding:6px 8px;border-left:3px solid var(--c);background:#ffffff0a}.f3s .mv b{display:block}.f3s .mv em{font-style:normal;opacity:.55;font-size:10px;letter-spacing:.1em;text-transform:uppercase}
.f3s .foot{display:flex;gap:6px;padding:0 8px 8px;flex:none}
.f3s .foot button{flex:1;padding:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:12px}
.f3s .foot .go{flex:1.4;background:linear-gradient(#ffe3a0,#d99a28);color:#1a1006;border-color:#ffe3a0}
.f3s .foot button:disabled{opacity:.5;cursor:wait}
.f3s.vs{display:grid;grid-template-columns:1fr auto 1fr;align-items:end;background:#05060a}
.f3s.vs .side{position:relative;height:100%;animation:f3s-in .6s cubic-bezier(.2,.9,.3,1) both;background:radial-gradient(ellipse at 50% 100%,color-mix(in srgb,var(--c) 55%,transparent),transparent 70%)}
.f3s.vs .side:last-child{animation-name:f3s-in2}.f3s.vs .side canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:bottom}
.f3s.vs b{align-self:center;font:italic 900 clamp(34px,9vw,110px) "Playfair Display",Georgia,serif;color:#ffd978;text-shadow:0 0 30px #ff7a1a;z-index:2}
.f3s.vs .side div{position:absolute;bottom:8%;left:0;right:0;text-align:center;font:800 clamp(16px,4vw,42px) "Playfair Display",Georgia,serif;letter-spacing:.1em;text-shadow:0 3px 10px #000}
.f3s.vs .side small{display:block;font:700 11px Inter,sans-serif;letter-spacing:.2em;color:var(--c);text-transform:uppercase}
@keyframes f3s-in{from{transform:translateX(-60%);opacity:0}}@keyframes f3s-in2{from{transform:translateX(60%);opacity:0}}
@media(max-width:600px){#stage:not(.f3d-land) .f3s .body{grid-template-columns:1fr;grid-template-rows:42% 1fr}}
@media(max-height:460px){.f3s nav button small{display:none}.f3s nav button{padding:4px}.f3s .body{padding:5px 8px;gap:6px}.f3s .foot{padding:0 8px 5px}.f3s .foot button{padding:6px}.f3s .row canvas{aspect-ratio:1.1;object-fit:contain}}
@media(orientation:portrait){#stage.f3d-land{.bar{padding-block:2px}.bar button{min-height:38px}.f3s nav button small{display:none}.f3s nav button{padding:4px}.f3s .body{padding:5px 8px;gap:6px}.f3s .foot{padding:0 8px 5px}.f3s .foot button{padding:6px}.f3s .row canvas{aspect-ratio:1.1;object-fit:contain}}}
@media(prefers-reduced-motion:reduce){.f3s *{animation:none!important;transition:none!important}}
`;
const faces = new Map();

export function select(env, base, initial, sfx) {
  return new Promise(done => {
    const h = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
    if (!document.getElementById('f3s-css')) document.head.append(h('style', { id: 'f3s-css', textContent: CSS }));
    const root = h('div', { className: 'f3s' }), nav = h('nav'), body = h('div', { className: 'body' }), foot = h('div', { className: 'foot' });
    const stage = h('div', { className: 'stage' }), canvas = h('canvas', { className: 'pv' }), plate = h('div', { className: 'plate' }), wait = h('div', { className: 'wait', textContent: 'LOADING' });
    const info = h('div', { className: 'info' }), grid = h('div', { className: 'row' }), sheet = h('div');
    stage.append(canvas, wait, plate); info.append(grid, sheet); body.append(stage, info); root.append(nav, body, foot);

    const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(), envMap = environment(r, 'colosseum'); scene.environment = envMap; scene.environmentIntensity = .7;
    const cam = new THREE.PerspectiveCamera(26, 1, .1, 30);
    const key = new THREE.DirectionalLight('#fff0dd', 2.6); key.position.set(-2, 3, 3); const rim = new THREE.DirectionalLight('#7090ff', 3); rim.position.set(3, 2, -2.5);
    scene.add(key, rim, new THREE.HemisphereLight('#aabbff', '#221122', .9));

    let pick = CHARS.find(c => c.id === initial) || CHARS[0], foe = null, choosing = false, uni = pick.universe, shown = null, anim, drag = null, yaw = .45, raf, last = 0, over = false, ready = false;
    const current = () => choosing ? foe || CHARS.find(c => c !== pick) : pick;

    /* portraits are rendered once from the real models, one after another */
    const faceCam = new THREE.PerspectiveCamera(24, 1, .1, 10);
    function face(id) {
      const cv = h('canvas', { width: 96, height: 96 });
      if (faces.has(id)) cv.getContext('2d').drawImage(faces.get(id), 0, 0);
      return cv;
    }
    function snap(f, id) {
      const a = new Animator(f.model, f.clips); a.play(f.clips.Idle_Loop ? 'Idle_Loop' : 'guard', { fade: 0 }); a.update(0);
      const s = new THREE.Scene(); s.environment = envMap; s.add(key, rim);
      const parent = f.rig.parent; s.add(f.rig); f.rig.position.set(0, 0, 0); f.rig.rotation.y = .35; f.rig.updateMatrixWorld(true);
      const head = f.rig.getObjectByName('Head').getWorldPosition(new THREE.Vector3());
      faceCam.position.set(head.x, head.y + .07, head.z + 1.05); faceCam.lookAt(head.x, head.y + .05, head.z);
      const size = r.getSize(new THREE.Vector2()), ratio = r.getPixelRatio();
      r.setPixelRatio(1); r.setSize(96, 96, false); r.render(s, faceCam);
      const cv = h('canvas', { width: 96, height: 96 }); cv.getContext('2d').drawImage(canvas, 0, 0, 96, 96); faces.set(id, cv);
      r.setPixelRatio(ratio); r.setSize(size.x, size.y, false);
      a.mixer.stopAllAction(); s.remove(f.rig); parent?.add(f.rig); scene.add(key, rim);
    }
    async function fill() {
      for (const c of CHARS.filter(c => c.universe === uni)) {
        if (faces.has(c.id)) continue;
        const u = uni, f = await loadFighter(base, c).catch(() => null);
        if (over || !f) return;
        if (f !== shown) snap(f, c.id); else { scene.remove(f.rig); snap(f, c.id); scene.add(f.rig); }
        if (u !== uni) return;
        const b = grid.querySelector(`[data-id="${c.id}"] canvas`); b?.getContext('2d').drawImage(faces.get(c.id), 0, 0);
      }
    }

    async function preview() {
      const c = current(); ready = false; wait.hidden = false; wait.textContent = 'LOADING'; lock();
      try {
        const f = await loadFighter(base, c);
        if (over || c !== current()) return;
        if (shown) { scene.remove(shown.rig); anim.mixer.stopAllAction(); }
        shown = f; anim = new Animator(f.model, f.clips); anim.play('victory', { fade: 0, loop: false }); f.until = 1.9; f.time = 0;
        f.rig.position.set(0, 0, 0); scene.add(f.rig); wait.hidden = true; ready = true; lock();
      } catch { if (!over) wait.textContent = 'COULD NOT LOAD THIS FIGHTER. CHECK THE fighter3d FOLDER.'; }
    }
    const lock = () => { const go = foot.querySelector('.go'); if (go) go.disabled = !ready; };

    function render() {
      const c = current(), k = KITS[c.id];
      root.style.setProperty('--c', c.color);
      nav.replaceChildren(...UNIVERSES.map((u, i) => h('button', { type: 'button', ariaPressed: String(i === uni), onclick: () => { uni = i; choose(CHARS.find(x => x.universe === i)); fill(); } }, u.name, h('small', { textContent: u.tag }))));
      grid.replaceChildren(...CHARS.filter(x => x.universe === uni).map(x => {
        const b = h('button', { type: 'button', ariaPressed: String(x === c), onclick: () => choose(x) }, face(x.id), x.name);
        b.dataset.id = x.id; b.style.setProperty('--k', x.color); return b;
      }));
      plate.replaceChildren(h('h2', { textContent: c.name }), h('span', { textContent: c.title }));
      const [hp, atk, def, spd] = c.stats;
      const stat = (name, v, text) => { const i = h('i'); i.style.width = v * 10 + '%'; return [h('dt', { textContent: name }), h('dd', { className: 'f3s-meter' }, i), h('dd', { textContent: text })]; };
      const move = (label, m) => h('p', { className: 'mv' }, h('em', { textContent: label }), h('b', { textContent: m.name }), m.info);
      sheet.replaceChildren(h('dl', {}, ...stat('Health', hp, c.hp), ...stat('Attack', atk, atk), ...stat('Defence', def, def), ...stat('Speed', spd, spd)),
        move(env.touch() ? 'Special' : 'Special · O', k.s1), move(env.touch() ? 'Second special · down + Special' : 'Second special · S + O', k.s2), move(env.touch() ? 'Ultimate' : 'Ultimate · H', k.ult));
      for (const el of sheet.children) el.style.marginBottom = '6px';
      foot.replaceChildren(
        h('button', { type: 'button', textContent: choosing ? '← Your fighter' : foe ? `Rival: ${foe.name}` : 'Choose rival', onclick: () => { choosing = !choosing; uni = current().universe; render(); preview(); fill(); } }),
        choosing ? h('button', { type: 'button', textContent: 'Random rival', onclick: () => { foe = null; choosing = false; uni = pick.universe; render(); preview(); fill(); } }) : '',
        h('button', { type: 'button', className: 'go', textContent: choosing ? 'Confirm rival' : 'Fight', onclick: () => { if (choosing) { foe = current(); choosing = false; uni = pick.universe; render(); preview(); fill(); } else start(); } }));
      lock();
    }
    function choose(c) { if (choosing) foe = c; else { pick = c; if (foe === c) foe = null; } render(); preview(); sfx?.('block', .4); }

    async function start() {
      if (over) return;
      const others = CHARS.filter(c => c !== pick), rival = foe || others[Math.random() * others.length | 0];
      over = true; cancelAnimationFrame(raf);
      const go = foot.querySelector('.go'); go.disabled = true; go.textContent = 'Preparing…';
      /* versus card drawn from the two real models */
      const card = async c => {
        const f = await loadFighter(base, c), a = new Animator(f.model, f.clips); a.play('guard', { fade: 0 }); a.update(0);
        const s = new THREE.Scene(); s.environment = envMap; s.add(key, rim);
        const parent = f.rig.parent; s.add(f.rig); f.rig.position.set(0, 0, 0); f.rig.rotation.y = c === pick ? .55 : -.55; f.rig.updateMatrixWorld(true);
        r.setPixelRatio(1); r.setSize(520, 640, false); cam.aspect = 520 / 640; cam.updateProjectionMatrix(); cam.position.set(0, 1.35, 3.6); cam.lookAt(0, 1.22, 0); r.render(s, cam);
        const cv = h('canvas', { width: 520, height: 640 }); cv.getContext('2d').drawImage(canvas, 0, 0);
        a.mixer.stopAllAction(); s.remove(f.rig); parent?.add(f.rig);
        const side = h('div', { className: 'side' }, cv, h('div', {}, c.name, h('small', { textContent: c.title })));
        side.style.setProperty('--c', c.color); return side;
      };
      let cards = [];
      try { if (shown) scene.remove(shown.rig); cards = [await card(pick), await card(rival)]; } catch {}
      r.dispose(); r.forceContextLoss(); envMap.dispose();
      if (!root.isConnected) return;
      if (cards.length) { root.className = 'f3s vs'; root.replaceChildren(cards[0], h('b', { textContent: 'VS' }), cards[1]); sfx?.('gong'); }
      setTimeout(() => { if (!root.isConnected) return; root.remove(); done([pick.id, rival.id]); }, cards.length ? 2400 : 100);
    }

    const turn = e => canvas.closest('.f3d-land') && matchMedia('(orientation: portrait)').matches ? e.clientY : e.clientX;
    canvas.onpointerdown = e => { drag = turn(e); canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (drag !== null) { yaw += (turn(e) - drag) * .012; drag = turn(e); } };
    canvas.onpointerup = canvas.onpointercancel = () => drag = null;
    env.view.append(root); render(); preview().then(fill);

    let w0 = 0, h0 = 0;
    const tick = t => {
      if (over) return;
      if (!root.isConnected) { over = true; r.dispose(); r.forceContextLoss(); if (shown) scene.remove(shown.rig); return; }
      raf = requestAnimationFrame(tick);
      const dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
      const cw = stage.clientWidth, ch = stage.clientHeight;
      if (cw !== w0 || ch !== h0) { w0 = cw; h0 = ch; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(cw, ch, false); cam.aspect = cw / Math.max(ch, 1); cam.updateProjectionMatrix(); }
      const d = Math.max(4.9, 2.6 / Math.max(cam.aspect, .1));
      cam.position.set(0, 1.12, d); cam.lookAt(0, .98, 0);
      if (shown && ready) {
        /* a flourish on selection, then the ready stance */
        shown.time += dt; if (shown.time > shown.until) { shown.until = 1e9; anim.play('guard', { fade: .35 }); }
        anim.update(dt); shown.rig.rotation.y = yaw;
      }
      if (w0 && h0) r.render(scene, cam);
    };
    raf = requestAnimationFrame(tick);
  });
}
