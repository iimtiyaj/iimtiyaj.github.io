/* Pooled effects: GPU particles, shockwaves, lightning, debris, fireballs, flash lights. */
import * as THREE from 'three';
const R = (a, b) => a + Math.random() * (b - a);

/* motion is computed in the vertex shader; the CPU only writes a particle once */
class Particles {
  constructor(n, additive) {
    this.n = n; this.i = 0; this.dirty = false;
    const g = new THREE.BufferGeometry(), at = (k, s) => { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.pos = at('position', 3); this.vel = at('vel', 3); this.col = at('tint', 3); this.data = at('data', 4);
    this.data.array.fill(-100);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { time: { value: 0 }, scale: { value: 600 }, alpha: { value: additive ? 1 : .42 } },
      vertexShader: `attribute vec3 vel, tint; attribute vec4 data; uniform float time, scale; varying vec3 c; varying float a;
        void main(){
          float age = time - data.x, k = age / data.y;
          if(age < 0. || k > 1.){ gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.; return; }
          vec3 p = position + vel * age * (1. - .35*k); p.y -= .5 * data.w * age * age; p.y = max(p.y, .02);
          vec4 mv = modelViewMatrix * vec4(p,1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = data.z * scale / -mv.z * (${additive ? '1. - k*.6' : '.6 + k*1.6'});
          c = tint; a = (1.-k) * min(1., age*30.);
        }`,
      fragmentShader: `uniform float alpha; varying vec3 c; varying float a;
        void main(){ float d = length(gl_PointCoord-.5)*2.; float s = smoothstep(1.,${additive ? '.0' : '.2'},d); if(s<.01) discard; gl_FragColor = vec4(c, s*a*alpha);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
  add(t, x, y, z, vx, vy, vz, color, size, life, grav) {
    const i = this.i; this.i = (i + 1) % this.n;
    this.pos.array.set([x, y, z], i * 3); this.vel.array.set([vx, vy, vz], i * 3);
    this.col.array.set([color.r, color.g, color.b], i * 3); this.data.array.set([t, life, size, grav], i * 4);
    this.dirty = true;
  }
  flush(t) {
    this.mat.uniforms.time.value = t;
    if (this.dirty) { this.pos.needsUpdate = this.vel.needsUpdate = this.col.needsUpdate = this.data.needsUpdate = true; this.dirty = false; }
  }
  clear() { this.data.array.fill(-100); this.dirty = true; }
}

export class Effects {
  constructor(scene, quality) {
    this.q = quality === 'high' ? 1 : quality === 'balanced' ? .65 : .35;
    this.t = 0; this.shake = 0; this.flash = 0; this.heat = 0;
    this.group = new THREE.Group(); scene.add(this.group);
    this.glow = new Particles(2600, true); this.smoke = new Particles(500, false);
    this.group.add(this.glow.points, this.smoke.points);
    const addMat = color => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.rings = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(.82, 1, 48), addMat('#fff')); m.visible = false; this.group.add(m); return { m, life: 0 }; });
    this.bolts = Array.from({ length: 8 }, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 12 * 3), 3)); const m = new THREE.Mesh(g, addMat('#aee8ff')); m.visible = false; m.frustumCulled = false; this.group.add(m); return { m, life: 0 }; });
    this.lights = Array.from({ length: 2 }, () => { const l = new THREE.PointLight('#fff', 0, 9, 2); this.group.add(l); return { l, k: 0 }; });
    this.debris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.042, 0), new THREE.MeshStandardMaterial({ color: '#8a7670', roughness: .9, flatShading: true }), 60);
    this.debris.castShadow = true; this.debris.frustumCulled = false; this.group.add(this.debris);
    this.chunks = Array.from({ length: 60 }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler() }));
    const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 60; i++) this.debris.setMatrixAt(i, zero);
    this.balls = Array.from({ length: 6 }, () => {
      const g = new THREE.Group(), styles = {};
      const solid = () => new THREE.MeshBasicMaterial({ color: '#fff' });
      const part = (name, geo, mat) => { const m = new THREE.Mesh(geo, mat); (styles[name] ||= new THREE.Group()).add(m); return m; };
      const ball = (name, r) => { part(name, new THREE.SphereGeometry(r, 20, 14), solid()).userData.core = true; const sh = part(name, new THREE.IcosahedronGeometry(r * 1.75, 2), addMat('#fff')); sh.material.opacity = .55; sh.userData.spin = true; };
      ball('orb', .15); ball('nova', .34);
      const arc = new THREE.TorusGeometry(.46, .045, 8, 32, Math.PI * .9); arc.rotateZ(-Math.PI * .45);
      part('crescent', arc, addMat('#fff')).material.opacity = .95;
      const lance = new THREE.OctahedronGeometry(.11); lance.scale(5.5, .55, .55); part('lance', lance, solid()).userData.core = true;
      for (let i = 0; i < 5; i++) { const c = new THREE.ConeGeometry(.16 - i * .016, .75 - i * .1, 7, 1, true); c.translate(-i * .17, (.75 - i * .1) / 2 - .34, (i % 2 ? .08 : -.08)); const m = part('wave', c, addMat('#fff')); m.material.opacity = .7; }
      for (const k in styles) g.add(styles[k]);
      g.visible = false; this.group.add(g); return { g, styles };
    });
    this.beamMesh = [0, 1].map(() => {
      const g = new THREE.Group();
      for (const [r, o] of [[.3, .75], [.8, .18]]) { const c = new THREE.CylinderGeometry(r, r, 1, 20, 24, true); c.rotateZ(-Math.PI / 2); c.translate(.5, 0, 0); const m = new THREE.Mesh(c, addMat('#fff')); m.material.opacity = o; g.add(m); }
      g.visible = false; this.group.add(g); return { g, life: 0 };
    });
    this.marks = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(.42, .55, 40), addMat('#49c6ff')); m.rotation.x = -Math.PI / 2; m.visible = false; this.group.add(m); return { m, life: 0 }; });
    this.c = new THREE.Color(); this.m4 = new THREE.Matrix4(); this.qt = new THREE.Quaternion(); this.one = new THREE.Vector3(1, 1, 1);
  }
  burst(p, color, n, speed, size = .09, life = .5, grav = 4) {
    this.c.set(color).multiplyScalar(1.15);
    for (let i = 0; i < n * this.q; i++) {
      const a = R(0, 6.28), b = Math.acos(R(-1, 1)), s = R(.15, 1) * speed;
      this.glow.add(this.t, p.x, p.y, p.z, Math.cos(a) * Math.sin(b) * s, Math.cos(b) * s + speed * .15, Math.sin(a) * Math.sin(b) * s * .6, this.c, R(.4, 1) * size, R(.5, 1) * life, grav);
    }
  }
  spark(x, y, z, vx, vy, vz, color, size, life, grav = 0) { this.c.set(color).multiplyScalar(1.3); this.glow.add(this.t, x, y, z, vx, vy, vz, this.c, size, life, grav); }
  dust(x, n, spread = 1.4, color = '#9a7f78', y = .05) {
    this.c.set(color);
    for (let i = 0; i < n * this.q; i++) this.smoke.add(this.t, x + R(-.2, .2), y, R(-.2, .2), R(-1, 1) * spread, R(.05, .7), R(-.5, .5) * spread, this.c, R(.2, .45), R(.5, 1.1), -.2);
  }
  rocks(x, n, power = 3) {
    let k = n * this.q;
    for (const c of this.chunks) if (c.life <= 0 && k-- > 0) { c.life = R(.8, 1.4); c.p.set(x + R(-.3, .3), .06, R(-.3, .3)); c.v.set(R(-1, 1) * power * .7, R(1, 1.6) * power, R(-1, 1) * power * .4); c.r.set(R(0, 6), R(0, 6), 0); }
  }
  ring(p, color, grow = 1.6, life = .4, flat = false) {
    const r = this.rings.find(r => r.life <= 0) || this.rings[0];
    r.life = r.max = life; r.grow = grow; r.m.visible = true; r.m.position.copy(p); r.m.material.color.set(color).multiplyScalar(1.1); r.m.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
  }
  light(p, color, k = 60) {
    const l = this.lights[0].k < this.lights[1].k ? this.lights[0] : this.lights[1];
    l.l.position.set(p.x, p.y, p.z + .6); l.l.color.set(color); l.k = k * .3;
  }
  /* jagged ribbon from a to b */
  lightning(ax, ay, az, bx, by, bz, width = .05, life = .18) {
    const bolt = this.bolts.find(b => b.life <= 0) || this.bolts[0];
    bolt.life = bolt.max = life; bolt.a = [ax, ay, az]; bolt.b = [bx, by, bz]; bolt.w = width; bolt.m.visible = true; this.jag(bolt);
  }
  jag(bolt) {
    const p = bolt.m.geometry.attributes.position, pts = [], N = 16;
    for (let i = 0; i <= N; i++) { const k = i / N, j = i && i < N ? .28 : 0; pts.push([0, 1, 2].map(d => bolt.a[d] + (bolt.b[d] - bolt.a[d]) * k + R(-j, j))); }
    let v = 0;
    for (let i = 0; i < N; i++) {
      const [x, y, z] = pts[i], [u, w, q] = pts[i + 1], len = Math.hypot(u - x, w - y) || 1, nx = -(w - y) / len * bolt.w, ny = (u - x) / len * bolt.w;
      for (const t of [[x + nx, y + ny, z], [x - nx, y - ny, z], [u + nx, w + ny, q], [x - nx, y - ny, z], [u - nx, w - ny, q], [u + nx, w + ny, q]]) p.array.set(t, v++ * 3);
    }
    bolt.m.geometry.setDrawRange(0, v); p.needsUpdate = true;
  }
  /* sustained beam from (x,y) towards dir; call every step while it lasts */
  beam(x, y, dir, width, colors, dual) {
    this.beamMesh.forEach((b, i) => {
      if (i && !dual) return;
      const off = dual ? Math.sin(this.t * 22 + i * Math.PI) * width * .5 : 0;
      b.life = .05; b.g.visible = true; b.g.position.set(x, y + off, 0); b.g.scale.set(dir * 11, width * (1 + Math.sin(this.t * 55 + i) * .15) * (dual ? .7 : 1), width * (dual ? .7 : 1));
      for (const m of b.g.children) m.material.color.set(colors[i] || colors[0]).multiplyScalar(1.3);
      for (let k = 0; k < 4; k++) { const d = R(0, 5); this.spark(x + dir * d, y + off + R(-width, width), R(-.2, .2), dir * R(2, 7), R(-1, 1), R(-1, 1), k ? colors[i] || colors[0] : '#ffffff', R(.05, .14), R(.1, .3), 0); }
    });
  }
  mark(x) { const m = this.marks.find(m => m.life <= 0) || this.marks[0]; m.life = .42; m.m.position.set(x, .02, 0); m.m.visible = true; }

  update(dt, camera, shots) {
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt * 1.6); this.flash = Math.max(0, this.flash - dt * 3); this.heat = Math.max(0, this.heat - dt * 1.3);
    for (const r of this.rings) {
      if (r.life <= 0) continue; r.life -= dt; const k = 1 - Math.max(0, r.life) / r.max;
      r.m.scale.setScalar(.15 + k * r.grow); r.m.material.opacity = (1 - k) * .38; if (r.m.rotation.x === 0) r.m.quaternion.copy(camera.quaternion); r.m.visible = r.life > 0;
    }
    for (const b of this.bolts) { if (b.life <= 0) continue; b.life -= dt; this.jag(b); b.m.material.opacity = Math.max(0, b.life / b.max); b.m.visible = b.life > 0; }
    for (const m of this.marks) { if (m.life <= 0) continue; m.life -= dt; m.m.material.opacity = .9; m.m.scale.setScalar(.6 + m.life); m.m.visible = m.life > 0; }
    for (const l of this.lights) { l.k *= Math.exp(-7 * dt); l.l.intensity = l.k < .2 ? 0 : l.k; }
    let moved = false;
    this.chunks.forEach((c, i) => {
      if (c.life <= 0) return; moved = true; c.life -= dt; c.v.y -= 12 * dt; c.p.addScaledVector(c.v, dt);
      if (c.p.y < .05) { c.p.y = .05; c.v.y *= -.35; c.v.x *= .7; c.v.z *= .7; }
      c.r.x += c.v.z * dt * 5; c.r.z -= c.v.x * dt * 5;
      this.m4.compose(c.p, this.qt.setFromEuler(c.r), this.one.setScalar(c.life > .2 ? 1 : Math.max(0, c.life * 5))); this.debris.setMatrixAt(i, this.m4);
    });
    if (moved) this.debris.instanceMatrix.needsUpdate = true;
    this.balls.forEach((b, i) => {
      const s = shots[i]; b.g.visible = !!s; if (!s) return;
      const style = s.p.style, c = this.c.set(s.color);
      for (const k in b.styles) b.styles[k].visible = k === style;
      b.g.position.set(s.x, s.y, 0); b.g.scale.set(Math.sign(s.vx) * (s.p.big ? 1.6 : 1), s.p.big ? 1.6 : 1, 1);
      for (const m of b.styles[style].children) {
        m.material.color.copy(c); if (m.userData.core) m.material.color.lerp(new THREE.Color('#fff'), .55).multiplyScalar(2);
        if (m.userData.spin) { m.rotation.set(this.t * 9, this.t * 7, 0); m.scale.setScalar(1 + Math.sin(this.t * 40) * .12); }
      }
      const n = style === 'nova' ? 7 : 3, spread = style === 'nova' ? .5 : .16;
      for (let k = 0; k < n; k++) this.spark(s.x + R(-spread, spread), style === 'wave' ? R(.05, .5) : s.y + R(-spread, spread) * (style === 'crescent' ? 2.5 : 1), R(-.15, .15), -s.vx * R(.05, .3), R(-.3, 1), R(-.4, .4), k ? s.color : '#ffffff', R(.07, .22), R(.18, .42), style === 'wave' ? -2 : 0);
      this.heat = Math.max(this.heat, .4);
    });
    for (const b of this.beamMesh) { if (b.life <= 0) { b.g.visible = false; continue; } b.life -= dt; }
    this.glow.flush(this.t); this.smoke.flush(this.t);
  }
  clear() { this.glow.clear(); this.smoke.clear(); for (const a of [this.rings, this.bolts, this.marks]) for (const o of a) { o.life = 0; o.m.visible = false; } for (const c of this.chunks) c.life = 0; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 60; i++) this.debris.setMatrixAt(i, z); this.debris.instanceMatrix.needsUpdate = true; for (const b of this.balls) b.g.visible = false; for (const b of this.beamMesh) { b.life = 0; b.g.visible = false; } this.shake = this.flash = this.heat = 0; }
  dispose() { this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.group.removeFromParent(); }
}
