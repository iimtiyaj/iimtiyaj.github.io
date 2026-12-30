/* Combat simulation and CPU opponent. Runs at the site engine's fixed 120 Hz step.
   Hits come from spheres on the animated skeleton, not from distance checks. */
import * as THREE from 'three';
const clamp = THREE.MathUtils.clamp;

/* clip time map: [[move seconds, clip seconds], ...] */
export const MOVES = {
  lp: { clip: 'Punch_Jab', map: [[0, 0], [.1, .22], [.18, .38], [.34, .87]], dur: .34, on: [.08, .18], bone: ['hand_l'], r: .15, dmg: 6, hit: .3, block: .18, push: 1.4, lunge: [0, .1, 2.2], rank: 1, height: 'mid' },
  hp: { clip: 'Punch_Cross', map: [[0, 0], [.2, .34], [.3, .5], [.56, 1]], dur: .56, on: [.17, .28], bone: ['hand_r'], r: .17, dmg: 12, hit: .44, block: .26, push: 2.6, lunge: [.06, .2, 3], rank: 3, height: 'mid', heavy: true },
  hook: { clip: 'Melee_Hook', map: [[0, 0], [.2, .14], [.3, .3], [.52, .47]], dur: .52, on: [.17, .3], bone: ['hand_l', 'hand_r'], r: .18, dmg: 11, hit: .46, block: .24, push: 2.8, lunge: [.05, .2, 2.6], rank: 3, height: 'mid', heavy: true },
  lk: { clip: 'kickLight', dur: .44, on: [.13, .24], bone: ['ball_l', 'foot_l'], r: .17, dmg: 8, hit: .34, block: .2, push: 2.2, lunge: [0, .14, 1.6], rank: 2, height: 'mid' },
  hk: { clip: 'kickHeavy', dur: .7, on: [.24, .4], bone: ['foot_r', 'ball_r', 'calf_r'], r: .18, dmg: 15, hit: .55, block: .3, push: 4, lunge: [.1, .3, 2.2], rank: 4, height: 'high', heavy: true },
  cp: { clip: 'crouchPunch', dur: .34, on: [.08, .19], bone: ['hand_l', 'lowerarm_l'], r: .19, dmg: 5, hit: .3, block: .17, push: 1.4, lunge: [0, .12, 3.4], rank: 1, height: 'mid', crouch: true },
  sweep: { clip: 'sweep', dur: .72, on: [.24, .42], bone: ['foot_r', 'ball_r', 'calf_r'], r: .18, dmg: 11, hit: .5, block: .28, push: 2, lunge: [.1, .3, 1.5], rank: 4, height: 'low', crouch: true, down: true, heavy: true },
  upper: { clip: 'uppercut', dur: .66, on: [.19, .34], bone: ['hand_r', 'lowerarm_r'], r: .2, dmg: 13, hit: .5, block: .26, push: 1.6, lunge: [.06, .26, 3.2], rank: 3, height: 'mid', crouch: true, launch: 4.6, heavy: true },
  ap: { clip: 'airPunch', dur: .55, on: [.1, .38], bone: ['hand_r'], r: .2, dmg: 9, hit: .4, block: .22, push: 2, rank: 2, height: 'high-air', air: true },
  ak: { clip: 'airKick', dur: .6, on: [.11, .44], bone: ['foot_r', 'ball_r', 'calf_r'], r: .2, dmg: 13, hit: .46, block: .24, push: 3, rank: 3, height: 'high-air', air: true, heavy: true },
  /* specials */
  wave: { clip: 'charge', dur: .9, cost: 35, cool: 1.6, shot: .42, rank: 6, special: true },
  storm: { clip: 'charge', dur: .82, cost: 35, cool: 1.6, on: [.4, .58], bone: ['hand_r', 'lowerarm_r'], r: .42, dmg: 17, hit: .6, block: .3, push: 3, lunge: [.36, .54, 17], rank: 6, height: 'mid', special: true, heavy: true, electric: true, through: true },
  phoenix: { clip: 'charge', dur: 1.15, cost: 100, on: [.4, .66], bone: ['hand_r', 'lowerarm_r'], r: .4, dmg: 8, hit: 1, block: .4, push: 3, lunge: [.36, .62, 10], rank: 9, height: 'mid', special: true, ultimate: true, heavy: true },
  tempest: { clip: 'Chest_Open', map: [[0, 0], [.4, .55], [1.5, .8], [1.9, 1.37]], dur: 1.9, cost: 100, strikes: [.78, 1.02, 1.26, 1.55], rank: 9, special: true, ultimate: true },
};

