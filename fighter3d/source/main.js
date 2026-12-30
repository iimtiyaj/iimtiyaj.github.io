import { CHARS } from './roster.js';
import { select } from './select.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
/* Apex Duel: a self-contained 3D fighting game that plugs into the Game Zone engine.
   The site calls Fighter3D.create() and then drives view / update / draw / key / release / destroy. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildClips, Animator } from './anim.js';
import { Match, Fighter, Brain, ROSTER } from './sim.js';
import { buildArena, environment } from './world.js';
import { Effects } from './fx.js';
import { audio } from './audio.js';
import { createHud } from './hud.js';

const BASE = new URL('assets/', document.currentScript.src).href;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

/* ---------- characters ---------- */
const LOOK = Object.fromEntries(CHARS.map(c => [c.id, { base: c.female ? 'nyra' : 'kael', hair: c.female ? ['nyra_hair'] : c.hp % 4 ? ['kael_hair'] : ['kael_hair', 'kael_beard'],
  hairColor: c.hairColor, cloth: c.cloth, second: c.accent, trim: c.accent, glow: c.accent, female: c.female, blade: c.blade }]));

/* fight clothing painted and slightly inflated on the body mesh, in bind-pose space */
function costume(material, look, headY, glow) {
  const m = new THREE.MeshPhysicalMaterial({ map: material.map, normalMap: material.normalMap, roughnessMap: material.roughnessMap, roughness: 1, sheen: .25, sheenColor: new THREE.Color('#ff9a70'), clearcoat: .12, clearcoatRoughness: .45 });
  const col = c => ({ value: new THREE.Color(c) });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { cCloth: col(look.cloth), cSecond: col(look.second), cTrim: col(look.trim), cGlow: col(look.glow), uGlow: glow, uS: { value: headY / 1.6 }, uFem: { value: look.female ? 1 : 0 } });
    const regions = `
      uniform float uS, uFem;
      /* returns vec3(cloth type, trim amount, thickness) */
      vec3 wear(vec3 q){
        vec3 p = q / uS; float x = abs(p.x), y = p.y, type = 0., trim = 0., th = 0.;
        float arm = step(.215, x) * step(1.2, y);
        if(uFem < .5){
          if(y < 1.055 && arm < .5){ type = 1.; th = .012 + .02*smoothstep(.95,.55,y)*smoothstep(.2,.32,y); }
          if(y < .27){ type = 2.; th = .012; trim = step(.245,y); }
          if(y > .985 && y < 1.075 && arm < .5){ type = 3.; th = .026; trim = step(abs(y-1.03),.008); }
          if(y >= 1.075 && y < 1.475 && x < .2 && !(p.z > 0. && x < .035 + max(0., y-1.12)*.24)){ type = 3.; th = .014; trim = step(x, .05 + max(0., y-1.12)*.24) * step(0.,p.z) + step(.188, x); }
          if(arm > .5 && x > .5 && x < .775){ type = 2.; th = .008; trim = step(x,.515) + step(.752,x); }
        } else {
          if(y < 1.43 && arm < .5){ type = 1.; th = .007; trim = step(abs(x - .15 + (y-1.0)*.04), .007) * step(y,.95) * step(.3,y); }
          if(y < .42){ type = 2.; th = .016; trim = step(.398,y); }
          if(y > .995 && y < 1.045 && arm < .5){ type = 3.; th = .018; trim = 1.; }
          if(y >= 1.14 && y < 1.45 && x < .2){ type = 3.; th = .012; trim = step(y,1.162) + step(x, .012)*step(0.,p.z); }
          if(arm > .5 && x > .4 && x < .77){ type = 2.; th = .007; trim = step(x,.418); }
        }
        return vec3(type, min(trim,1.), th);
      }`;
    s.vertexShader = 'varying vec3 vBind;\n' + regions + '\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBind = position; transformed += normalize(normal) * wear(position).z * uS;`);
    s.fragmentShader = 'varying vec3 vBind; uniform vec3 cCloth, cSecond, cTrim, cGlow; uniform float uGlow;\n' + regions + '\n' + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 w = wear(vBind);
        float weave = sin(vBind.x*900.)*sin(vBind.y*900.)*.5 + sin((vBind.x+vBind.z)*260.)*sin(vBind.y*190.)*.5;
        if(w.x > .5){
          vec3 c = w.x > 2.5 ? cSecond : w.x > 1.5 ? cCloth*1.6 : cCloth;
          diffuseColor.rgb = c * (1. + weave*.14);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, cTrim, w.y);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if(w.x > .5) roughnessFactor = w.x > 1.5 && w.x < 2.5 ? .42 : .78 + weave*.08;
        roughnessFactor = mix(roughnessFactor, .28, w.y);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, .95, w.y);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += cGlow * (w.y * (.12 + uGlow*3.) + step(1.5,w.x)*(1.-step(2.5,w.x))*uGlow*.8);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        if(w.x > .5) material.clearcoat *= .2;`);
  };
  return m;
}

let assetPromise;
function loadAssets(onProgress) {
  return assetPromise ||= (async () => {
    const loader = new GLTFLoader(), names = ['kael', 'nyra', 'kael_hair', 'kael_beard', 'nyra_hair', 'moves1', 'moves2'];
    let done = 0;
    const list = await Promise.all(names.map(n => loader.loadAsync(BASE + n + '.glb').then(g => { onProgress(++done / (names.length + 1)); return g; })));
    const A = Object.fromEntries(names.map((n, i) => [n, list[i]]));
    const cache = {};
    const make = id => {
      if (cache[id]) return cache[id];
      const look = LOOK[id], model = cloneSkinned(A[look.base].scene), glow = { value: 0 };
      model.updateMatrixWorld(true);
      const bones = {}; model.traverse(o => { if (o.isBone) bones[o.name] = o; });
      const headY = bones.Head.getWorldPosition(V(0, 0, 0)).y;
      let body;
      model.traverse(o => { if (o.isSkinnedMesh) { if (o.material.name.includes('Superhero')) body = o; else if (o.material.name.includes('Hair')) { o.material = o.material.clone(); o.material.color.set(look.hairColor); } o.frustumCulled = false; o.castShadow = true; } });
      body.material = costume(body.material, look, headY, glow);
      for (const h of look.hair) {
        const parts = []; A[h].scene.updateMatrixWorld(true); A[h].scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o); });
        for (const p of parts) {
          const skeleton = new THREE.Skeleton(p.skeleton.bones.map(b => bones[b.name]), p.skeleton.boneInverses);
          const mesh = new THREE.SkinnedMesh(p.geometry, p.material);
          mesh.material = mesh.material.clone(); mesh.material.color.set(look.hairColor); mesh.material.side = THREE.DoubleSide; mesh.material.alphaTest = .4; mesh.material.transparent = false;
          mesh.frustumCulled = false; mesh.castShadow = true;
          body.parent.add(mesh); mesh.bind(skeleton, p.bindMatrix);
        }
      }
      const clips = buildClips(model, [A.moves1, A.moves2]);
      const rig = new THREE.Group(); rig.add(model);
      if (look.blade && bones.hand_r) {
        const sword = new THREE.Mesh(new THREE.BoxGeometry(.06, look.blade, .015), new THREE.MeshStandardMaterial({ color: '#d8e0ea', metalness: .9, roughness: .25 }));
        sword.geometry.translate(0, look.blade / 2, 0); sword.castShadow = true;
        model.updateMatrixWorld(true); sword.scale.setScalar(1 / bones.hand_r.getWorldScale(V(0, 0, 0)).x); sword.rotation.x = Math.PI / 2; bones.hand_r.add(sword);
      }
      return cache[id] = { rig, model, clips, glow };
    };
    onProgress(1);
    return make;
  })().catch(e => { assetPromise = null; throw e; });
}

/* ---------- renderer, arena and post-processing (built once, reused) ---------- */
const Grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, blur: { value: 0 }, heat: { value: 0 }, flash: { value: 0 }, heatAt: { value: new THREE.Vector2(.5, .5) } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, blur, heat, flash; uniform vec2 heatAt; varying vec2 u;
    void main(){
      vec2 p = u;
      float h = heat * exp(-dot(u-heatAt,u-heatAt)*40.);
      p += vec2(sin(u.y*90.+time*22.), cos(u.x*80.+time*19.)) * .006 * h;
      vec3 c = texture2D(tDiffuse,p).rgb;
      if(blur > .01){ vec2 d = (p-.5)*blur*.045; for(int i=1;i<7;i++) c += texture2D(tDiffuse, p - d*float(i)/6.).rgb; c /= 7.; }
      float l = dot(c, vec3(.299,.587,.114));
      c = mix(c * vec3(.94,.98,1.08), c * vec3(1.06,1.0,.93), smoothstep(.15,.7,l));
      c = mix(vec3(l), c, 1.08); c = (c-.5)*1.05+.5;
      c *= 1. - dot(u-.5,u-.5)*.55;
      c += vec3(1.,.92,.8)*flash;
      gl_FragColor = vec4(c,1.);
    }`,
};

