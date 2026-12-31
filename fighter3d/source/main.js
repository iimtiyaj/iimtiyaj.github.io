import { CHARS, UNIVERSES } from './roster.js';
import { select } from './select.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadFighter, wind } from './fighters.js';
/* Apex Duel: a self-contained 3D fighting game that plugs into the Game Zone engine.
   The site calls Fighter3D.create() and then drives view / update / draw / key / release / destroy. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Animator } from './anim.js';
import { Match, Fighter, Brain, ROSTER } from './sim.js';
import { buildArena, environment, THEMES } from './world.js';
import { Effects } from './fx.js';
import { audio } from './audio.js';
import { createHud } from './hud.js';

const BASE = new URL('assets/', document.currentScript.src).href;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

/* ---------- renderer, arena and post-processing (built once, reused) ---------- */
const Grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, dim: { value: 0 }, warp: { value: 0 }, dash: { value: 0 }, blur: { value: 0 }, heat: { value: 0 }, flash: { value: 0 }, heatAt: { value: new THREE.Vector2(.5, .5) } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, blur, heat, flash, dim, warp, dash; uniform vec2 heatAt; varying vec2 u;
    void main(){
      vec2 p = u;
      float h = heat * exp(-dot(u-heatAt,u-heatAt)*40.);
      p += vec2(sin(u.y*90.+time*22.), cos(u.x*80.+time*19.)) * .006 * h;
      vec2 q = u - .5;
      p += q * sin(length(q)*34. - time*9.) * .012 * warp;
      vec3 c = texture2D(tDiffuse,p).rgb;
      /* directional smear for dashes, strongest away from the centre */
      if(abs(dash) > .02){ vec2 d = vec2(dash*.022*smoothstep(.05,.5,length(q)), 0.); for(int i=1;i<6;i++) c += texture2D(tDiffuse, p + d*(float(i)/5.)).rgb; c /= 6.; }
      if(blur > .01){ vec2 d = (p-.5)*blur*.045; for(int i=1;i<7;i++) c += texture2D(tDiffuse, p - d*float(i)/6.).rgb; c /= 7.; }
      float l = dot(c, vec3(.299,.587,.114));
      c = mix(c * vec3(.94,.98,1.08), c * vec3(1.06,1.0,.93), smoothstep(.15,.7,l));
      c = mix(vec3(l), c, 1.08); c = (c-.5)*1.05+.5;
      c *= 1. - dot(u-.5,u-.5)*.55;
      float g = dot(c, vec3(.299,.587,.114));
      c = mix(c, vec3(g)*vec3(.75,1.05,1.15), warp*.6);
      c *= 1. - dim*(.35 + dot(q,q)*1.4);
      c += vec3(1.,.92,.8)*flash;
      gl_FragColor = vec4(c,1.);
    }`,
};

let world;
function buildWorld(quality, stageName) {
  if (world?.quality === quality && world.stage === stageName) return world;
  if (world) { world.arena.dispose(); world.fx.dispose(); world.env.dispose(); world.composer?.passes.forEach(p => p.dispose?.()); world.composer?.dispose(); world.renderer.dispose(); world.renderer.forceContextLoss(); world.renderer.domElement.remove(); }
  const th = THEMES[stageName];
  const canvas = document.createElement('canvas');
  canvas.className = 'f3d-gl';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'performance', powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const env = environment(renderer, stageName); scene.environment = env; scene.environmentIntensity = .75;
  const camera = new THREE.PerspectiveCamera(34, 1.6, .1, 200);
  scene.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], .85));
  const sun = new THREE.DirectionalLight(th.key, th.keyI); sun.position.set(-3.5, 6, 4.5); sun.castShadow = true;
  const s = quality === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(s, s); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -2.5, near: 1, far: 16 });
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(th.rim, 2.3); rim.position.set(4, 3.5, -5); scene.add(rim);
  const front = new THREE.DirectionalLight('#fff0e4', .9); front.position.set(1, 2, 7); scene.add(front);
  const arena = buildArena(scene, quality, stageName), fx = new Effects(scene, quality);
  /* soft contact shadows under each fighter */
  const blobTex = (() => { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, '#000c'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const blobs = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, .8), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = .008; scene.add(m); return m; });
  let composer, bokeh, bloom, grade;
  if (quality !== 'performance') {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 2 }));
    composer.addPass(new RenderPass(scene, camera));
    if (quality === 'high') {
      bokeh = new BokehPass(scene, camera, { focus: 3, aperture: .0018, maxblur: .006 }); bokeh.enabled = false; composer.addPass(bokeh);
    }
    bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .3, .4, 1.05); composer.addPass(bloom);
    composer.addPass(new OutputPass());
    grade = new ShaderPass(Grade); composer.addPass(grade);
  }
  return world = { quality, stage: stageName, renderer, scene, camera, sun, arena, fx, env, blobs, composer, bokeh, bloom, grade };
}

/* afterimages: frozen translucent copies used by teleports and phantom attacks */
function ghostsFor(c, color) {
  return c.ghosts ||= Array.from({ length: 3 }, () => {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const rig = cloneSkinned(c.rig), bones = [];
    rig.traverse(o => { if (o.isSkinnedMesh) { o.material = material; o.castShadow = o.receiveShadow = false; o.visible = !['hair', 'eye', 'lash', 'glow'].includes(o.name); } });
    rig.traverse(o => { if (o.isBone) bones.push(o); });
    const source = []; c.rig.traverse(o => { if (o.isBone) source.push(o); });
    rig.visible = false;
    return { rig, material, bones, source, life: 0 };
  });
}

function portraits(w, chars) {
  const { renderer, scene } = w, cam = new THREE.PerspectiveCamera(24, 1, .1, 30), out = {};
  renderer.setPixelRatio(1); renderer.setSize(160, 160, false);
  const tone = renderer.toneMapping;
  for (const [id, c] of Object.entries(chars)) {
    const a = new Animator(c.model, c.clips); a.play(c.clips.Idle_Loop ? 'Idle_Loop' : 'guard', { fade: 0 }); a.update(0);
    const parent = c.rig.parent; scene.add(c.rig); c.rig.position.set(0, 0, 0); c.rig.rotation.y = .5; c.rig.updateMatrixWorld(true);
    const head = c.rig.getObjectByName('Head').getWorldPosition(V(0, 0, 0));
    cam.position.set(head.x + .1, head.y + .07, head.z + 1.15); cam.lookAt(head.x, head.y + .025, head.z);
    renderer.render(scene, cam);
    const cv = Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
    cv.getContext('2d').drawImage(renderer.domElement, 0, 0, 160, 160);
    out[id] = cv; scene.remove(c.rig); parent?.add(c.rig); a.mixer.stopAllAction();
  }
  renderer.toneMapping = tone;
  return out;
}

/* ---------- one match ---------- */
const KEYS = { KeyJ: 'lp', KeyK: 'hp', KeyU: 'lk', KeyI: 'hk', KeyO: 'sp', KeyH: 'ult', Space: 'dodge', KeyW: 'jump', ArrowUp: 'jump' };

function create(api, opts, env) {
  let playerId, cpuId;
  const stage = env.view.closest('#stage');
  if (env.touch() && stage) {
    if (!document.getElementById('f3d-turn')) document.head.append(Object.assign(document.createElement('style'), { id: 'f3d-turn', textContent: '@media(orientation:portrait){#stage.f3d-land{inset:auto;top:0;left:100vw;width:100vh;width:100dvh;height:100vw;transform-origin:0 0;transform:rotate(90deg);padding:0 env(safe-area-inset-bottom) 0 env(safe-area-inset-top)}}' }));
    stage.classList.add('f3d-land');
  }
  const rounds = +opts.rounds || 2, held = {}, lastTap = {}, touch = { x: 0, down: false, block: false, run: false };
  let press = [], run = false, dead = false, w, match, hud, brain, demoBrain, chars;
  let phase = 'loading', pt = 0, clock = 60, round = 1, time = 0, ts = 1, slow = 0, cw = 800, ch = 500, resized = true, qualityName = '', result = null;
  let pr = 1, frames = 0, frameSum = 0, lastDraw = 0, beat = 0;
  const cam = { x: 0, y: 1.25, d: 7, lx: 0, ly: 1 };

  hud = createHud(env, { press: k => { press.push(k); audio.unlock(); }, touch, restart: env.restart, pause: env.pause });
  const sfx = (n, v) => { if (env.soundOn()) audio.play(n, v); };

  async function boot() {
    try {
      let pick = opts.demo ? (window.__duelPick || ['ryuzen', 'kael']) : await select(env, BASE, (() => { try { return localStorage.getItem('duel.pick'); } catch { return null; } })(), sfx);
      if (dead) return;
      [playerId, cpuId] = pick; try { localStorage.setItem('duel.pick', playerId); } catch {}
      /* a mirror match gets its own copy of the model */
      const ids = [playerId, cpuId]; let done = 0;
      hud.loading(.1);
      const models = await Promise.all(ids.map((id, i) => loadFighter(BASE, i && id === ids[0] ? { ...ROSTER[id], id, copy: true } : ROSTER[id]).then(m => { hud.loading(.1 + ++done * .45); return m; })));
      if (dead) return;
      chars = models; qualityName = env.quality(); w = buildWorld(qualityName, UNIVERSES[ROSTER[cpuId].universe].arena); w.fx.clear();
      env.view.prepend(w.renderer.domElement);
      const faces = portraits(w, Object.fromEntries(models.map((m, i) => [i, m])));
      const fighters = ids.map((id, i) => {
        const c = chars[i]; w.scene.add(c.rig);
        const f = new Fighter(id, c.rig, new Animator(c.model, c.clips)); f.i = i;
        for (const g of ghostsFor(c, f.info.color)) w.scene.add(g.rig);
        return f;
      });
      match = new Match(fighters[0], fighters[1], onEvent);
      brain = new Brain(opts.level); if (opts.demo) demoBrain = new Brain(opts.level);
      hud.ready(fighters, faces, rounds);
      resized = true;
      newRound(true);
    } catch (e) {
      console.error(e);
      if (!dead) hud.error(location.protocol === 'file:' ? 'This game loads 3D files, so open the site through a web server, not by double-clicking the HTML file.' : 'The 3D files could not be loaded. Check your connection, and that the fighter3d folder was uploaded.');
    }
  }

  function newRound(first) {
    match.reset(); w.fx.clear(); clock = 60; pt = 0; press = []; slow = 0; ts = 1;
    for (const f of match.f) { if (first) { f.wins = 0; f.meter = 0; f.best = 0; } f.rig.rotation.y = f.face * Math.PI / 2; match.animate(f, 0); match.place(f); }
    phase = first ? 'intro' : 'announce';
    if (first) match.f.forEach(f => f.anim.play('victory', { fade: 0, loop: false }));
    else hud.banner(round >= rounds * 2 - 1 ? 'FINAL ROUND' : `ROUND ${round}`);
    if (!first) sfx('gong');
  }

  const ELEM = { wind: '#c8fff0', fire: '#ff6a18', firewind: '#ffb050', lightning: '#7fd8ff', shadow: '#5a3ac0', illusion: '#e0408a', force: '#ffd9a0', energy: '#50e8ff', tech: '#a8f060', dark: '#a030ff', celestial: '#ffe27a', destruct: '#ff3030', time: '#40ffc8', awaken: '#c890ff', fusion: '#ffc23a' };
  let dimT = 0, dimK = 0, warpT = 0, dashK = 0;

  function snapshot(f, life = .45) {
    const list = chars[f.i].ghosts, g = list.reduce((a, b) => a.life <= b.life ? a : b);
    g.life = g.max = life; g.rig.visible = true; g.rig.position.copy(f.rig.position); g.rig.quaternion.copy(f.rig.quaternion);
    g.bones.forEach((b, i) => { b.position.copy(g.source[i].position); b.quaternion.copy(g.source[i].quaternion); });
  }
  /* signature particle work for each element */
  function flourish(fx, elem, color, x, y, n = 40) {
    const p = V(x, y, 0), main = ELEM[elem] || color, rand = k => (Math.random() - .5) * k;
    if (elem === 'wind' || elem === 'firewind') for (let i = 0; i < n * 2; i++) { const a = i * .4, r = .45 + i * .006, h = y - .8 + i * .022; fx.spark(x + Math.cos(a) * r, h, Math.sin(a) * r, -Math.sin(a) * 3, .8, Math.cos(a) * 3, i % 3 && elem === 'firewind' ? '#ff6a18' : '#d0fff0', .09, .45); }
    if (elem === 'fire' || elem === 'firewind' || elem === 'destruct') for (let i = 0; i < n; i++) fx.spark(x + rand(.8), y + rand(1.2), rand(.6), rand(1), 1 + Math.random() * 3, rand(1), i % 3 ? main : '#ffd060', .18, .4 + Math.random() * .4, -1);
    if (elem === 'lightning') for (let i = 0; i < 6; i++) fx.lightning(x, y, 0, x + rand(2.2), y + rand(2), rand(.6), .025);
    if (elem === 'shadow' || elem === 'dark' || elem === 'illusion') { fx.dust(x, n / 2, 1, elem === 'illusion' ? '#3a0a28' : '#14081e', y - .5); fx.burst(p, main, n / 2, 2, .14, .5, 0); }
    if (elem === 'celestial' || elem === 'awaken' || elem === 'fusion') for (let i = 0; i < n * 1.5; i++) fx.spark(x + rand(.9), Math.random() * .4, rand(.9), 0, 2 + Math.random() * 4, 0, elem === 'fusion' && i % 2 ? '#3aa0ff' : main, .12, .5 + Math.random() * .5, -1);
    if (elem === 'time') for (let i = 1; i < 4; i++) fx.ring(p, main, i * .9, .3 + i * .15);
    if (elem === 'energy' || elem === 'tech' || elem === 'force') fx.burst(p, main, n, 3.5, .08, .35, 0);
  }

  function onEvent(type, e) {
    const fx = w.fx;
    if (type === 'move') {
      const m = e.m;
      if (m.special) {
        sfx(m.elem, 1); sfx('charge');
        hud.callout(e.f.i, m.name || 'COUNTER'); chars[e.f.i].glow.value = 1;
        flourish(fx, m.elem, e.f.info.color, e.f.x, e.f.y + 1.1, m.ultimate ? 70 : 24);
      } else sfx(/slash|thrust/.test(m.clip) ? 'swing' : 'whoosh', m.heavy ? 1 : .5);
      if (m.ultimate) { slow = .7; fx.flash = .25; fx.ring(V(e.f.x, 1.1, 0), e.f.info.color, 2.4, .7); sfx('ult'); if (m.dim) { dimT = m.dur + .4; dimK = m.dim; } }
    } else if (type === 'hit') {
      const elem = e.m.elem, c = elem ? ELEM[elem] : '#ffd9a0', heavy = e.m.heavy;
      fx.burst(e.pos, c, heavy ? 46 : 20, heavy ? 5 : 3, heavy ? .12 : .08); fx.burst(e.pos, '#ffffff', 5, 2, .09, .14, 0);
      fx.ring(e.pos, c, heavy ? 1.1 : .6, .28); fx.light(e.pos, c, heavy ? 40 : 18);
      fx.shake = Math.max(fx.shake, heavy ? .3 : .12);
      if (heavy) { fx.dust(e.d.x, 14); fx.rocks(e.d.x, e.m.special || e.ko ? 12 : 4); }
      if (elem) flourish(fx, elem, c, e.pos.x, e.pos.y, 14);
      if (e.finisher) { fx.flash = .7; fx.shake = .6; fx.ring(V(e.d.x, .05, 0), c, 4, .8, true); fx.rocks(e.d.x, 30, 4.5); flourish(fx, elem, c, e.d.x, 1, 120); sfx('boom'); }
      sfx(heavy ? 'heavy' : 'punch');
      if (e.counter) hud.note(e.a.i, 'COUNTER HIT');
    } else if (type === 'block') { fx.burst(e.pos, '#9fc8ff', 14, 2.5, .07, .25); fx.ring(e.pos, '#9fc8ff', .5, .22); sfx('block'); }
    else if (type === 'parry' || type === 'counter') { fx.burst(e.pos, '#ffffff', 40, 4, .1, .4, 0); fx.ring(e.pos, '#ffffff', 1.3, .35); fx.flash = .18; sfx('parry'); hud.note(e.d.i, type === 'parry' ? 'PERFECT BLOCK' : 'COUNTERED'); }
    else if (type === 'land') { fx.dust(e.f.x, e.hard ? 22 : 8); if (e.hard) { fx.shake = Math.max(fx.shake, .2); fx.rocks(e.f.x, 5, 2); sfx('thud'); } }
    else if (type === 'jump' || type === 'dodge') { fx.dust(e.f.x, 7, 1); sfx('whoosh', .3); }
    else if (type === 'shot') { sfx('energy'); if (e.p.style === 'wave') fx.dust(e.f.x + e.f.face * .7, 10); }
    else if (type === 'shotEnd') { const p = V(e.s.x, e.s.p.style === 'wave' ? .4 : e.s.y, 0), big = e.s.p.style === 'nova' || e.s.p.big; fx.burst(p, e.s.color, big ? 110 : 45, big ? 6 : 4, .16, .6, 1); fx.ring(p, e.s.color, big ? 3 : 1.4); fx.light(p, e.s.color, big ? 90 : 45); sfx('boom'); }
    else if (type === 'vanish') { snapshot(e.f, e.decoy ? 1.1 : .45); flourish(fx, e.f.move.elem, e.f.info.color, e.x, 1.1, 30); sfx('shadow'); }
    else if (type === 'appear') { flourish(fx, e.f.move.elem, e.f.info.color, e.f.x, 1.1, 30); fx.ring(V(e.f.x, .03, 0), e.f.info.color, 1.4, .35, true); }
    else if (type === 'area') {
      const c = ELEM[e.m.elem], x = e.a.x + (e.z.pull ? e.a.face * e.z.pull : 0);
      fx.ring(V(e.a.x, .05, 0), c, e.z.radius, .45, true); fx.ring(V(e.a.x, 1.1, 0), c, Math.min(2, e.z.radius * .5), .3); fx.light(V(x, 1.2, 0), c, 35);
      flourish(fx, e.m.elem, c, x, 1, 50); fx.shake = Math.max(fx.shake, .3); sfx(e.m.elem); if (e.z.ground) { fx.rocks(e.a.x + e.a.face, 20, 4); for (let k = 1; k < 5; k++) fx.dust(e.a.x + e.a.face * k * .8, 10); }
    } else if (type === 'buff') { hud.note(e.f.i, e.m.name.toUpperCase()); flourish(fx, e.m.elem, e.f.info.color, e.f.x, 1, 90); fx.flash = .35; sfx('awaken'); }
    else if (type === 'slow') { warpT = e.m.slow.time; hud.note(e.o.i, 'SLOWED'); sfx('time'); }
    else if (type === 'vortex') { for (let i = 0; i < 3; i++) { const a = Math.random() * 6.3, r = 1.6; fx.spark(e.x + Math.cos(a) * r, 1.2 + Math.sin(a) * r, 0, -Math.cos(a) * 3, -Math.sin(a) * 3, 0, ELEM.dark, .16, .45); } }
    else if (type === 'beam') { const m = e.m, x = e.f.x + e.f.face * .7; fx.beam(x, e.f.y + 1.3, e.f.face, m.beam.width, m.beam.dual ? ['#ffc23a', '#3aa0ff'] : [e.f.info.color], m.beam.dual); fx.shake = Math.max(fx.shake, .16); fx.light(V(x + e.f.face, 1.3, 0), e.f.info.color, 25); if (Math.random() < .08) sfx(m.elem); }
    else if (type === 'mark') fx.mark(e.x);
    else if (type === 'bolt') { fx.lightning(e.x + (Math.random() - .5), 8, 0, e.x, 0, 0, .09, .3); fx.lightning(e.x, 6, -.2, e.x + .3, 0, .2, .03, .22); const p = V(e.x, .1, 0); fx.burst(p, '#8f7bff', 40, 5, .1, .5); fx.ring(V(e.x, .03, 0), '#8f7bff', 1.6, .4, true); fx.light(V(e.x, 1.2, 0), '#8f7bff', 90); fx.dust(e.x, 10); fx.rocks(e.x, 7); fx.shake = .3; fx.flash = .14; sfx('zap'); }
    else if (type === 'beat') { sfx(/slash|thrust/.test(e.clip) ? 'swing' : 'whoosh'); snapshot(e.f, .25); }
    else if (type === 'cine') { slow = .25; w.fx.flash = .2; }
    else if (type === 'dizzy') hud.note(1 - e.f.i, 'STUNNED');
    else if (type === 'denied') { if (e.f === match.f[0]) hud.deny(); }
  }

  /* what the human is holding right now */
  function playerInput() {
    const f = match.f[0];
    let x = (held.KeyD || held.ArrowRight ? 1 : 0) - (held.KeyA || held.ArrowLeft ? 1 : 0);
    if (!x) x = touch.x;
    if (!x) run = false;
    const out = { x, down: !!(held.KeyS || held.ArrowDown || touch.down), block: !!(held.KeyL || touch.block), run: run || touch.run || !!(held.ShiftLeft || held.ShiftRight), jump: false, press: press.filter(k => k !== 'jump') };
    if (press.includes('jump')) out.press.unshift('jump');
    press = [];
    if (opts.demo) return demoBrain.think(f, match.f[1], match, 1 / 120);
    return out;
  }
  const still = () => ({ x: 0, down: false, block: false, run: false, jump: false, press: [] });

  function endRound(winner, how) {
    phase = 'ko'; pt = 0; result = { winner, how };
    if (winner) winner.wins++;
    hud.banner(how === 'ko' ? (winner.hp === winner.info.hp ? 'PERFECT' : 'K.O.') : winner ? 'TIME UP' : 'DRAW', true);
    sfx(how === 'ko' ? 'ko' : 'gong');
  }

  function simulate(dt) {
    pt += dt;
    if (phase === 'intro') {
      const skip = press.length > 0;
      for (const f of match.f) { f.anim.update(dt); match.place(f); }
      const i = pt < 2 ? 0 : 1;
      if (pt < 4) hud.intro(match.f[i], i);
      if (pt >= 4 || (skip && pt > .25)) { press = []; hud.intro(null); phase = 'announce'; pt = 0; hud.banner(`ROUND ${round}`); sfx('gong'); }
    } else if (phase === 'announce') {
      press = [];
      match.step(dt, [still(), still()]);
      if (pt > 1.2 && pt - dt <= 1.2) { hud.banner('FIGHT!', true); sfx('fight'); }
      if (pt > 1.65) { phase = 'fight'; hud.banner(''); }
    } else if (phase === 'fight') {
      const [a, b] = match.f;
      match.step(dt, [playerInput(), brain.think(b, a, match, dt)]);
      if (!match.cine) clock = Math.max(0, clock - dt);
      if (a.hp <= 0 || b.hp <= 0) endRound(a.hp <= 0 && b.hp <= 0 ? null : a.hp > 0 ? a : b, 'ko');
      else if (clock <= 0 && !match.cine) { const pa = a.hp / a.info.hp, pb = b.hp / b.info.hp; endRound(Math.abs(pa - pb) < .001 ? null : pa > pb ? a : b, 'time'); }
    } else if (phase === 'ko') {
      /* let the knockout play out in slow motion, then celebrate */
      if (pt < 1.4) match.step(dt, [still(), still()]);
      else for (const f of match.f) {
        if (f === result.winner) { if (!f.celebrating) { f.celebrating = true; f.y = 0; f.z = 0; f.anim.play('victory', { fade: .25, loop: false }); hud.banner(`${f.info.name} WINS`); sfx('win'); } f.anim.update(dt); match.place(f); }
        else if (result.winner && result.how === 'time') { f.y = 0; f.anim.play('defeat', { fade: .4, loop: false }); f.anim.update(dt); match.place(f); }
        else { match.animate(f, dt); match.place(f); }
      }
      if (pt > 3.6) {
        const champ = match.f.find(f => f.wins >= rounds);
        for (const f of match.f) f.celebrating = false;
        if (champ) {
          phase = 'over'; const mine = champ === match.f[0];
          api.end({ title: mine ? 'Victory' : 'Defeat', win: mine, delay: .2, text: `${champ.info.name} takes the match ${champ.wins}–${match.f.find(f => f !== champ).wins}. Your best combo: ${match.f[0].best} hits.`,
            buttons: [['Rematch', () => env.restart()], ['Change fighter or difficulty', env.intro], ['Back to Game Zone', env.close]] });
          if (mine) env.record(opts.level);
        } else { round++; hud.banner(''); newRound(false); }
      }
    } else if (phase === 'over') { for (const f of match.f) { f.anim.update(dt); match.place(f); } }
  }

  function updateCamera(dt) {
    const [a, b] = match.f, c = w.camera, aspect = cw / ch;
    c.fov = 34;
    const half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * aspect, sep = Math.abs(a.x - b.x);
    let tx = (a.x + b.x) / 2, td = clamp((sep * (env.touch() && aspect > 1 ? 1.4 : 1) + 1.9) / 2 / half, 4.7, 17), ty = 1.35, ly = env.touch() && aspect > 1 ? .7 : .98, lx = tx, k = 6, dof = 0;
    if (phase === 'intro' && pt < 4) {
      const f = match.f[pt < 2 ? 0 : 1], u = (pt % 2) / 2;
      td = lerp(2.7, 3.2, u) * Math.max(1, .8 / aspect); tx = f.x + f.face * (1.5 - u * .7); ty = 1.25 + u * .2; lx = f.x; ly = 1.15; k = 40; dof = td;
    } else if (match.cine) {
      const d = match.cine.d, at = match.cine.t;
      tx = (match.cine.a.x + d.x) / 2 + Math.sin(at * 1.7) * 1.3 * -match.cine.a.face; td = 3.7 * Math.max(1, .85 / aspect); ty = .9 + at * .35; lx = (match.cine.a.x + d.x) / 2; ly = 1.05; k = 8; dof = td;
    } else if (phase === 'ko') {
      const loser = result.winner === a ? b : a, win = result.winner;
      if (pt < 1.4) { tx = loser.x + loser.face * 1.2; td = Math.max(3.8, td * .72); ly = .8; lx = loser.x; ty = .9; k = 4; dof = td; }
      else if (win) { tx = win.x + win.face * .9; td = 3.4 * Math.max(1, .8 / aspect); ty = 1.3; lx = win.x; ly = 1.05; k = 3; dof = td; }
    }
    const e = 1 - Math.exp(-k * dt);
    cam.x += (tx - cam.x) * e; cam.d += (td - cam.d) * e; cam.y += (ty - cam.y) * e; cam.lx += (lx - cam.lx) * e; cam.ly += (ly - cam.ly) * e;
    const s = w.fx.shake * w.fx.shake * .5;
    c.position.set(cam.x + (Math.random() - .5) * s, cam.y + (Math.random() - .5) * s, cam.d);
    c.lookAt(cam.lx, cam.ly, 0);
    w.sun.position.set(cam.x - 3.5, 6, 4.5); w.sun.target.position.set(cam.x, 0, 0);
    return dof;
  }

  function configure() {
    const q = env.quality();
    if (q !== qualityName) {
      const rigs = match.f.map(f => f.rig); rigs.forEach(r => r.removeFromParent());
      qualityName = q; const stageName = w.stage; w = buildWorld(q, stageName); w.fx.clear(); env.view.prepend(w.renderer.domElement); rigs.forEach(r => w.scene.add(r)); for (const c of chars) for (const g of c.ghosts) w.scene.add(g.rig);
    }
    const max = { high: 1.75, balanced: 1.25, performance: 1 }[qualityName], ratio = Math.min(max, window.devicePixelRatio || 1) * pr;
    w.renderer.setPixelRatio(ratio); w.renderer.setSize(cw, ch, false);
    w.composer?.setPixelRatio(ratio); w.composer?.setSize(cw, ch);
    w.camera.aspect = cw / ch; w.camera.updateProjectionMatrix();
    w.fx.glow.mat.uniforms.scale.value = w.fx.smoke.mat.uniforms.scale.value = ch * ratio / (2 * Math.tan(THREE.MathUtils.degToRad(17)));
    hud.layout(cw, ch);
    resized = false;
  }

  boot();
  return {
    get match() { return match; }, get phase() { return phase; }, get clock() { return clock; }, get info() { return w?.renderer.info; },
    fxStep(dt) { time += dt; wind.time.value = time; w.fx.update(dt, w.camera, match.shots); },
    view(width, height) { cw = env.view.clientWidth || Math.round(width); ch = env.view.clientHeight || Math.round(height); resized = true; return [cw, ch]; },
    update(real) {
      if (!match) return;
      if (slow > 0) slow -= real;
      ts = phase === 'ko' && pt < .9 ? .3 : slow > 0 ? .35 : 1;
      const dt = real * ts;
      time += dt;
      simulate(dt);
      w.fx.update(dt, w.camera, match.shots);
      wind.time.value = time;
      match.f.forEach((f, i) => {
        const c = chars[i], on = f.state === 'attack' && f.move.special;
        c.glow.value += ((on || f.buff ? 1 : f.meter >= 100 ? .3 + Math.sin(time * 6) * .12 : 0) - c.glow.value) * Math.min(1, dt * 6);
        for (const m of c.glows) m.emissiveIntensity = .6 + c.glow.value * 1.8;
        /* cloth and long hair trail behind movement */
        const vx = clamp((f.x - (f.lastX ?? f.x)) / Math.max(dt, 1e-3), -8, 8), vy = clamp((f.y - (f.lastY ?? f.y)) / Math.max(dt, 1e-3), -8, 8); f.lastX = f.x; f.lastY = f.y;
        c.drag.value.lerp(V(0, -vy * .022, -Math.abs(vx) * .04 * Math.sign(vx * f.face)), Math.min(1, dt * 7));
        if (on && Math.random() < dt * 90) { const p = f.bones[Math.random() < .5 ? 'hand_r' : 'hand_l'].getWorldPosition(V(0, 0, 0)); w.fx.spark(p.x, p.y, p.z, (Math.random() - .5), Math.random() * 1.5, (Math.random() - .5), f.info.color, .11, .4, -1); if (f.move.elem === 'lightning' && Math.random() < .3) w.fx.lightning(p.x, p.y, p.z, p.x + (Math.random() - .5), p.y + (Math.random() - .5), p.z, .012, .1); }
        if (f.buff && Math.random() < dt * 60) w.fx.spark(f.x + (Math.random() - .5) * .8, f.y + Math.random() * .6, (Math.random() - .5) * .5, 0, 1.6 + Math.random() * 1.5, 0, f.info.color, .1, .6, -1);
        if (on && f.move.ghost && (f.ghostT = (f.ghostT || 0) - dt) <= 0) { f.ghostT = .09; snapshot(f, .28); }
        for (const g of c.ghosts) { if (g.life <= 0) continue; g.life -= dt; g.material.opacity = Math.max(0, g.life / g.max) * .42; g.rig.visible = g.life > 0; }
        const b = w.blobs[i]; b.position.x = f.x; b.position.z = f.z; b.material.opacity = Math.max(.15, 1 - f.y * .5);
      });
      dimT = Math.max(0, dimT - dt); warpT = Math.max(0, warpT - dt);
      /* braziers and drifting motes */
      for (const b of w.arena.fires) for (let i = 0; i < 2; i++) if (Math.random() < real * 40) w.fx.spark(b.x + (Math.random() - .5) * .3, b.y, b.z + (Math.random() - .5) * .3, (Math.random() - .5) * .25, .5 + Math.random(), 0, Math.random() < .6 ? '#ff5a10' : '#ffb030', .12 + Math.random() * .14, .35 + Math.random() * .5, -.5);
      if (Math.random() < real * 16) w.fx.spark(cam.x + (Math.random() - .5) * 12, Math.random() * 4, -3 + Math.random() * 5, .25, -.1 + Math.random() * .3, 0, w.arena.theme.mote[Math.random() < .5 ? 0 : 1], .035, 4);
      if ((phase === 'fight' || phase === 'announce') && (beat -= real) <= 0) { beat += .25; sfx('music', [this.step = ((this.step || 0) + 1) % 32, ROSTER[match.f[1].id].universe]); }
    },
    draw() {
      if (!match) return;
      const now = performance.now(), gap = now - lastDraw; lastDraw = now;
      /* dynamic resolution on top of the site's Graphics setting */
      if (gap < 120) { frameSum += gap; if (++frames >= 90) { const avg = frameSum / frames; frames = frameSum = 0; const next = avg > 22 ? Math.max(.6, pr * .85) : avg < 17.5 ? Math.min(1, pr * 1.08) : pr; if (Math.abs(next - pr) > .01) { pr = next; resized = true; } } }
      if (resized) configure();
      const dt = Math.min(.05, gap / 1000), dof = updateCamera(dt);
      w.arena.update(time);
      hud.update(match, clock, dt);
      if (w.composer) {
        const u = w.grade.uniforms, moving = match.f.some(f => f.state === 'attack' && f.move.special && f.move.lunge && f.t > f.move.lunge[0] && f.t < f.move.lunge[1]);
        u.time.value = time; u.blur.value = lerp(u.blur.value, moving ? .6 : 0, .35);
        let dash = 0; for (const f of match.f) if ((f.state === 'attack' && f.move.special && f.move.lunge && f.t > f.move.lunge[0] && f.t < f.move.lunge[1]) || f.state === 'dodge' && f.roll) dash += f.face * (f.move?.lunge?.[2] > 10 ? 1 : .5);
        dashK = lerp(dashK, dash, .4); u.dash.value = dashK;
        u.dim.value = lerp(u.dim.value, dimT > 0 ? dimK : 0, .12); u.warp.value = lerp(u.warp.value, warpT > 0 ? Math.min(1, warpT) * .8 : 0, .15); u.flash.value = w.fx.flash * .13; u.heat.value = w.fx.heat;
        const s = match.shots[0]; if (s) { const p = V(s.x, s.y, 0).project(w.camera); u.heatAt.value.set(p.x * .5 + .5, p.y * .5 + .5); }
        if (w.bokeh) { w.bokeh.enabled = dof > 0; if (dof) w.bokeh.uniforms.focus.value = dof; }
        w.composer.render();
      } else w.renderer.render(w.scene, w.camera);
    },
    key(code, down, repeat) {
      if (!down) { held[code] = false; return; }
      if (repeat) return;
      held[code] = true; audio.unlock();
      if (KEYS[code]) press.push(KEYS[code]);
      if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(code)) { const now = performance.now(); if (now - (lastTap[code] || 0) < 260) run = true; lastTap[code] = now; }
    },
    release() { for (const k in held) held[k] = false; Object.assign(touch, { x: 0, down: false, block: false, run: false }); press = []; run = false; hud.release(); },
    destroy() {
      dead = true; audio.hush();
      if (match) for (const f of match.f) { f.anim.mixer.stopAllAction(); f.rig.removeFromParent(); const c = chars[f.i]; c.glow.value = 0; for (const g of c.ghosts) { g.life = 0; g.rig.visible = false; g.rig.removeFromParent(); } }
      env.view.querySelector('.sel')?.remove(); stage?.classList.remove('f3d-land'); w?.renderer.domElement.remove(); hud.destroy();
    },
  };
}

window.Fighter3D = { create, Brain, ROSTER };