export const ROSTER = {
  kael: { name: 'KAEL', title: 'The Ember Fist', hp: 220, speed: 1, color: '#ff6a2a', special: 'wave', ultimate: 'phoenix', sn: 'Cinder Wave', un: 'Phoenix Breaker' },
  nyra: { name: 'NYRA', title: 'The Storm Dancer', hp: 208, speed: 1.12, color: '#49c6ff', special: 'storm', ultimate: 'tempest', sn: 'Storm Step', un: 'Tempest Crown' },
};

const WALL = 4.6, APART = 5.6, GRAVITY = 17;
const HURT = [['Head', .15], ['spine_03', .24], ['spine_01', .2], ['pelvis', .2], ['thigh_l', .14], ['thigh_r', .14], ['calf_l', .11], ['calf_r', .11]];

export class Fighter {
  constructor(id, rig, animator) {
    this.id = id; this.info = ROSTER[id]; this.rig = rig; this.anim = animator;
    this.bones = {}; rig.traverse(o => { if (o.isBone) this.bones[o.name] = o; });
    this.hurt = HURT.map(([n, r]) => ({ bone: this.bones[n], r, p: new THREE.Vector3() }));
    this.tmp = new THREE.Vector3(); this.wins = 0;
    this.reset(-1.4, 1);
  }
  reset(x, face) {
    Object.assign(this, { x, y: 0, z: 0, vx: 0, vy: 0, face, hp: this.info.hp, meter: this.meter || 0, stunBar: 0, state: 'idle', t: 0, move: null, landed: false, combo: 0, comboT: 0, best: 0, cool: 0, buffer: null, inv: 0, parry: 0, blocking: false, stunFor: 0, strikes: 0, marks: [], airUsed: false });
    this.anim.play('guard', { fade: 0 });
  }
  set(state, t = 0) { this.state = state; this.t = t; if (state !== 'attack') this.move = null; }
  get neutral() { return ['idle', 'walk', 'run', 'crouch', 'block'].includes(this.state); }
  get crouching() { return this.state === 'crouch' || (this.state === 'block' && this.low) || (this.state === 'attack' && this.move.crouch) || (this.state === 'blockstun' && this.low); }
  spheres() {
    for (const h of this.hurt) h.bone.getWorldPosition(h.p);
    return this.hurt;
  }
}

export class Match {
  constructor(a, b, emit) { this.f = [a, b]; this.emit = emit; this.shots = []; this.strikes = []; this.cine = null; this.freeze = 0; }
  reset() { this.shots.length = 0; this.strikes.length = 0; this.cine = null; this.freeze = 0; this.f[0].reset(-1.4, 1); this.f[1].reset(1.4, -1); }