let world;
function buildWorld(quality) {
  if (world?.quality === quality) return world;
  if (world) { world.arena.dispose(); world.fx.dispose(); world.env.dispose(); world.composer?.dispose(); world.renderer.dispose(); world.renderer.forceContextLoss(); world.renderer.domElement.remove(); }
  const canvas = document.createElement('canvas');
  canvas.className = 'f3d-gl';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'performance', powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const env = environment(renderer); scene.environment = env; scene.environmentIntensity = .75;
  const camera = new THREE.PerspectiveCamera(34, 1.6, .1, 200);
  scene.add(new THREE.HemisphereLight('#8a7cc8', '#3a2418', .8));
  const sun = new THREE.DirectionalLight('#ffd2a8', 2.7); sun.position.set(-3.5, 6, 4.5); sun.castShadow = true;
  const s = quality === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(s, s); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -2.5, near: 1, far: 16 });
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#6fa0ff', 2.2); rim.position.set(4, 3.5, -5); scene.add(rim);
  const front = new THREE.DirectionalLight('#fff0e4', .7); front.position.set(1, 2, 7); scene.add(front);
  const arena = buildArena(scene, quality), fx = new Effects(scene, quality);
  let composer, bokeh, bloom, grade;
  if (quality !== 'performance') {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 2 }));
    composer.addPass(new RenderPass(scene, camera));
    if (quality === 'high') { bokeh = new BokehPass(scene, camera, { focus: 3, aperture: .0018, maxblur: .006 }); bokeh.enabled = false; composer.addPass(bokeh); }
    bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .3, .4, 1.05); composer.addPass(bloom);
    composer.addPass(new OutputPass());
    grade = new ShaderPass(Grade); composer.addPass(grade);
  }
  return world = { quality, renderer, scene, camera, sun, arena, fx, env, composer, bokeh, bloom, grade };
}

