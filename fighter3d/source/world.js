/* The arena: a temple courtyard on a mountain summit at dusk. All textures are generated here. */
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let seed = 7;
const rnd = (a = 1, b) => { seed = seed * 16807 % 2147483647; const u = seed / 2147483647; return b === undefined ? u * a : a + u * (b - a); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function noise(size, cell, oct) {
  const out = new Float32Array(size * size);
  let amp = .5;
  for (let o = 0; o < oct; o++, cell /= 2, amp /= 2) {
    const n = Math.max(1, Math.round(size / cell)), g = Array.from({ length: n * n }, () => rnd());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * n, fy = y / size * n, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const p = (i, j) => g[(j % n) * n + (i % n)];
      out[y * size + x] += amp * ((p(ix, iy) * (1 - sx) + p(ix + 1, iy) * sx) * (1 - sy) + (p(ix, iy + 1) * (1 - sx) + p(ix + 1, iy + 1) * sx) * sy);
    }
  }
  return out;
}

/* colour, normal and roughness maps from one height field */
export function surface({ size = 512, color, height, rough, strength = 2, repeat = [1, 1] }) {
  const make = () => Object.assign(document.createElement('canvas'), { width: size, height: size });
  const c = make(), n = make(), r = make();
  const ci = new ImageData(size, size), ni = new ImageData(size, size), ri = new ImageData(size, size);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x, y, y * size + x);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = i * 4, at = (u, v) => h[((v + size) % size) * size + (u + size) % size];
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1);
    ni.data.set([(dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], o);
    ci.data.set([...color(x, y, i, h[i]), 255], o);
    const q = rough(x, y, i, h[i]) * 255; ri.data.set([q, q, q, 255], o);
  }
  c.getContext('2d').putImageData(ci, 0, 0); n.getContext('2d').putImageData(ni, 0, 0); r.getContext('2d').putImageData(ri, 0, 0);
  return [c, n, r].map((cv, k) => {
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
    if (!k) t.colorSpace = THREE.SRGBColorSpace; return t;
  });
}

/* one look per universe */
export const THEMES = {
  valley: { low: [.35, .55, .5], mid: [.07, .16, .2], top: [.008, .015, .05], sun: [.7, .85, 1.0], dir: [-.45, .3, -1], cloud: [.18, .34, .34], stars: 1,
    fog: '#14282c', density: .021, key: '#cfe0ff', keyI: 2.5, rim: '#48e0c0', hemi: ['#5a80a0', '#1c2418'], floor: [96, 96, 88], metal: '#8a7a50', water: [.01, .035, .045], mote: ['#9affc0', '#60d8b0'] },
  colosseum: { low: [1.1, .55, .24], mid: [.4, .17, .24], top: [.03, .05, .15], sun: [1.0, .65, .35], dir: [.45, .14, -1], cloud: [1.1, .5, .3], stars: .4,
    fog: '#4a2a2c', density: .014, key: '#ffd2a0', keyI: 2.8, rim: '#6fa0ff', hemi: ['#a08ac0', '#3a2414'], floor: [128, 108, 90], metal: '#b98a3e', water: null, mote: ['#ffc070', '#ff9050'] },
  celestial: { low: [.085, .04, .19], mid: [.022, .014, .07], top: [.004, .004, .02], sun: [1.0, .85, .6], dir: [.1, .35, -1], cloud: [.17, .075, .3], stars: 1.6,
    fog: '#170f33', density: .012, key: '#e8e0ff', keyI: 2.4, rim: '#ffc860', hemi: ['#8070d0', '#201840'], floor: [116, 112, 148], metal: '#d8c078', water: null, mote: ['#c0a0ff', '#ffe0a0'] },
};