  canStart(f, key) {
    const m = MOVES[key];
    if (m.cost && f.meter < m.cost) return false;
    if (m.special && !m.ultimate && f.cool > 0) return false;
    return true;
  }
  start(f, key) {
    const m = MOVES[key];
    if (m.cost) f.meter -= m.cost;
    if (m.cool) f.cool = m.cool;
    f.state = 'attack'; f.t = 0; f.move = m; f.key = key; f.landed = false; f.strikes = 0; f.marks = []; f.buffer = null; f.blocking = false;
    f.anim.play(m.clip, { fade: .05, loop: false, restart: true, scrub: 0 });
    this.emit('move', { f, m, key });
  }
  /* which move a button means in the current situation */
  pick(f, btn, input) {
    if (btn === 'sp') return f.info.special;
    if (btn === 'ult') return f.info.ultimate;
    if (f.state === 'jump' || f.y > .05) return btn === 'lp' || btn === 'hp' ? 'ap' : 'ak';
    if (input.down) return { lp: 'cp', hp: 'upper', lk: 'cp', hk: 'sweep' }[btn];
    if (btn === 'hp' && input.x * f.face > .4) return 'hook';
    return btn;
  }

  control(f, o, input, dt) {
    f.t += dt; f.cool = Math.max(0, f.cool - dt); f.inv = Math.max(0, f.inv - dt); f.parry = Math.max(0, f.parry - dt);
    if (f.comboT > 0 && (f.comboT -= dt) <= 0 && o.state !== 'hit' && o.state !== 'air') f.combo = 0;
    if (f.buffer && (f.buffer.t -= dt) < 0) f.buffer = null;
    if (input.press.length) f.buffer = { btn: input.press[input.press.length - 1], t: .18 };
    if (input.block && !f.wasBlock) f.parry = .13;
    f.wasBlock = input.block;
    const grounded = f.y <= 0;
    if (f.neutral || f.state === 'jump') f.face = o.x >= f.x ? 1 : -1;

    const want = f.buffer;
    if (want && f.neutral) {
      if (want.btn === 'dodge') {
        f.buffer = null; f.roll = input.x * f.face > .4; f.set('dodge'); f.inv = f.roll ? .34 : .3;
        this.emit('dodge', { f });
      } else if (want.btn === 'jump') { f.buffer = null; this.jump(f, input); }
      else { const k = this.pick(f, want.btn, input); if (this.canStart(f, k)) this.start(f, k); else { f.buffer = null; this.emit('denied', { f }); } }
    } else if (want && f.state === 'jump' && !f.airUsed && !['dodge', 'jump', 'sp', 'ult'].includes(want.btn)) {
      f.airUsed = true; this.start(f, this.pick(f, want.btn, input));
    } else if (want && f.state === 'attack' && f.landed && f.t >= f.move.on?.[0] + .04 && !['dodge', 'jump'].includes(want.btn)) {
      /* combo cancel: only into a stronger move, plus one extra jab */
      const k = this.pick(f, want.btn, input), m = MOVES[k];
      const chain = m.rank > f.move.rank || (k === 'lp' && f.key === 'lp' && f.combo < 2);
      if (chain && !m.air && f.y <= 0 && this.canStart(f, k)) this.start(f, k);
    }

    if (f.neutral) {
      if (input.jump) this.jump(f, input);
      else if (input.block) { f.low = input.down; if (f.state !== 'block') f.set('block'); }
      else if (input.down) { if (f.state !== 'crouch') f.set('crouch'); }
      else if (Math.abs(input.x) > .2) {
        const fwd = input.x * f.face > 0, run = input.run && fwd;
        const s = run ? 'run' : 'walk'; if (f.state !== s) f.set(s);
        f.x += input.x * (run ? 4.4 : fwd ? 2.1 : 1.7) * f.info.speed * dt;
        f.back = !fwd;
      } else if (f.state !== 'idle') f.set('idle');
    }
    f.blocking = f.state === 'block' || f.state === 'blockstun';

    switch (f.state) {
      case 'attack': {
        const m = f.move;
        if (m.lunge && f.t >= m.lunge[0] && f.t < m.lunge[1] && (m.through || Math.abs(o.x - f.x) > .8)) f.x += f.face * m.lunge[2] * dt;
        if (m.shot && !f.strikes && f.t >= m.shot) { f.strikes = 1; this.shots.push({ owner: f, x: f.x + f.face * .7, y: f.y + 1.2, vx: f.face * 8.5, t: 0 }); this.emit('shot', { f }); }
        if (m.strikes) {
          /* each bolt is aimed at where the rival stands .42 s ahead of it, so it can be dodged */
          while (f.marks.length < m.strikes.length && f.t >= m.strikes[f.marks.length] - .42) { const s = { owner: f, x: o.x, at: .42, last: f.marks.length === 3 }; f.marks.push(s); this.strikes.push(s); this.emit('mark', { f, x: s.x }); }
        }
        if (f.t >= m.dur) { if (f.y > 0) f.set('jump', .3); else f.set(input.down ? 'crouch' : 'idle'); }
        break;
      }
      case 'jump': f.x += f.vx * dt; break;
      case 'hit': case 'blockstun': if (f.t >= f.stunFor) f.set(f.y > 0 ? 'jump' : f.low && input.down ? 'crouch' : 'idle'); break;
      case 'dizzy': if (f.t >= f.stunFor) { f.set('idle'); f.stunBar = 0; } break;
      case 'dodge': {
        const d = f.roll ? .62 : .46;
        f.z = f.roll ? Math.sin(clamp(f.t / d, 0, 1) * Math.PI) * -.75 : Math.sin(clamp(f.t / d, 0, 1) * Math.PI) * -.45;
        if (f.roll) f.x += f.face * 4.6 * dt; else if (f.t < .2) f.x -= f.face * 1.6 * dt;
        if (f.t >= d) { f.z = 0; f.set('idle'); }
        break;
      }
      case 'air': f.x += f.vx * dt; break;
      case 'down': f.x += f.vx * dt; f.vx *= Math.max(0, 1 - 5 * dt); if (f.t >= .85 && f.hp > 0) { f.set('getup'); f.inv = .9; } break;
      case 'getup': if (f.t >= .8) { f.set('idle'); f.inv = .25; } break;
    }
    if (f.state !== 'attack' && f.state !== 'dodge') f.z *= Math.max(0, 1 - 10 * dt);

    /* gravity */
    if (f.y > 0 || f.vy > 0) {
      f.vy -= GRAVITY * dt; f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0; f.vy = 0;
        if (f.state === 'air') { f.set('down'); this.emit('land', { f, hard: true }); }
        else if (f.state === 'jump' || (f.state === 'attack' && f.move.air)) { f.set('idle'); f.vx = 0; this.emit('land', { f }); }
      }
    } else if (!grounded) f.y = 0;
    /* hit push-back */
    if ((f.state === 'hit' || f.state === 'blockstun') && f.vx) { f.x += f.vx * dt; f.vx *= Math.max(0, 1 - 9 * dt); }
  }
  jump(f, input) { f.set('jump'); f.vy = 6.3; f.y = .001; f.vx = input.x * 2.7 * f.info.speed; f.airUsed = false; this.emit('jump', { f }); }

  animate(f, dt) {
    const a = f.anim;
    switch (f.state) {
      case 'idle': a.play('guard', { fade: .14 }); break;
      case 'walk': a.play('walk', { fade: .1, speed: f.back ? -.9 : 1.1 }); break;
      case 'run': a.play('Jog_Fwd_Loop', { fade: .12, speed: 1.25 }); break;
      case 'crouch': a.play('crouch', { fade: .09 }); break;
      case 'block': case 'blockstun': a.play(f.low ? 'crouchBlock' : 'block', { fade: .05 }); break;
      case 'jump': a.play('Jump_Loop', { fade: .1 }); break;
      case 'attack': {
        const m = f.move; let c = f.t;
        if (m.map) { let i = 1; while (i < m.map.length - 1 && f.t > m.map[i][0]) i++; const [t0, c0] = m.map[i - 1], [t1, c1] = m.map[i]; c = c0 + (c1 - c0) * clamp((f.t - t0) / (t1 - t0), 0, 1); }
        a.play(m.clip, { scrub: c, loop: false, fade: .05 }); break;
      }
      case 'hit': a.play(f.hitClip || 'Hit_Chest', { fade: .04, loop: false }); break;
      case 'air': a.play('Hit_Knockback', { fade: .08, loop: false, speed: .9 }); break;
      case 'down': a.play('Death01', { fade: .18, loop: false, scrub: Math.min(2.4, 1.3 + f.t * 2) }); break;
      case 'getup': a.play('LayToIdle', { fade: .12, loop: false, scrub: f.t / .8 * 1.53 }); break;
      case 'ko': a.play('Death01', { fade: .12, loop: false }); break;
      case 'dodge': if (f.roll) a.play('Roll', { fade: .06, loop: false, scrub: f.t / .62 * 1.3 }); else a.play('sway', { fade: .05, loop: false, scrub: f.t }); break;
      case 'dizzy': a.play('dizzy', { fade: .2 }); break;
    }
    a.update(dt);
  }
  place(f) {
    f.rig.position.set(f.x, f.y, f.z);
    const yaw = f.face > 0 ? Math.PI / 2 : -Math.PI / 2;
    f.rig.rotation.y += Math.atan2(Math.sin(yaw - f.rig.rotation.y), Math.cos(yaw - f.rig.rotation.y)) * .35;
    f.rig.updateMatrixWorld(true);
  }

  /* one hit landing on d. opts: dmg, hit, block, push, height, heavy, down, launch, electric, pos */
  damage(a, d, m, pos) {
    const facing = Math.sign(a.x - d.x) || -d.face;
    let blocked = d.blocking && d.face === facing;
    if (blocked && m.height === 'low' && !d.low) blocked = false;
    if (blocked && m.height === 'high-air' && d.low) blocked = false;
    d.stunBar = Math.max(0, d.stunBar);
    if (blocked) {
      if (d.parry > 0 && !m.ultimate) {
        /* perfect block: attacker is left open */
        a.set('hit'); a.stunFor = .65; a.hitClip = 'Hit_Head'; a.vx = -a.face * 1.5;
        d.set('idle'); d.meter = Math.min(100, d.meter + 14); this.freeze = .12;
        this.emit('parry', { a, d, pos }); return 'parry';
      }
      const chip = m.special ? Math.max(1, Math.round(m.dmg * .2)) : 0;
      d.hp = Math.max(1, d.hp - chip); d.set('blockstun'); d.stunFor = m.block; d.vx = facing * -m.push * .8;
      a.meter = Math.min(100, a.meter + 4); d.meter = Math.min(100, d.meter + 3); this.freeze = .04;
      this.emit('block', { a, d, pos, m }); return 'block';
    }
    const counter = d.state === 'attack' && !d.landed;
    const chain = d.state === 'hit' || d.state === 'air' || d.state === 'dizzy';
    a.combo = chain ? a.combo + 1 : 1; a.comboT = 1.2; a.best = Math.max(a.best, a.combo);
    const dmg = Math.max(1, Math.round(m.dmg * Math.max(.4, 1 - (a.combo - 1) * .12) * (counter ? 1.25 : 1)));
    d.hp = Math.max(0, d.hp - dmg);
    if (!m.ultimate) a.meter = Math.min(100, a.meter + dmg * 1.1);
    d.meter = Math.min(100, d.meter + dmg * .7);
    const wasDizzy = d.state === 'dizzy';
    d.stunBar = wasDizzy ? 0 : d.stunBar + dmg * 1.3;
    d.blocking = false; d.low = false; d.z = 0;
    d.face = facing;
    if (d.hp <= 0) { d.set('ko'); d.vx = 0; if (d.y > 0) d.vy = 2; else d.x = clamp(d.x - facing * .25, -WALL, WALL); }
    else if (m.launch || d.y > .05 || m.down) { d.set('air'); d.vy = m.launch || (m.down ? 2.6 : 3.2); d.y = Math.max(d.y, .01); d.vx = -facing * m.push * .7; }
    else if (d.stunBar >= 55) { d.set('dizzy'); d.stunFor = 1.5; d.stunBar = 0; this.emit('dizzy', { f: d }); }
    else { d.set('hit'); d.stunFor = m.hit; d.vx = -facing * m.push; d.hitClip = m.height === 'high' ? 'Hit_Head' : 'Hit_Chest'; d.anim.name = ''; }
    /* juggle limit: a long combo ends in a protected knockdown */
    if (a.combo >= 7 && d.hp > 0 && !m.ultimate) { d.set('air'); d.vy = 3.4; d.y = Math.max(d.y, .01); d.vx = -facing * 3; d.inv = 1.1; }
    this.freeze = m.heavy ? .1 : .055;
    this.emit('hit', { a, d, pos, dmg, m, counter, ko: d.hp <= 0 });
    return 'hit';
  }

  /* scripted part of Phoenix Breaker once its opening strike connects */
  cinematic(dt) {
    const c = this.cine, { a, d } = c; c.t += dt;
    const beats = [[.05, 'lp', 7], [.36, 'hp', 9], [.82, 'hk', 9], [1.45, 'upper', 17]];
    if (c.i < beats.length && c.t >= beats[c.i][0]) { a.state = 'attack'; a.move = MOVES[beats[c.i][1]]; a.key = beats[c.i][1]; a.t = 0; a.landed = true; a.anim.play(a.move.clip, { fade: .05, loop: false, restart: true, scrub: 0 }); c.i++; c.hitAt = c.t + a.move.on[0]; c.pending = beats[c.i - 1][2]; }
    if (c.pending && c.t >= c.hitAt) {
      const last = c.i === beats.length;
      d.hp = Math.max(0, d.hp - c.pending); c.pending = 0; a.combo++; a.comboT = 1.2;
      const pos = d.bones.spine_03.getWorldPosition(new THREE.Vector3());
      d.anim.name = ''; d.hitClip = c.i % 2 ? 'Hit_Chest' : 'Hit_Head'; d.set('hit');
      this.emit('hit', { a, d, pos, dmg: 9, m: MOVES.hk, ko: last && d.hp <= 0, finisher: last });
      if (last) { d.set(d.hp <= 0 ? 'ko' : 'air'); d.vy = 5; d.y = .01; d.vx = a.face * 2; }
    }
    a.t += dt; d.t += dt;
    if (c.t > 2.05) { this.cine = null; a.set('idle'); }
  }

  step(dt, inputs) {
    const [a, b] = this.f;
    if (this.freeze > 0) {
      /* presses during hit-stop are kept, so combo inputs are never dropped */
      this.freeze -= dt;
      this.f.forEach((f, i) => { const p = inputs[i].press; if (p.length) f.buffer = { btn: p[p.length - 1], t: .18 }; });
      return;
    }
    if (this.cine) {
      this.cinematic(dt);
      const d = b === this.cine?.d ? b : a;
      for (const f of this.f) {
        if (f === d && f.y > 0) { f.vy -= GRAVITY * dt; f.y = Math.max(0, f.y + f.vy * dt); f.x += f.vx * dt; if (!f.y && f.state === 'air') f.set('down'); }
        f.x = clamp(f.x, -WALL, WALL); this.animate(f, dt); this.place(f);
      }
      return;
    }
    this.control(a, b, inputs[0], dt); this.control(b, a, inputs[1], dt);

    /* bodies push apart; fighters stay inside the ring and within camera range */
    const low = f => f.state === 'down' || f.state === 'ko' || f.state === 'getup';
    const through = f => (f.state === 'dodge' && f.roll) || (f.state === 'attack' && f.move.through);
    const gap = b.x - a.x, min = .78;
    if (Math.abs(gap) < min && Math.abs(a.y - b.y) < 1.1 && !low(a) && !low(b) && !through(a) && !through(b)) {
      const s = (min - Math.abs(gap)) / 2 * (Math.sign(gap) || a.face);
      a.x -= s; b.x += s;
    }
    for (const f of this.f) f.x = clamp(f.x, -WALL, WALL);
    if (Math.abs(a.x - b.x) > APART) { const mid = (a.x + b.x) / 2, s = Math.sign(a.x - b.x) * APART / 2; a.x = mid + s; b.x = mid - s; }
    for (const f of this.f) { for (const o of this.f) if (o !== f && Math.abs(f.x - o.x) < .3 && Math.abs(f.y - o.y) < 1 && !low(f) && !low(o) && !through(f) && !through(o)) f.x = o.x - f.face * .78; this.animate(f, dt); this.place(f); }

    /* melee */
    const hits = [];
    for (const [f, o] of [[a, b], [b, a]]) {
      const m = f.state === 'attack' && f.move;
      if (!m || !m.on || f.landed || f.t < m.on[0] || f.t > m.on[1] || o.inv > 0 || o.state === 'ko' || o.state === 'down') continue;
      const hurt = o.spheres();
      for (const name of m.bone) {
        const p = f.bones[name].getWorldPosition(f.tmp);
        const h = hurt.find(h => p.distanceTo(h.p) < h.r + m.r);
        if (h) { hits.push([f, o, m, p.clone().lerp(h.p, .5)]); break; }
      }
    }
    for (const [f, o, m, pos] of hits) {
      f.landed = true;
      const r = this.damage(f, o, m, pos);
      if (r === 'hit' && f.key === 'phoenix' && o.hp > 0) {
        f.x = o.x - f.face * .92; o.y = 0; o.vy = 0; o.vx = 0; o.set('hit');
        this.cine = { a: f, d: o, t: 0, i: 0 }; this.emit('cine', { a: f, d: o });
      }
    }
    /* projectiles */
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], o = s.owner === a ? b : a; s.t += dt; s.x += s.vx * dt;
      let done = s.t > 1.6 || Math.abs(s.x) > WALL + 2;
      if (!done && o.inv <= 0 && o.state !== 'ko' && o.state !== 'down') {
        const h = o.spheres().find(h => Math.hypot(h.p.x - s.x, h.p.y - s.y, h.p.z) < h.r + .22);
        if (h) { done = true; this.damage(s.owner, o, { dmg: 16, hit: .55, block: .3, push: 3.6, height: 'mid', special: true, heavy: true, fire: true }, new THREE.Vector3(s.x, s.y, 0)); }
      }
      if (done) { this.emit('shotEnd', { s }); this.shots.splice(i, 1); }
    }
    /* sky strikes */
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]; if ((s.at -= dt) > 0) continue;
      this.strikes.splice(i, 1); this.emit('bolt', { x: s.x });
      const o = s.owner === a ? b : a;
      if (Math.abs(o.x - s.x) < .55 && o.inv <= 0 && o.state !== 'ko' && o.state !== 'down') this.damage(s.owner, o, { dmg: s.last ? 18 : 11, hit: .5, block: .25, push: s.last ? 2.5 : .2, height: 'mid', special: true, ultimate: true, heavy: true, down: s.last, electric: true }, new THREE.Vector3(o.x, o.y + 1.3, 0));
    }
  }
}