function portraits(w, chars) {
  const { renderer, scene } = w, cam = new THREE.PerspectiveCamera(24, 1, .1, 30), out = {};
  renderer.setPixelRatio(1); renderer.setSize(160, 160, false);
  const tone = renderer.toneMapping;
  for (const [id, c] of Object.entries(chars)) {
    const a = new Animator(c.model, c.clips); a.play('guard', { fade: 0 }); a.update(0);
    scene.add(c.rig); c.rig.position.set(0, 0, 0); c.rig.rotation.y = .5; c.rig.updateMatrixWorld(true);
    const head = c.rig.getObjectByName('Head').getWorldPosition(V(0, 0, 0));
    cam.position.set(head.x + .12, head.y + .06, head.z + 1.15); cam.lookAt(head.x, head.y + .02, head.z);
    renderer.render(scene, cam);
    const cv = Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
    cv.getContext('2d').drawImage(renderer.domElement, 0, 0, 160, 160);
    out[id] = cv; scene.remove(c.rig); a.mixer.stopAllAction();
  }
  renderer.toneMapping = tone;
  return out;
}

/* ---------- one match ---------- */
const KEYS = { KeyJ: 'lp', KeyK: 'hp', KeyU: 'lk', KeyI: 'hk', KeyO: 'sp', KeyH: 'ult', Space: 'dodge', KeyW: 'jump', ArrowUp: 'jump' };