function skyMaterial(th) {
  const v = a => ({ value: new THREE.Vector3(...a) });
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time: { value: 0 }, cLow: v(th.low), cMid: v(th.mid), cTop: v(th.top), cSun: v(th.sun), sunDir: v(th.dir), cCloud: v(th.cloud), stars: { value: th.stars } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform float time, stars; uniform vec3 cLow, cMid, cTop, cSun, sunDir, cCloud; varying vec3 d;
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+1.),f.x), f.y); }
    float fbm(vec2 p){ float a=0., w=.5; for(int i=0;i<5;i++){ a+=w*n(p); p*=2.03; w*=.5; } return a; }
    void main(){
      float y = d.y;
      vec3 c = mix(cLow, cMid, smoothstep(-.02,.2,y));
      c = mix(c, cTop, smoothstep(.15,.65,y));
      float s = max(dot(d,normalize(sunDir)),0.);
      c += cSun*pow(s,24.)*.8 + cSun*6.*smoothstep(.9992,.9996,s);
      vec2 uv = d.xz/(abs(y)+.16);
      float cl = smoothstep(.48,.78, fbm(uv*1.3+vec2(time*.012,0.)));
      c = mix(c, mix(cMid*.6, cCloud, pow(s,3.)*.7+.3), cl*smoothstep(.0,.12,y)*(1.-smoothstep(.35,.6,y))*.8);
      vec2 st = floor(d.xy*420./(1.+abs(d.z)));
      c += step(.997,h(st))*smoothstep(.2,.6,y)*vec3(.8)*stars;
      gl_FragColor = vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

/* image-based lighting from a small HDR studio that matches the sky */
export function environment(renderer, name = 'colosseum') {
  const th = THEMES[name], s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), skyMaterial(th)));
  const panel = (color, k, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 1, 0); s.add(m);
  };
  panel(th.key, 6, -9, 5, 3, 6, 4); panel(th.rim, 3.5, 10, 4, -2, 5, 6); panel('#fff0dc', 2.5, 0, 9, 8, 8, 4);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 24), new THREE.MeshBasicMaterial({ color: '#2a2228' }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1; s.add(floor);
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, .02);
  p.dispose(); return rt.texture;
}

