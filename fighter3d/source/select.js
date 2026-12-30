import * as THREE from 'three';
import { CHARS, UNIVERSES } from './roster.js';
const CSS = `.sel{position:absolute;inset:0;z-index:30;display:grid;grid-template:auto 1fr/1fr 1fr;gap:8px;padding:10px;background:radial-gradient(circle at 75% 40%,#35285a,#0c0e1c 70%);color:#f4f1ff;font:14px system-ui;overflow:auto}
.sel nav{grid-column:1/-1;display:flex;gap:6px;overflow-x:auto}.sel button{background:#ffffff12;color:inherit;border:2px solid transparent;border-radius:6px;padding:8px 10px;cursor:pointer;white-space:nowrap}
.sel button[aria-pressed=true]{border-color:var(--c,#ffd36a);box-shadow:0 0 14px var(--c,#ffd36a)}.sel .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px;align-content:start}
.sel .g button[aria-pressed=true]{background:#ffffff2e;color:#fff}
.sel .g button{padding:14px 4px;border-bottom:4px solid var(--c)}.sel canvas{width:100%;height:min(38vh,300px);touch-action:none;cursor:grab}.sel h2{margin:0;font-size:26px}.sel p{margin:4px 0}
.sel .go{background:#e8b93c;color:#161022;font-weight:700;margin:4px 6px 0 0}.vs{display:flex;align-items:center;justify-content:space-around;text-align:center;font-size:clamp(22px,5vw,46px);font-weight:800}
.vs div{animation:in .5s ease-out}@keyframes in{from{transform:scale(1.6);opacity:0}}@media(max-width:560px){.sel{grid-template-columns:1fr}}`;
export function select(env, makeChar, Animator, initial) {
  return new Promise(done => {
    const h = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
    const root = h('div', { className: 'sel' }), nav = h('nav'), grid = h('div', { className: 'g' }), side = h('section'), info = h('div'), canvas = h('canvas');
    const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); r.setSize(360, 360, false);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 30); cam.position.set(0, 1.15, 4.6); cam.lookAt(0, .95, 0);
    const key = new THREE.DirectionalLight('#fff0dd', 3); key.position.set(2, 3, 3); const rim = new THREE.DirectionalLight('#7090ff', 3); rim.position.set(-3, 2, -2);
    scene.add(key, rim, new THREE.HemisphereLight('#aabbff', '#221122', 1.4));
    let p = CHARS.find(c => c.id === initial) || CHARS[0], rival = null, uni = p.universe, model, anim, drag = null, raf, last = 0;
    const show = () => {
      if (model) scene.remove(model.rig);
      model = makeChar(p.id); anim = new Animator(model.model, model.clips); anim.play('guard', { fade: 0 }); model.rig.position.set(0, 0, 0); model.rig.rotation.y = .4; scene.add(model.rig);
      nav.replaceChildren(...UNIVERSES.map((u, i) => h('button', { textContent: u, ariaPressed: i === uni, onclick: () => { uni = i; show(); } })));
      grid.replaceChildren(...CHARS.filter(c => c.universe === uni).map(c => { const b = h('button', { textContent: c.name, ariaPressed: c === p, onclick: () => { p = c; show(); } }); b.style.setProperty('--c', c.accent); return b; }));
      info.replaceChildren(h('h2', { textContent: p.name }), h('p', { textContent: `${p.title}. Health ${p.hp}, speed ${Math.round(p.speed * 100)}%` }),
        h('p', { textContent: `Special: ${p.sn} (${p.type === 'w' ? 'projectile' : 'lunging strike'}). Ultimate: ${p.un}` }),
        h('button', { className: 'go', textContent: 'Start battle', onclick: start }),
        h('button', { textContent: rival ? `Opponent: ${rival.name}` : 'Opponent: random', onclick: () => { const i = CHARS.indexOf(rival) + 1; rival = CHARS[i] || null; show(); } }));
    };
    const start = () => {
      const others = CHARS.filter(c => c !== p), foe = rival || others[Math.random() * others.length | 0];
      cancelAnimationFrame(raf); r.dispose(); r.forceContextLoss(); scene.remove(model.rig);
      root.className = 'sel vs'; root.replaceChildren(h('div', { textContent: p.name }), h('div', { textContent: 'VS' }), h('div', { textContent: foe.name }));
      setTimeout(() => { root.remove(); done([p.id, foe.id]); }, 1800);
    };
    canvas.onpointerdown = e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (drag !== null) { model.rig.rotation.y += (e.clientX - drag) * .012; drag = e.clientX; } };
    canvas.onpointerup = canvas.onpointercancel = () => drag = null;
    canvas.style.objectFit = 'contain';
    side.append(canvas, info); root.append(h('style', { textContent: CSS }), nav, grid, side);
    // style must survive the VS swap
    document.head.append(root.firstChild); env.view.append(root); show();
    const tick = t => { if (!root.isConnected) { r.dispose(); return; } anim.update(Math.min(.05, (t - last) / 1000)); last = t; r.render(scene, cam); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  });
}
