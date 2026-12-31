/* Every sound is synthesised, so there are no audio files to license. */
let ac, out, noiseBuf;
function ctx() {
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    ac = new A(); out = ac.createDynamicsCompressor(); out.threshold.value = -12; out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function tone(f, to, dur, vol, type = 'sine', delay = 0) {
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur);
}
function noise(dur, vol, type, f, to = f, delay = 0) {
  const t = ac.currentTime + delay, s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; q.type = type; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(q).connect(g).connect(out); s.start(t); s.stop(t + dur);
}
const FX = {
  whoosh: v => noise(.16, .1 * v, 'bandpass', 500, 2200),
  punch: () => { noise(.09, .3, 'lowpass', 2600, 300); tone(190, 60, .11, .22); },
  heavy: () => { noise(.2, .4, 'lowpass', 1800, 120); tone(130, 36, .28, .36); tone(70, 30, .3, .2, 'triangle'); },
  block: () => { noise(.06, .18, 'highpass', 2500); tone(720, 380, .09, .08, 'square'); },
  parry: () => { tone(1400, 1100, .35, .1, 'triangle'); tone(2100, 1900, .45, .07); },
  thud: () => { noise(.25, .3, 'lowpass', 500, 80); tone(80, 30, .25, .25); },
  charge: () => { tone(180, 620, .4, .06, 'sawtooth'); noise(.4, .08, 'bandpass', 300, 1800); },
  fire: () => { noise(.8, .25, 'lowpass', 2000, 250); tone(160, 60, .6, .1, 'sawtooth'); },
  zap: () => { noise(.3, .3, 'highpass', 3000, 900); for (let i = 0; i < 6; i++) tone(2400 - i * 250, 90, .07, .07, 'sawtooth', i * .025); tone(60, 28, .5, .3); },
  boom: () => { noise(.8, .45, 'lowpass', 1100, 60); tone(90, 28, .9, .4); },
  ult: () => { tone(60, 420, .65, .14, 'sawtooth'); noise(.7, .15, 'bandpass', 200, 3000); },
  gong: () => { for (const [f, v] of [[98, .22], [147, .12], [233, .07], [392, .04]]) tone(f, f * .98, 1.5, v, 'triangle'); noise(.2, .12, 'lowpass', 900, 100); },
  fight: () => { tone(220, 440, .18, .14, 'sawtooth'); tone(330, 660, .25, .12, 'square', .06); noise(.3, .2, 'lowpass', 3000, 200); },
  ko: () => { noise(1.4, .5, 'lowpass', 900, 50); tone(150, 30, 1.3, .4); },
  win: () => [262, 330, 392, 523].forEach((f, i) => tone(f, f, .5, .09, 'triangle', i * .14)),
  wind: () => { noise(.6, .26, 'bandpass', 350, 2600); noise(.45, .12, 'highpass', 3000, 6000, .08); },
  firewind: () => { FX.wind(); FX.fire(); },
  lightning: () => FX.zap(),
  shadow: () => { tone(320, 40, .6, .18, 'triangle'); noise(.5, .14, 'lowpass', 600, 60); },
  illusion: () => { for (let i = 0; i < 4; i++) tone(620 + i * 140, 310 + i * 90, .4, .045, 'sine', i * .07); },
  force: () => { noise(.3, .3, 'lowpass', 900, 70); tone(95, 34, .4, .3); },
  energy: () => { tone(260, 1040, .35, .08, 'triangle'); tone(520, 1560, .35, .05); noise(.3, .08, 'bandpass', 900, 2800); },
  tech: () => { tone(880, 110, .25, .09, 'square'); noise(.18, .18, 'bandpass', 1600, 500); },
  dark: () => { tone(72, 44, 1, .24, 'sawtooth'); tone(77, 46, 1, .2, 'sawtooth'); noise(.8, .12, 'lowpass', 400, 90); },
  celestial: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, .9, .055, 'sine', i * .05)),
  destruct: () => { FX.boom(); noise(.3, .3, 'highpass', 1500, 400); },
  time: () => { for (let i = 0; i < 6; i++) tone(1500 - i * 180, 1500 - i * 180, .16, .06, 'sine', i * .09); tone(200, 60, .9, .14); },
  awaken: () => { tone(55, 440, 1.1, .2, 'sawtooth'); noise(1, .16, 'bandpass', 150, 4000); FX.celestial(); },
  fusion: () => { FX.awaken(); tone(330, 1320, .9, .06, 'square'); },
  swing: () => { noise(.14, .14, 'bandpass', 2200, 6500); },
  /* battle score: 32 steps of drums, bass and a sparse lead, keyed per arena */
  music: ([step, key]) => {
    FX.drum(step % 8);
    const root = [55, 61.7, 49][key], note = n => root * 2 ** (n / 12);
    if (step % 4 === 0) { const n = [0, 0, -2, -5, 0, 3, -2, -5][step / 4]; tone(note(n), note(n), .46, .075, 'sawtooth'); tone(note(n + 12), note(n + 12), .46, .035, 'triangle'); }
    const lead = [12, , , 19, , 17, , , 15, , , 12, , 14, 15, , 12, , , 22, , 19, , , 17, , 15, , 14, , 10, ][step];
    if (lead !== undefined) tone(note(lead + 12), note(lead + 12), .32, .028, 'triangle');
  },
  drum: step => { if ([0, 3, 4, 6].includes(step)) { tone(step ? 92 : 74, 42, .22, step ? .07 : .11); noise(.06, .03, 'lowpass', 400); } else noise(.03, .012, 'highpass', 5000); },
};
export const audio = {
  unlock() { ctx(); },
  play(name, v = 1) { if (!ctx() || ac.state !== 'running') return; FX[name]?.(v); },
  hush() { ac?.suspend(); },
};