export function buildArena(scene, quality, name = 'colosseum') {
  seed = 7;
  const th = THEMES[name];
  const high = quality === 'high', low = quality === 'performance';
  const root = new THREE.Group(); scene.add(root);
  const updaters = [], add = (m, cast, receive) => { m.castShadow = !!cast; m.receiveShadow = !!receive; root.add(m); return m; };
  const size = low ? 256 : 512;

  const sky = add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), skyMaterial(th)));
  updaters.push(t => sky.material.uniforms.time.value = t);
  scene.fog = new THREE.FogExp2(th.fog, th.density);

  /* stone floor with bevelled tiles */
  const grain = noise(size, size / 8, 5), stain = noise(size, size / 2, 4), T = size / 4;
  const edge = (x, y) => { const row = y / T | 0, u = (x + (row % 2) * T / 2) % T, v = y % T; return Math.min(u, T - u, v, T - v); };
  const [sc, sn, sr] = surface({
    size, strength: 3, repeat: [3, 1.5],
    height: (x, y, i) => Math.min(1, edge(x, y) / (size / 100)) * .9 + grain[i] * .9 + stain[i] * .2,
    color: (x, y, i) => { const g = edge(x, y) < 1.5 ? .35 : 1, k = (.55 + grain[i] * .55 + stain[i] * .35) * g; return th.floor.map(n => n * k); },
    rough: (x, y, i) => Math.min(1, Math.max(.12, .25 + (stain[i] - .35) * 1.7 + grain[i] * .2)),
  });
  const stone = new THREE.MeshStandardMaterial({ map: sc, normalMap: sn, roughnessMap: sr, metalness: .06, envMapIntensity: .9 });
  const floor = add(new THREE.Mesh(new THREE.BoxGeometry(12.4, .6, 6.4), stone), false, true); floor.position.y = -.3;
  const gold = new THREE.MeshPhysicalMaterial({ color: th.metal, metalness: 1, roughness: .32, clearcoat: .4 });
  for (const [w, d, x, z] of [[12.6, .14, 0, 3.22], [12.6, .14, 0, -3.22], [.14, 6.6, 6.26, 0], [.14, 6.6, -6.26, 0]]) { const e = add(new THREE.Mesh(new THREE.BoxGeometry(w, .1, d), gold), false, true); e.position.set(x, -.04, z); }
  /* inlaid ring at the centre */
  for (const [r, w] of [[1.7, .05], [1.45, .02]]) { const ring = add(new THREE.Mesh(new THREE.RingGeometry(r - w, r, 72), gold), false, true); ring.rotation.x = -Math.PI / 2; ring.position.y = .004; }

  const fires = [];
  const dark = new THREE.MeshStandardMaterial({ color: '#231a20', roughness: .75 });
  const box = (w, h, d, mat, x, y, z, cast = true) => { const m = add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), cast, true); m.position.set(x, y, z); return m; };
  if (name === 'valley') {
    /* still water around the platform, with real planar reflections on high */
    if (high) {
      const mirror = new Reflector(new THREE.PlaneGeometry(80, 60), { textureWidth: 768, textureHeight: 768, color: '#6a5a6a' });
      mirror.rotation.x = -Math.PI / 2; mirror.position.set(0, -.56, -8); root.add(mirror);
      updaters.dispose = () => mirror.dispose();
    }
    const water = new THREE.ShaderMaterial({
      transparent: true, fog: false, uniforms: { time: { value: 0 }, alpha: { value: high ? .45 : .97 } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w=p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }',
      fragmentShader: `uniform float time, alpha; varying vec3 w;
        void main(){
          float a = sin(w.x*2.3+time*1.4+sin(w.z*1.7))*sin(w.z*3.1-time);
          float r = length(w.xz*vec2(.62,1.)); float ring = sin(r*9.-time*3.)*exp(-abs(r-5.)*.5);
          float far = clamp((-w.z-4.)/26.,0.,1.);
          vec3 c = mix(vec3(.01,.035,.045), vec3(.08,.22,.22), far);
          c += vec3(.2,.45,.4)*smoothstep(.55,1.,a+ring*.4)*(.2+far*.5);
          gl_FragColor = vec4(c,alpha);
          #include <colorspace_fragment>
        }`,
    });
    const pool = add(new THREE.Mesh(new THREE.PlaneGeometry(80, 60), water)); pool.rotation.x = -Math.PI / 2; pool.position.set(0, -.54, -8);
    updaters.push(t => water.uniforms.time.value = t);

    /* mountain ranges */
    [[-30, 7, '#0b1a20'], [-42, 12, '#14303a'], [-56, 18, '#2a5054']].forEach(([z, amp, col], k) => {
      const g = new THREE.PlaneGeometry(150, amp * 2, 120, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const x = p.getX(i) * .11 + k * 17; p.setY(i, amp * (.18 + .55 * Math.abs(Math.sin(x * .7)) * Math.abs(Math.sin(x * .23 + 1)) + .14 * Math.abs(Math.sin(x * 2.3)) + .04 * rnd())); } else p.setY(i, -2);
      const m = add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, fog: false }))); m.position.z = z;
    });

    /* wooden gate, pagodas and lantern pillars */
    const wood = surface({
      size: 256, strength: 2, repeat: [1, 3],
      height: (x, y) => Math.sin(x * .24 + Math.sin(y * .03) * 3) * .25 + rnd(.15),
      color: (x, y, i, h) => { const k = .8 + h; return [58 * k, 40 * k, 30 * k]; },
      rough: () => .42,
    });
    const lacquer = new THREE.MeshPhysicalMaterial({ map: wood[0], normalMap: wood[1], roughness: .4, clearcoat: .8, clearcoatRoughness: .25 });
    for (const x of [-2.9, 2.9]) { const p = add(new THREE.Mesh(new THREE.CylinderGeometry(.2, .26, 4.4, 20), lacquer), true, true); p.position.set(x, 1.6, -4.6); box(.7, .35, .7, dark, x, -.4, -4.6); }
    box(7.6, .24, .34, lacquer, 0, 3.15, -4.6); box(8.4, .3, .5, lacquer, 0, 3.85, -4.6); box(8.9, .14, .66, dark, 0, 4.06, -4.6);
    box(.5, .55, .2, gold, 0, 3.48, -4.6);
    const roof = new THREE.ConeGeometry(1, .5, 4, 1); roof.rotateY(Math.PI / 4);
    for (const [x, z, s] of [[-9.5, -10, 1.15], [10, -12, 1], [15, -20, 1.5], [-16, -22, 1.4]]) {
      for (let f = 0; f < 4; f++) {
        const w = (2.6 - f * .45) * s;
        box(w, 1.0 * s, w, dark, x, (.2 + f * 1.35) * s, z, false);
        const r = add(new THREE.Mesh(roof, lacquer)); r.scale.set(w * 1.25, 1.1 * s, w * 1.25); r.position.set(x, (.95 + f * 1.35) * s, z);
        const win = box(w * .5, .3 * s, .02, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb45a').multiplyScalar(1.8) }), x, (.2 + f * 1.35) * s, z + w / 2 + .02, false); win.visible = f < 3;
      }
      box(3.4 * s, 1.2, 3.4 * s, stone, x, -.5, z, false);
    }
    /* braziers */
    for (const x of [-5.6, 5.6]) for (const z of [-2.7]) {
      const post = add(new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, 1.05, 12), stone), true, true); post.position.set(x, .52, z);
      const bowl = add(new THREE.Mesh(new THREE.CylinderGeometry(.34, .18, .24, 16, 1, true), gold), true, true); bowl.position.set(x, 1.15, z);
      const light = new THREE.PointLight('#ff8a3c', 14, 9, 2); light.position.set(x, 1.6, z + .2); root.add(light);
      fires.push({ x, y: 1.28, z, light });
    }
    updaters.push(t => fires.forEach((f, i) => f.light.intensity = 13 + Math.sin(t * 13 + i * 3) * 2 + Math.sin(t * 29 + i) * 1.2));

    /* banners that move in the wind */
    const flags = [];
    for (const [x, col] of [[-4.6, '#1c4a3a'], [4.6, '#24304a'], [-7.4, '#24304a'], [7.4, '#1c4a3a']]) {
      const g = new THREE.PlaneGeometry(.85, 2.1, 10, 16), m = new THREE.MeshStandardMaterial({ color: col, roughness: .82, side: THREE.DoubleSide });
      const time = { value: 0 };
      m.onBeforeCompile = s => {
        s.uniforms.time = time;
        s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float k = (1.05 - position.y)/2.1; transformed.z += sin(position.y*3.2 - time*3.4 + position.x*2.)*.17*k; transformed.x += sin(time*1.7+position.y*2.)*.05*k;`);
      };
      const flag = add(new THREE.Mesh(g, m), true); flag.position.set(x, 2.15, -4); flags.push(time);
      const emblem = add(new THREE.Mesh(new THREE.TorusGeometry(.2, .025, 8, 28), gold)); emblem.position.set(x, 2.75, -3.93);
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 3.9, 8), dark), true); pole.position.set(x - .48, 1.35, -4);
      box(1.05, .05, .05, gold, x, 3.24, -4, false);
    }
    updaters.push(t => flags.forEach((u, i) => u.value = t + i * 1.7));

    /* balustrade behind the ring and loose rocks, each merged to one draw call */
    const rails = [];
    for (let x = -6; x <= 6.01; x += .8) { const b = new THREE.BoxGeometry(.14, .55, .14); b.translate(x, .27, -3.05); rails.push(b); }
    for (const y of [.5, .3]) { const b = new THREE.BoxGeometry(12.2, .07, .08); b.translate(0, y, -3.05); rails.push(b); }
    add(new THREE.Mesh(mergeGeometries(rails), dark), true, true);
    const rocks = [];
    for (let i = 0; i < 40; i++) {
      const r = new THREE.DodecahedronGeometry(rnd(.2, .7), 0), s = i % 2 ? 1 : -1;
      r.scale(1, rnd(.4, .9), 1); r.translate(s * rnd(6.8, 13), -.55, rnd(-9, 2)); rocks.push(r);
    }
    add(new THREE.Mesh(mergeGeometries(rocks), new THREE.MeshStandardMaterial({ color: '#463641', roughness: .95, flatShading: true })), false, true);

    /* cedar trees and a bamboo grove */
    const petals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.14, 0), new THREE.MeshStandardMaterial({ color: '#2f6a48', roughness: .8, emissive: '#06180f' }), 520);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = V(1, 1, 1);
    [[-8.2, -5.5], [8.4, -6]].forEach(([x, z], k) => {
      const trunk = new THREE.CatmullRomCurve3([V(x, -.6, z), V(x + (k ? -.3 : .3), 1.2, z), V(x + (k ? .2 : -.2), 2.6, z + .2)]);
      add(new THREE.Mesh(new THREE.TubeGeometry(trunk, 12, .18, 8), dark), true);
      for (let i = 0; i < 260; i++) {
        const a = rnd(Math.PI * 2), r = Math.sqrt(rnd()) * 1.7;
        q.setFromEuler(new THREE.Euler(rnd(6), rnd(6), rnd(6)));
        petals.setMatrixAt(k * 260 + i, m4.compose(V(x + Math.cos(a) * r, 2.8 + rnd(-.6, .7) * (1.8 - r * .5), z + Math.sin(a) * r * .7), q, one.setScalar(rnd(.5, 1.2))));
      }
    });
    add(petals);

    const stems = [];
    for (let i = 0; i < 70; i++) {
      const x = (i % 2 ? 1 : -1) * rnd(6.8, 13), z = rnd(-12, -3.5), ht = rnd(4, 8);
      const g = new THREE.CylinderGeometry(.05, .08, ht, 6); g.translate(x, ht / 2 - .6, z); stems.push(g);
      for (let k = 1; k < ht; k += .9) { const j = new THREE.TorusGeometry(.075, .014, 4, 8); j.rotateX(Math.PI / 2); j.translate(x, k - .6, z); stems.push(j); }
    }
    add(new THREE.Mesh(mergeGeometries(stems), new THREE.MeshStandardMaterial({ color: '#4a6a3c', roughness: .6 })), false, true);
    /* light shafts (additive cards, a stand-in for true volumetrics) */
    if (!low) {
      const shaft = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { time: { value: 0 } },
        vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float time; varying vec2 u; void main(){ float a = sin(u.x*3.14159); a*=a*smoothstep(0.,.5,u.y)*(1.-smoothstep(.75,1.,u.y)); a*=.75+.25*sin(u.x*17.+time*.6); gl_FragColor=vec4(vec3(1.,.6,.35)*a*.11,1.); }',
      });
      for (const [x, w] of [[-1, 1.6], [2.2, .9], [4.6, 2.1]]) { const p = add(new THREE.Mesh(new THREE.PlaneGeometry(w, 13), shaft)); p.position.set(x, 4, -6.5); p.rotation.z = -.55; }
      updaters.push(t => shaft.uniforms.time.value = t);
    }

  } else if (name === 'colosseum') {
    /* braziers */
    for (const x of [-5.6, 5.6]) for (const z of [-2.7]) {
      const post = add(new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, 1.05, 12), stone), true, true); post.position.set(x, .52, z);
      const bowl = add(new THREE.Mesh(new THREE.CylinderGeometry(.34, .18, .24, 16, 1, true), gold), true, true); bowl.position.set(x, 1.15, z);
      const light = new THREE.PointLight('#ff8a3c', 14, 9, 2); light.position.set(x, 1.6, z + .2); root.add(light);
      fires.push({ x, y: 1.28, z, light });
    }
    updaters.push(t => fires.forEach((f, i) => f.light.intensity = 13 + Math.sin(t * 13 + i * 3) * 2 + Math.sin(t * 29 + i) * 1.2));

    /* banners that move in the wind */
    const flags = [];
    for (const [x, col] of [[-4.6, '#7a1f2b'], [4.6, '#1f3a6b'], [-7.4, '#1f3a6b'], [7.4, '#7a1f2b']]) {
      const g = new THREE.PlaneGeometry(.85, 2.1, 10, 16), m = new THREE.MeshStandardMaterial({ color: col, roughness: .82, side: THREE.DoubleSide });
      const time = { value: 0 };
      m.onBeforeCompile = s => {
        s.uniforms.time = time;
        s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float k = (1.05 - position.y)/2.1; transformed.z += sin(position.y*3.2 - time*3.4 + position.x*2.)*.17*k; transformed.x += sin(time*1.7+position.y*2.)*.05*k;`);
      };
      const flag = add(new THREE.Mesh(g, m), true); flag.position.set(x, 2.15, -4); flags.push(time);
      const emblem = add(new THREE.Mesh(new THREE.TorusGeometry(.2, .025, 8, 28), gold)); emblem.position.set(x, 2.75, -3.93);
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 3.9, 8), dark), true); pole.position.set(x - .48, 1.35, -4);
      box(1.05, .05, .05, gold, x, 3.24, -4, false);
    }
    updaters.push(t => flags.forEach((u, i) => u.value = t + i * 1.7));

    const marble = new THREE.MeshStandardMaterial({ color: '#b8a48c', roughness: .72 }), shade = new THREE.MeshStandardMaterial({ color: '#4a3a34', roughness: .9 });
    const cols = [], arches = [], tiers = [];
    for (let x = -18; x <= 18.01; x += 3) {
      const c = new THREE.CylinderGeometry(.3, .36, 5.2, 14); c.translate(x, 3.6, -11); cols.push(c);
      for (const [y, w] of [[1, .95], [6.3, 1.05]]) { const b = new THREE.BoxGeometry(w, .25, w); b.translate(x, y, -11); cols.push(b); }
      if (x < 18) { const t = new THREE.TorusGeometry(1.2, .2, 8, 20, Math.PI); t.translate(x + 1.5, 5.2, -11); arches.push(t); }
    }
    for (let i = 0; i < 4; i++) { const b = new THREE.BoxGeometry(40, .55, 1.2); b.translate(0, -.3 + i * .55, -6.2 - i * 1.15); tiers.push(b); }
    const top = new THREE.BoxGeometry(40, .9, 1); top.translate(0, 7, -11); cols.push(top);
    add(new THREE.Mesh(mergeGeometries(cols), marble), false, true); add(new THREE.Mesh(mergeGeometries(arches), marble), false, true);
    add(new THREE.Mesh(mergeGeometries(tiers), shade), false, true);
    const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(90, 60), new THREE.MeshStandardMaterial({ color: '#3a2a24', roughness: 1 })), false, true); ground.rotation.x = -Math.PI / 2; ground.position.y = -.59;
    /* crowd: instanced silhouettes that sway */
    const count = low ? 180 : 420;
    /* seated spectator: hips, waist, sloped shoulders, neck and head turned on a lathe, then flattened front to back */
    const person = new THREE.LatheGeometry([[.001, 0], [.17, 0], [.13, .24], [.19, .46], [.17, .52], [.05, .57], [.045, .61], [.085, .66], [.09, .73], [.06, .79], [.001, .81]].map(([x, y]) => new THREE.Vector2(x, y)), 9);
    person.scale(1, 1, .62);
    const crowd = new THREE.InstancedMesh(person, new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .25 }), count);
    const spots = [], m4 = new THREE.Matrix4(), tint = new THREE.Color(), q = new THREE.Quaternion(), one = V(1, 1, 1);
    for (let i = 0; i < count; i++) {
      const row = i % 4, p = V(rnd(-18, 18), row * .55 - .08, -6.2 - row * 1.15 + rnd(-.12, .12));
      spots.push([p, rnd(6.3), rnd(.78, 1.05)]);
      crowd.setMatrixAt(i, m4.compose(p, q, one)); crowd.setColorAt(i, tint.setHSL(rnd(.02, .12), .15, rnd(.015, .06)));
    }
    add(crowd);
    let beat = 0;
    updaters.push(t => { if (t - beat < .09) return; beat = t; spots.forEach(([p, ph, s], i) => crowd.setMatrixAt(i, m4.compose(V(p.x, p.y + Math.max(0, Math.sin(t * 3 + ph)) * .05, p.z), q, one.setScalar(s)))); crowd.instanceMatrix.needsUpdate = true; });
    /* light shafts (additive cards, a stand-in for true volumetrics) */
    if (!low) {
      const shaft = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { time: { value: 0 } },
        vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float time; varying vec2 u; void main(){ float a = sin(u.x*3.14159); a*=a*smoothstep(0.,.5,u.y)*(1.-smoothstep(.75,1.,u.y)); a*=.75+.25*sin(u.x*17.+time*.6); gl_FragColor=vec4(vec3(1.,.6,.35)*a*.11,1.); }',
      });
      for (const [x, w] of [[-1, 1.6], [2.2, .9], [4.6, 2.1]]) { const p = add(new THREE.Mesh(new THREE.PlaneGeometry(w, 13), shaft)); p.position.set(x, 4, -6.5); p.rotation.z = -.55; }
      updaters.push(t => shaft.uniforms.time.value = t);
    }

  } else {
    const rock = new THREE.MeshStandardMaterial({ color: '#4a3c6a', roughness: .85, flatShading: true });
    const crystal = new THREE.MeshPhysicalMaterial({ color: '#9a7cff', emissive: '#5a30d0', emissiveIntensity: .9, roughness: .15, metalness: .2, clearcoat: 1 });
    /* the platform hangs over open sky */
    const under = add(new THREE.Mesh(new THREE.ConeGeometry(6.6, 6, 10, 4), rock)); under.rotation.x = Math.PI; under.position.y = -3.6; under.scale.z = .5;
    const islands = [];
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group(), r = rnd(.3, 1.4);
      const a = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rock); a.scale.y = .55; g.add(a);
      if (i % 2) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(r * .3), crystal); c.scale.y = 2.4; c.position.y = r * .9; g.add(c); }
      g.position.set((i % 2 ? 1 : -1) * rnd(5.5, 17), rnd(-1.5, 5.5), rnd(-20, -5)); root.add(g); islands.push([g, g.position.y, rnd(6.3)]);
    }
    updaters.push(t => islands.forEach(([g, y, ph], i) => { g.position.y = y + Math.sin(t * .6 + ph) * .22; g.rotation.y = t * .05 * (i % 2 ? 1 : -1); }));
    const halos = [[4.6, .09], [6.2, .04], [8.1, .06]].map(([r, w]) => { const m = add(new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 120), gold)); m.position.set(0, 2.6, -13); return m; });
    updaters.push(t => halos.forEach((m, i) => m.rotation.set(Math.sin(t * .17 + i) * .35, t * (.08 + i * .03) * (i % 2 ? -1 : 1), 0)));
    for (const x of [-5.7, 5.7]) {
      const post = add(new THREE.Mesh(new THREE.CylinderGeometry(.16, .3, 1.5, 6), rock), true, true); post.position.set(x, .7, -2.8);
      const gem = add(new THREE.Mesh(new THREE.OctahedronGeometry(.3), crystal), true); gem.position.set(x, 1.9, -2.8); gem.scale.y = 1.7;
      const light = new THREE.PointLight('#8a60ff', 14, 9, 2); light.position.set(x, 1.9, -2.5); root.add(light);
      updaters.push(t => { gem.rotation.y = t; light.intensity = 13 + Math.sin(t * 2.4 + x) * 3; });
    }
  }

  return {
    fires, theme: th,
    update(t) { for (const u of updaters) u(t); },
    dispose() {
      updaters.dispose?.();
      root.traverse(o => { o.geometry?.dispose(); if (o.material) for (const m of [].concat(o.material)) { m.map?.dispose(); m.normalMap?.dispose(); m.roughnessMap?.dispose(); m.dispose(); } });
      scene.remove(root);
    },
  };
}