function create(api, opts, env) {
  let playerId, cpuId;
  const rounds = +opts.rounds || 2, held = {}, lastTap = {}, touch = { x: 0, down: false, block: false, run: false };
  let press = [], run = false, dead = false, w, match, hud, brain, demoBrain, chars;
  let phase = 'loading', pt = 0, clock = 60, round = 1, time = 0, ts = 1, slow = 0, cw = 800, ch = 500, resized = true, qualityName = '', result = null;
  let pr = 1, frames = 0, frameSum = 0, lastDraw = 0, beat = 0;
  const cam = { x: 0, y: 1.25, d: 7, lx: 0, ly: 1 };

  hud = createHud(env, { press: k => { press.push(k); audio.unlock(); }, touch, restart: env.restart, pause: env.pause });
  const sfx = (n, v) => { if (env.soundOn()) audio.play(n, v); };

  async function boot() {
    try {
      const assets = await loadAssets(p => !dead && hud.loading(p));
      if (dead) return;
      const pick = opts.demo ? ['bram', 'seren'] : await select(env, assets, Animator, (() => { try { return localStorage.getItem('duel.pick'); } catch { return null; } })());
      if (dead) return;
      [playerId, cpuId] = pick; try { localStorage.setItem('duel.pick', playerId); } catch {}
      chars = { [playerId]: assets(playerId), [cpuId]: assets(cpuId) }; qualityName = env.quality(); w = buildWorld(qualityName); w.fx.clear();
      env.view.prepend(w.renderer.domElement);
      const faces = portraits(w, chars);
      const fighters = [playerId, cpuId].map(id => {
        const c = chars[id]; w.scene.add(c.rig);
        return new Fighter(id, c.rig, new Animator(c.model, c.clips));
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
    if (first) match.f.forEach(f => f.anim.play(f === match.f[0] ? 'Chest_Open' : 'Idle_FoldArms_Loop', { fade: 0, loop: f !== match.f[0] }));
    else hud.banner(round >= rounds * 2 - 1 ? 'FINAL ROUND' : `ROUND ${round}`);
    if (!first) sfx('gong');
  }

  function onEvent(type, e) {
    const fx = w.fx;
    if (type === 'move') {
      sfx(e.m.special ? 'charge' : 'whoosh', e.m.heavy ? 1 : .5);
      if (e.m.special) { hud.callout(e.f === match.f[0] ? 0 : 1, e.m.ultimate ? e.f.info.un : e.f.info.sn); chars[e.f.id].glow.value = 1; }
      if (e.m.ultimate) { slow = .7; fx.flash = .25; fx.ring(V(e.f.x, 1.1, 0), e.f.info.color, 2.4, .7); sfx('ult'); }
    } else if (type === 'hit') {
      const c = e.m.electric ? '#6fdcff' : e.m.fire || e.m.special ? e.a.info.color : '#ffd9a0', heavy = e.m.heavy;
      fx.burst(e.pos, c, heavy ? 46 : 20, heavy ? 5 : 3, heavy ? .12 : .08); fx.burst(e.pos, '#ffffff', 5, 2, .09, .14, 0);
      fx.ring(e.pos, c, heavy ? 1.1 : .6, .28); fx.light(e.pos, c, heavy ? 40 : 18);
      fx.shake = Math.max(fx.shake, heavy ? .3 : .12);
      if (heavy) { fx.dust(e.d.x, 14); fx.rocks(e.d.x, e.m.special || e.ko ? 12 : 4); }
      if (e.m.electric) for (let i = 0; i < 3; i++) fx.lightning(e.pos.x, e.pos.y, e.pos.z, e.pos.x + (Math.random() - .5) * 1.6, e.pos.y + (Math.random() - .5) * 1.6, e.pos.z, .025);
      if (e.finisher) { fx.flash = .7; fx.shake = .6; fx.ring(V(e.d.x, .05, 0), '#ff7a1a', 4, .8, true); fx.rocks(e.d.x, 30, 4.5); for (let i = 0; i < 200; i++) fx.spark(e.d.x + (Math.random() - .5) * .7, Math.random() * .3, (Math.random() - .5) * .7, (Math.random() - .5), 2 + Math.random() * 6, (Math.random() - .5), i % 3 ? '#ff5a10' : '#ffc040', .25, .5 + Math.random() * .6, -1); sfx('boom'); }
      sfx(heavy ? 'heavy' : 'punch');
      if (e.counter) hud.note(e.a === match.f[0] ? 0 : 1, 'COUNTER');
    } else if (type === 'block') { fx.burst(e.pos, '#9fc8ff', 14, 2.5, .07, .25); fx.ring(e.pos, '#9fc8ff', .5, .22); sfx('block'); }
    else if (type === 'parry') { fx.burst(e.pos, '#ffffff', 40, 4, .1, .4, 0); fx.ring(e.pos, '#ffffff', 1.3, .35); fx.flash = .18; sfx('parry'); hud.note(e.d === match.f[0] ? 0 : 1, 'PERFECT BLOCK'); }
    else if (type === 'land') { fx.dust(e.f.x, e.hard ? 22 : 8); if (e.hard) { fx.shake = Math.max(fx.shake, .2); fx.rocks(e.f.x, 5, 2); sfx('thud'); } }
    else if (type === 'jump' || type === 'dodge') { fx.dust(e.f.x, 7, 1); sfx('whoosh', .3); }
    else if (type === 'shot') sfx('fire');
    else if (type === 'shotEnd') { const p = V(e.s.x, e.s.y, 0); fx.burst(p, '#ff6a1a', 50, 4, .16, .6, 1); fx.ring(p, '#ff8a2a', 1.4); fx.light(p, '#ff6a1a', 50); sfx('boom'); }
    else if (type === 'mark') fx.mark(e.x);
    else if (type === 'bolt') { fx.lightning(e.x + (Math.random() - .5), 8, 0, e.x, 0, 0, .09, .3); fx.lightning(e.x, 6, -.2, e.x + .3, 0, .2, .03, .22); const p = V(e.x, .1, 0); fx.burst(p, '#6fdcff', 40, 5, .1, .5); fx.ring(V(e.x, .03, 0), '#6fdcff', 1.6, .4, true); fx.light(V(e.x, 1.2, 0), '#6fdcff', 90); fx.dust(e.x, 10); fx.rocks(e.x, 7); fx.shake = .3; fx.flash = .14; sfx('zap'); }
    else if (type === 'cine') { slow = .25; w.fx.flash = .2; }
    else if (type === 'dizzy') hud.note(e.f === match.f[0] ? 1 : 0, 'STUNNED');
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
        if (f === result.winner) { if (!f.celebrating) { f.celebrating = true; f.y = 0; f.anim.play(f === match.f[0] ? 'Chest_Open' : 'Yes', { fade: .25, loop: false }); hud.banner(`${f.info.name} WINS`); sfx('win'); } f.anim.update(dt); match.place(f); }
        else { if (result.winner && result.how === 'time' && !f.celebrating) f.anim.play('crouch', { fade: .4 }); match.animate(f, dt); match.place(f); }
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
    let tx = (a.x + b.x) / 2, td = clamp((sep + 1.9) / 2 / half, 4.7, 17), ty = 1.35, ly = env.touch() && aspect > 1 ? .7 : .98, lx = tx, k = 6, dof = 0;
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
      qualityName = q; w = buildWorld(q); w.fx.clear(); env.view.prepend(w.renderer.domElement); rigs.forEach(r => w.scene.add(r));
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
    view(width, height) { cw = Math.round(width); ch = Math.round(height); resized = true; return [cw, ch]; },
    update(real) {
      if (!match) return;
      if (slow > 0) slow -= real;
      ts = phase === 'ko' && pt < .9 ? .3 : slow > 0 ? .35 : 1;
      const dt = real * ts;
      time += dt;
      simulate(dt);
      w.fx.update(dt, w.camera, match.shots);
      for (const f of match.f) {
        const g = chars[f.id].glow, on = f.state === 'attack' && f.move.special;
        g.value += ((on ? 1 : f.meter >= 100 ? .22 + Math.sin(time * 6) * .1 : 0) - g.value) * Math.min(1, dt * 6);
        if (on && Math.random() < dt * 90) { const p = f.bones[Math.random() < .5 ? 'hand_r' : 'hand_l'].getWorldPosition(V(0, 0, 0)); w.fx.spark(p.x, p.y, p.z, (Math.random() - .5), Math.random() * 1.5, (Math.random() - .5), f.info.color, .11, .4, -1); if (f.id === 'nyra' && Math.random() < .3) w.fx.lightning(p.x, p.y, p.z, p.x + (Math.random() - .5), p.y + (Math.random() - .5), p.z, .012, .1); }
      }
      /* braziers and drifting embers */
      for (const b of w.arena.fires) for (let i = 0; i < 2; i++) if (Math.random() < real * 40) w.fx.spark(b.x + (Math.random() - .5) * .3, b.y, b.z + (Math.random() - .5) * .3, (Math.random() - .5) * .25, .5 + Math.random(), 0, Math.random() < .6 ? '#ff5a10' : '#ffb030', .12 + Math.random() * .14, .35 + Math.random() * .5, -.5);
      if (Math.random() < real * 14) w.fx.spark(cam.x + (Math.random() - .5) * 12, Math.random() * 4, -3 + Math.random() * 5, .35, -.12 + Math.random() * .3, 0, Math.random() < .5 ? '#ff9ab0' : '#ffa050', .035, 4);
      if ((phase === 'fight' || phase === 'announce') && (beat -= real) <= 0) { beat += .5; sfx('drum', (this.step = (this.step || 0) + 1) % 8); }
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
        u.time.value = time; u.blur.value = lerp(u.blur.value, moving ? 1 : 0, .35); u.flash.value = w.fx.flash * .22; u.heat.value = w.fx.heat;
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
      if (match) for (const f of match.f) { f.anim.mixer.stopAllAction(); f.rig.removeFromParent(); chars[f.id].glow.value = 0; }
      env.view.querySelector('.sel')?.remove(); w?.renderer.domElement.remove(); hud.destroy();
    },
  };
}

window.Fighter3D = { create, Brain };
