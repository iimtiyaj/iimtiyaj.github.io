/* Clips for one character: library animations (CC0, Quaternius) retargeted by bone name,
   plus stance, footwork, block, crouch and kicks authored here with two-bone IK. */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const X = V(1, 0, 0), Y = V(0, 1, 0);

export function buildClips(model, sources) {
  const bones = [];
  model.traverse(o => { if (o.isBone) bones.push(o); });
  const B = Object.fromEntries(bones.map(b => [b.name, b]));
  model.updateMatrixWorld(true);
  const rest = bones.map(b => b.quaternion.clone()), restPelvis = B.pelvis.position.clone();
  const restH = B.pelvis.getWorldPosition(V()).y;
  const clips = {};

  /* retarget: rotations for every bone, pelvis translation scaled to this body's height */
  for (const src of sources) {
    const srcPelvis = src.scene.getObjectByName('pelvis');
    src.scene.updateMatrixWorld(true);
    const k = restH / srcPelvis.getWorldPosition(V()).y;
    for (const clip of src.animations) {
      const tracks = [];
      for (const t of clip.tracks) {
        const [name, prop] = t.name.split('.');
        if (!B[name]) continue;
        if (prop === 'quaternion') tracks.push(t.clone());
        else if (prop === 'position' && name === 'pelvis') {
          const c = t.clone(); for (let i = 0; i < c.values.length; i++) c.values[i] *= k; tracks.push(c);
        }
      }
      const have = new Set(tracks.map(t => t.name));
      bones.forEach((b, i) => {
        if (!have.has(b.name + '.quaternion')) tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', [0], rest[i].toArray()));
      });
      clips[clip.name] = new THREE.AnimationClip(clip.name, clip.duration, tracks);
    }
  }

  /* guard stance = first frame of the library jab */
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(clips.Punch_Jab).play(); mixer.update(0); model.updateMatrixWorld(true);
  const guard = bones.map(b => b.quaternion.clone()), guardPelvis = B.pelvis.position.clone();
  mixer.stopAllAction(); mixer.uncacheRoot(model);

  const reset = () => {
    bones.forEach((b, i) => b.quaternion.copy(guard[i]));
    B.pelvis.position.copy(guardPelvis); model.updateMatrixWorld(true);
  };
  const wp = b => b.getWorldPosition(V());
  const turn = (bone, q) => {              /* rotate a bone in model space */
    const w = bone.getWorldQuaternion(Q()).premultiply(q);
    bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(w));
    bone.updateMatrixWorld(true);
  };
  const setWorld = (bone, q) => {
    bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(q));
    bone.updateMatrixWorld(true);
  };
  function ik(a, b, c, target, pole) {
    const pa = wp(a), pb = wp(b), pc = wp(c);
    const l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc);
    const dir = target.clone().sub(pa);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const mid = pa.clone().addScaledVector(dir, x).addScaledVector(perp, h);
    turn(a, Q().setFromUnitVectors(pb.sub(pa).normalize(), mid.clone().sub(pa).normalize()));
    const nb = wp(b), nc = wp(c), end = pa.clone().addScaledVector(dir, d);
    turn(b, Q().setFromUnitVectors(nc.sub(nb).normalize(), end.sub(nb).normalize()));
  }

  reset();
  const home = { fl: wp(B.foot_l), fr: wp(B.foot_r), hl: wp(B.hand_l), hr: wp(B.hand_r) };
  const footRot = { l: B.foot_l.getWorldQuaternion(Q()), r: B.foot_r.getWorldQuaternion(Q()) };

  /* pose parameters; anything omitted stays in the guard stance */
  function pose(p) {
    reset();
    if (p.pel) {
      const world = wp(B.pelvis).add(V(...p.pel));
      B.pelvis.position.copy(B.pelvis.parent.worldToLocal(world)); B.pelvis.updateMatrixWorld(true);
    }
    if (p.yaw) turn(B.pelvis, Q().setFromAxisAngle(Y, p.yaw));
    if (p.lean) { turn(B.spine_01, Q().setFromAxisAngle(X, p.lean * 0.5)); turn(B.spine_03, Q().setFromAxisAngle(X, p.lean * 0.5)); }
    if (p.twist) turn(B.spine_02, Q().setFromAxisAngle(Y, p.twist));
    if (p.head) turn(B.Head, Q().setFromAxisAngle(X, p.head));
    for (const s of ['l', 'r']) {
      const side = s === 'l' ? 1 : -1;
      const f = p['f' + s], fp = p['p' + s] || 0;
      const target = home['f' + s].clone(); if (f) target.add(V(...f));
      const pole = p['k' + s] ? V(...p['k' + s]) : V(side * 0.25, 0, 1);
      ik(B['thigh_' + s], B['calf_' + s], B['foot_' + s], target, pole);
      const fq = footRot[s].clone();
      if (fp) fq.premultiply(Q().setFromAxisAngle(X, fp));
      if (p.yaw) fq.premultiply(Q().setFromAxisAngle(Y, p.yaw * 0.7));
      setWorld(B['foot_' + s], fq);
      const hand = p['h' + s];
      if (hand) ik(B['upperarm_' + s], B['lowerarm_' + s], B['hand_' + s], V(...hand), V(side * 0.7, -1, -0.2));
    }
  }

  const ease = t => t * t * (3 - 2 * t);
  function mix(a, b, t) {
    const out = {}, keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      let u = a[k], v = b[k];
      if (u === undefined || v === undefined) {
        const base = k === 'hl' || k === 'hr' ? home[k].toArray() : k[0] === 'k' ? [k[1] === 'l' ? 0.25 : -0.25, 0, 1] : Array.isArray(u ?? v) ? [0, 0, 0] : 0;
        u ??= base; v ??= base;
      }
      out[k] = Array.isArray(u) ? u.map((n, i) => n + (v[i] - n) * t) : u + (v - u) * t;
    }
    return out;
  }
  function author(name, duration, at) {
    const n = Math.max(2, Math.round(duration * 60)), times = [], quats = bones.map(() => []), pel = [];
    for (let i = 0; i <= n; i++) {
      const t = duration * i / n; pose(at(t)); times.push(t);
      bones.forEach((b, j) => quats[j].push(...b.quaternion.toArray()));
      pel.push(...B.pelvis.position.toArray());
    }
    const tracks = bones.map((b, j) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, quats[j]));
    tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, pel));
    clips[name] = new THREE.AnimationClip(name, duration, tracks);
  }
  const keys = (name, list) => author(name, list[list.length - 1][0], t => {
    let i = 1; while (i < list.length - 1 && t > list[i][0]) i++;
    const [t0, a] = list[i - 1], [t1, b] = list[i];
    return mix(a, b, ease(THREE.MathUtils.clamp((t - t0) / (t1 - t0 || 1), 0, 1)));
  });

  author('guard', 2.4, t => { const s = Math.sin(t / 2.4 * Math.PI * 2); return { pel: [0, s * 0.012 - 0.012, 0], lean: s * 0.02, hl: home.hl.clone().add(V(0, s * 0.012, 0)).toArray(), hr: home.hr.clone().add(V(0, s * 0.008, 0)).toArray() }; });
  author('walk', 0.62, t => {
    const u = t / 0.62 * Math.PI * 2, a = Math.sin(u), b = Math.cos(u);
    return { pel: [0, -0.03 + Math.abs(b) * 0.025, 0], fl: [0, Math.max(0, b) * 0.11, a * 0.17], fr: [0, Math.max(0, -b) * 0.11, -a * 0.17], twist: a * 0.05 };
  });
  const CR = { pel: [0, -0.4, -0.02], lean: 0.38, head: -0.25, fl: [0.06, 0, 0.1], fr: [-0.07, 0, -0.12] };
  author('crouch', 2, t => ({ ...CR, pel: [0, -0.4 + Math.sin(t * Math.PI) * 0.008, -0.02], hl: [0.1, 0.95, 0.36], hr: [-0.12, 0.98, 0.26] }));
  const BL = { lean: -0.06, head: 0.1, hl: [0.07, 1.52, 0.27], hr: [-0.09, 1.5, 0.23], pel: [0, -0.06, -0.05] };
  author('block', 1, () => BL);
  author('crouchBlock', 1, () => ({ ...CR, lean: 0.25, hl: [0.07, 1.1, 0.34], hr: [-0.09, 1.08, 0.3] }));

  keys('kickLight', [[0, {}], [0.09, { pel: [0, -0.02, -0.03], fl: [0.02, 0.5, 0.06], pl: 0.5 }],
    [0.17, { pel: [0, 0, 0.05], lean: -0.2, fl: [0.02, 0.86, 0.6], pl: -0.5 }],
    [0.23, { pel: [0, 0, 0.05], lean: -0.2, fl: [0.02, 0.86, 0.6], pl: -0.5 }], [0.44, {}]]);
  keys('kickHeavy', [[0, {}],
    [0.17, { yaw: 0.5, pel: [0.03, 0, 0], lean: -0.12, fr: [-0.35, 0.72, 0.18], pr: 0.8, kr: [-1, 0.2, 0.6] }],
    [0.3, { yaw: 1.35, pel: [0.04, 0.03, 0.08], lean: -0.34, twist: -0.5, fr: [0.02, 1.34, 1.08], pr: 1.1, kr: [-0.3, 1, 0.4], hr: [-0.45, 1.15, -0.1] }],
    [0.39, { yaw: 1.5, pel: [0.04, 0.02, 0.08], lean: -0.34, twist: -0.6, fr: [0.42, 1.2, 0.85], pr: 1.1, kr: [-0.3, 1, 0.4], hr: [-0.45, 1.15, -0.1] }],
    [0.54, { yaw: 0.6, fr: [0.12, 0.35, 0.45], pr: 0.3 }], [0.7, {}]]);
  keys('crouchPunch', [[0, CR], [0.1, { ...CR, lean: 0.45, twist: 0.35, hl: [0.02, 0.92, 0.82], hr: [-0.12, 1.0, 0.24] }],
    [0.16, { ...CR, lean: 0.45, twist: 0.35, hl: [0.02, 0.92, 0.82], hr: [-0.12, 1.0, 0.24] }], [0.34, CR]]);
  keys('sweep', [[0, CR],
    [0.16, { ...CR, pel: [0, -0.5, -0.05], yaw: 0.5, fr: [-0.55, 0.06, 0.1], kr: [-1, 1, 0], hr: [-0.35, 0.35, 0.2] }],
    [0.3, { ...CR, pel: [0, -0.52, 0], yaw: 1.2, fr: [0.05, 0.03, 1.12], kr: [0, 1, 0], pr: 0.2, hr: [-0.45, 0.25, -0.15] }],
    [0.4, { ...CR, pel: [0, -0.52, 0], yaw: 1.5, fr: [0.45, 0.04, 0.85], kr: [0, 1, 0], hr: [-0.45, 0.25, -0.15] }], [0.72, CR]]);
  keys('uppercut', [[0, CR], [0.13, { ...CR, twist: -0.4, hr: [-0.2, 0.7, 0.25] }],
    [0.25, { pel: [0, -0.02, 0.12], lean: -0.14, twist: 0.45, hr: [0.0, 1.62, 0.55] }],
    [0.34, { pel: [0, 0.02, 0.12], lean: -0.2, twist: 0.55, hr: [0.02, 1.9, 0.38] }], [0.66, {}]]);
  const AIR = { pel: [0, 0.02, 0], fl: [0, 0.4, 0.05], fr: [0, 0.32, -0.02] };
  keys('airPunch', [[0, AIR], [0.12, { ...AIR, lean: 0.35, hr: [-0.02, 0.98, 0.72], twist: 0.5 }], [0.34, { ...AIR, lean: 0.35, hr: [-0.02, 0.98, 0.72], twist: 0.5 }], [0.55, AIR]]);
  keys('airKick', [[0, AIR], [0.12, { pel: [0, 0.02, 0], lean: -0.45, yaw: 0.5, fr: [0.08, 0.62, 1.02], fl: [0.05, 0.55, 0.1], pr: 0.3 }],
    [0.42, { pel: [0, 0.02, 0], lean: -0.45, yaw: 0.5, fr: [0.08, 0.52, 1.02], fl: [0.05, 0.55, 0.1], pr: 0.3 }], [0.6, AIR]]);
  keys('sway', [[0, {}], [0.14, { pel: [0.14, -0.16, -0.12], lean: -0.3, twist: -0.5, head: 0.15 }], [0.3, { pel: [0.14, -0.16, -0.12], lean: -0.3, twist: -0.5 }], [0.46, {}]]);
  keys('dizzy', [[0, { pel: [0, -0.1, 0], lean: 0.25, hl: [0.3, 0.85, 0.15], hr: [-0.3, 0.85, 0.1] }],
    [0.6, { pel: [0.09, -0.12, 0], lean: 0.32, twist: 0.2, hl: [0.3, 0.85, 0.15], hr: [-0.3, 0.85, 0.1] }],
    [1.2, { pel: [0, -0.1, 0], lean: 0.25, hl: [0.3, 0.85, 0.15], hr: [-0.3, 0.85, 0.1] }]]);
  keys('charge', [[0, {}], [0.3, { pel: [0, -0.14, -0.05], lean: 0.15, twist: -0.6, hr: [-0.38, 1.0, -0.2], hl: [0.05, 1.15, 0.4] }],
    [0.45, { pel: [0, -0.08, 0.16], lean: 0.22, twist: 0.45, hr: [0.02, 1.32, 0.72], hl: [0.12, 1.28, 0.6] }],
    [0.68, { pel: [0, -0.08, 0.16], lean: 0.22, twist: 0.45, hr: [0.02, 1.32, 0.72], hl: [0.12, 1.28, 0.6] }], [0.9, {}]]);

  reset();
  return clips;
}

