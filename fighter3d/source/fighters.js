/* Loads one fighter GLB and dresses its material slots. Cloth, leather and metal detail is computed
   in bind space, so it stays glued to the body and needs no extra texture downloads. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildClips } from './anim.js';

export const wind = { time: { value: 0 } };

const NOISE = `
float fh(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float fnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x), mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x), mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/* surface height (metres) for each kind of cloth or armour */
const HEIGHT = {
  cloth: 'float surf(vec3 p){ float fade = 1.-smoothstep(.0012,.004,length(fwidth(p))); return (sin(p.x*1500.)*sin(p.y*1500.)+sin(p.z*1500.)*sin(p.y*1500.))*.00018*fade + fnoise(p*38.)*.0022 + fnoise(p*vec3(14.,55.,14.))*.0018; }',
  leather: 'float surf(vec3 p){ return fnoise(p*260.)*.0007 + fnoise(p*90.)*.0009 + fnoise(p*24.)*.0012; }',
  metal: 'float surf(vec3 p){ return fnoise(p*30.)*.0009 + fnoise(p*180.)*.00018; }',
  hair: 'float surf(vec3 p){ return fnoise(p*vec3(1100.,140.,1100.))*.0004; }',
};

function detail(material, kind, sway, glowU, rimColor) {
  material.customProgramCacheKey = () => 'f-' + kind + sway;
  material.onBeforeCompile = s => {
    s.uniforms.uTime = wind.time; s.uniforms.uGlow = glowU; s.uniforms.uRim = { value: rimColor };
    s.uniforms.uDrag = material.userData.drag;
    s.vertexShader = 'varying vec3 vBind; uniform float uTime; uniform vec3 uDrag;\n' + (sway ? 'attribute float sway;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBind = position;` + (sway ? `
      transformed += (uDrag + vec3(sin(uTime*2.3+position.y*7.+position.x*9.)*.018, 0., sin(uTime*3.1+position.x*13.+position.y*4.)*.028)) * sway;` : ''));
    let f = 'varying vec3 vBind; uniform float uGlow; uniform vec3 uRim;\n' + NOISE + '\n' + s.fragmentShader;
    if (HEIGHT[kind]) {
      f = f.replace('void main() {', HEIGHT[kind] + '\nvoid main() {').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float h = surf(vBind); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          normal = normalize(abs(det)*normal - sign(det)*(dFdx(h)*r1 + dFdy(h)*r2)); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= ${kind === 'metal' ? '.82 + .36*fnoise(vBind*22.)' : kind === 'leather' ? '.78 + .44*fnoise(vBind*31.)' : '.85 + .3*fnoise(vBind*17.)'};`);
    }
    /* coloured rim so silhouettes read against any arena */
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rim = pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 3.5); totalEmissiveRadiance += uRim * rim * (.05 + uGlow*.9); }`);
    s.fragmentShader = f;
  };
  return material;
}

export function dress(scene, info) {
  const glow = { value: 0 }, drag = { value: new THREE.Vector3() }, rim = new THREE.Color(info.color), glows = [];
  const C = c => new THREE.Color(c);
  const make = {
    skin: m => new THREE.MeshPhysicalMaterial({ map: m.map, normalMap: m.normalMap, roughness: .5, sheen: .35, sheenColor: C('#ff7a5c'), sheenRoughness: .55, specularIntensity: .5 }),
    main: () => new THREE.MeshPhysicalMaterial({ color: info.cloth, roughness: .82, sheen: .5, sheenColor: C(info.cloth).offsetHSL(0, 0, .25), side: THREE.DoubleSide }),
    second: () => new THREE.MeshPhysicalMaterial({ color: info.second, roughness: .86, sheen: .4, sheenColor: C(info.second).offsetHSL(0, 0, .2), side: THREE.DoubleSide }),
    leather: () => new THREE.MeshPhysicalMaterial({ color: info.leather, roughness: .48, clearcoat: .25, clearcoatRoughness: .5, side: THREE.DoubleSide }),
    trim: () => new THREE.MeshStandardMaterial({ color: info.trim, roughness: .42, metalness: .65, side: THREE.DoubleSide }),
    metal: () => new THREE.MeshPhysicalMaterial({ color: info.metal, roughness: .3, metalness: .92, clearcoat: .3, side: THREE.DoubleSide }),
    glow: () => new THREE.MeshStandardMaterial({ color: C(info.color).multiplyScalar(.35), emissive: info.color, emissiveIntensity: .8, roughness: .25, side: THREE.DoubleSide }),
    hair: () => new THREE.MeshPhysicalMaterial({ color: info.hair, roughness: .46, sheen: .7, sheenColor: C(info.hair).offsetHSL(0, 0, .18), sheenRoughness: .35, specularIntensity: .6, side: THREE.DoubleSide }),
    haircap: () => new THREE.MeshStandardMaterial({ color: C(info.hair).multiplyScalar(.6), roughness: .75 }),
    eye: () => new THREE.MeshPhysicalMaterial({ roughness: .06, clearcoat: 1, envMapIntensity: .6 }),
    lash: () => new THREE.MeshStandardMaterial({ color: '#150f0d', roughness: .8, side: THREE.DoubleSide }),
  };
  const kinds = { skin: 'skin', main: 'cloth', second: 'cloth', leather: 'leather', metal: 'metal', trim: 'metal', hair: 'hair', haircap: 'hair' };
  scene.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const slot = o.material.name, g = o.geometry, col = g.getAttribute('color');
    if (col && col.itemSize === 4) {
      const rgb = new Float32Array(col.count * 3), sway = new Float32Array(col.count);
      for (let i = 0; i < col.count; i++) { rgb.set([col.getX(i), col.getY(i), col.getZ(i)], i * 3); sway[i] = col.getW(i); }
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
    }
    const material = make[slot](o.material);
    material.vertexColors = true; material.userData.drag = drag; material.name = slot;
    detail(material, kinds[slot] || slot, slot !== 'skin' && slot !== 'eye' && slot !== 'lash', glow, rim);
    if (slot === 'glow') glows.push(material);
    o.material = material; o.frustumCulled = false;
    o.castShadow = slot !== 'eye' && slot !== 'lash'; o.receiveShadow = slot !== 'hair';
  });
  return { glow, drag, glows };
}

const cache = new Map();
let moves;
export function loadFighter(base, info) {
  const key = info.id + (info.copy ? '*' : '');
  if (cache.has(key)) return cache.get(key);
  const loader = new GLTFLoader();
  moves ||= Promise.all(['moves1', 'moves2'].map(n => loader.loadAsync(base + n + '.glb'))).catch(e => { moves = null; throw e; });
  const p = Promise.all([loader.loadAsync(base + 'fighters/' + info.id + '.glb'), moves]).then(([g, anims]) => {
    const model = g.scene, look = dress(model, info);
    const clips = buildClips(model, anims, info);
    const rig = new THREE.Group(); rig.add(model);
    return { rig, model, clips, ...look };
  });
  cache.set(key, p); p.catch(() => cache.delete(key));
  return p;
}