/* CPU opponent. It reads the player's state only after its reaction delay, and never reads buttons. */
const LEVELS = {
  easy: { react: .38, block: .18, combo: .15, attack: .45, special: .2 },
  medium: { react: .24, block: .45, combo: .5, attack: .68, special: .5 },
  hard: { react: .15, block: .72, combo: .85, attack: .86, special: .75 },
};
export class Brain {
  constructor(level, random = Math.random) { this.l = LEVELS[level] || LEVELS.medium; this.r = random; this.t = .5; this.hold = { x: 0, down: false, block: false, run: false }; this.holdT = 0; this.seen = null; this.queue = []; }
  think(me, o, match, dt) {
    const l = this.l, r = this.r, d = Math.abs(o.x - me.x), dir = Math.sign(o.x - me.x) || 1;
    const out = { x: 0, down: false, block: false, run: false, jump: false, press: [] };
    this.t -= dt; this.holdT -= dt;

    /* notice a threat once per attack */
    const shot = match.shots.find(s => s.owner === o && Math.abs(s.x - me.x) < 3);
    const strike = match.strikes.find(s => s.owner === o && Math.abs(s.x - me.x) < .7);
    const threat = strike || shot || (o.state === 'attack' && o.move.on && d < (o.move.lunge?.[2] > 8 ? 4.5 : 1.9) ? o : null);
    const id = threat === o ? o.move : threat;
    if (threat && id !== this.seen) { this.seen = id; this.plan = { at: l.react * (.7 + r() * .6), act: r() < l.block ? (strike ? 'escape' : r() < .18 ? 'dodge' : 'block') : null }; }
    if (!threat) this.seen = null;
    if (this.plan && (this.plan.at -= dt) <= 0) {
      const p = this.plan; this.plan = null;
      if (p.act === 'dodge') out.press.push('dodge');
      else if (p.act === 'escape') { this.hold = { x: -dir, down: false, block: false, run: false }; this.holdT = .35; }
      else if (p.act === 'block') { this.hold = { x: 0, down: o.move?.height === 'low', block: true, run: false }; this.holdT = .42; }
    }

    /* finish a combo after a hit connects */
    if (me.state === 'attack' && me.landed) {
      if (!this.chained || this.chained !== me.move) {
        this.chained = me.move;
        if (r() < l.combo) {
          const next = { lp: 'lk', cp: 'hk', lk: 'hp', hp: 'hk', hook: 'sp', hk: 'sp' }[me.key];
          if (next) out.press.push(next);
        }
      }
    } else if (me.state !== 'attack') this.chained = null;

    if (this.t <= 0 && me.neutral && this.holdT <= 0) {
      this.t = l.react * (.8 + r());
      const q = r();
      if (me.meter >= 100 && d < 3 && r() < l.special) out.press.push('ult');
      else if (o.y > .4 && d < 1.7 && q < l.block + .15) { out.down = true; out.press.push('hp'); }
      else if (d > 2.6) {
        if (me.meter >= 35 && me.cool <= 0 && r() < l.special * .55) out.press.push('sp');
        else { this.hold = { x: dir, down: false, block: false, run: q < .45 }; this.holdT = .3 + r() * .3; }
      } else if (d > 1.35) {
        if (q < l.attack * .4) out.press.push(r() < .5 ? 'hk' : 'lk');
        else if (q < l.attack * .5) { out.jump = true; this.hold = { x: dir, down: false, block: false, run: false }; this.holdT = .5; this.queue = [{ at: .28, press: 'hk' }]; }
        else { this.hold = { x: q < .82 ? dir : -dir, down: false, block: false, run: false }; this.holdT = .22 + r() * .25; }
      } else if (q < l.attack) {
        const pool = o.blocking ? (o.low ? ['hp', 'hk', 'lp'] : ['sweep', 'sweep', 'lp']) : ['lp', 'lp', 'lk', 'hp', 'hk', 'sweep'];
        const pick = pool[r() * pool.length | 0];
        if (pick === 'sweep') { out.down = true; out.press.push('hk'); } else out.press.push(pick);
      } else { this.hold = { x: -dir, down: false, block: q > .9, run: false }; this.holdT = .25; }
    }
    for (let i = this.queue.length - 1; i >= 0; i--) if ((this.queue[i].at -= dt) <= 0) { out.press.push(this.queue[i].press); this.queue.splice(i, 1); }
    if (this.holdT > 0) { out.x = this.hold.x; out.down ||= this.hold.down; out.block = this.hold.block; out.run = this.hold.run; }
    return out;
  }
}