/* weighted blend of actions; weights always sum to 1 so the bind pose never leaks through */
export class Animator {
  constructor(model, clips) {
    this.mixer = new THREE.AnimationMixer(model); this.clips = clips; this.layers = []; this.name = '';
  }
  play(name, { fade = 0.1, loop = true, speed = 1, restart = false, scrub = null } = {}) {
    if (this.name !== name || restart) {
      this.name = name;
      let layer = this.layers.find(l => l.name === name);
      if (!layer) {
        const action = this.mixer.clipAction(this.clips[name]);
        layer = { name, action, w: this.layers.length ? 0 : 1 }; this.layers.push(layer);
        action.reset().play();
      } else if (restart) layer.action.reset().play();
      layer.action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      layer.action.clampWhenFinished = true; layer.fade = fade;
      this.current = layer;
    }
    const a = this.current.action;
    a.paused = scrub !== null;
    a.timeScale = speed;
    if (scrub !== null) a.time = THREE.MathUtils.clamp(scrub, 0, a.getClip().duration);
    else a.paused = false;
  }
  update(dt) {
    const cur = this.current; if (!cur) return;
    cur.w = cur.fade > 0 ? Math.min(1, cur.w + dt / cur.fade) : 1;
    let others = 0; for (const l of this.layers) if (l !== cur) others += l.w;
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const l = this.layers[i];
      if (l !== cur) l.w = others > 0 ? l.w / others * (1 - cur.w) : 0;
      if (l !== cur && l.w <= 0.001) { l.action.stop(); this.layers.splice(i, 1); continue; }
      l.action.enabled = true; l.action.setEffectiveWeight(l.w);
    }
    this.mixer.update(dt);
  }
}
