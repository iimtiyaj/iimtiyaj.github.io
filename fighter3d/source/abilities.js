/* Every fighter's two specials and ultimate, described as data the combat simulation executes.
   Times are seconds into the move. */
const special = o => ({ dur: .8, cost: 30, cool: 2.2, rank: 6, special: true, height: 'mid', hit: .55, block: .28, push: 3, heavy: true, bone: ['hand_r', 'lowerarm_r'], r: .32, dmg: 14, ...o });
const ultimate = o => special({ cost: 100, cool: 0, rank: 9, ultimate: true, dur: 1.4, ...o });
const windows = (from, n, gap, len) => Array.from({ length: n }, (_, i) => [from + i * gap, from + i * gap + len]);
/* scripted follow-up of a cinematic ultimate: [time, clip-move, damage] */
const beats = list => list.map(([at, clip, dmg]) => ({ at, clip, dmg }));
const opener = o => ultimate({ clip: 'rush', dur: 1.1, on: [.38, .66], lunge: [.34, .64, 11], r: .45, dmg: 8, hit: 1, ...o });

export const KITS = {
  ryuzen: {
    s1: special({ name: 'Wind Blade', info: 'Fast crescent of cutting air', clip: 'slashFlat', dur: .7, shots: [{ at: .3, style: 'crescent', speed: 11, dmg: 13 }], elem: 'wind', range: 9 }),
    s2: special({ name: 'Cyclone Heel', info: 'Rising spin kick wrapped in fire', clip: 'spinKick', dur: .95, multi: [[.28, .4], [.52, .64], [.76, .88]], dmg: 6, bone: ['foot_r', 'calf_r'], lunge: [.15, .7, 4], hop: [.18, 3.4], launch: 3.8, elem: 'fire', range: 2.2 }),
    ult: opener({ name: 'Tempest Pyre', info: 'Wind feeds flame in a four-blow storm', elem: 'firewind', beats: beats([[.05, 'slash', 8], [.4, 'spinKick', 10], [1.0, 'uppercut', 10], [1.6, 'doublePalm', 18]]) }),
  },
  shinrei: {
    s1: special({ name: 'Thunder Dash', info: 'Electric blade rush that passes through', clip: 'rush', dur: .75, on: [.3, .52], lunge: [.28, .5, 17], through: true, dmg: 15, r: .45, elem: 'lightning', range: 5, ghost: true }),
    s2: special({ name: 'Umbral Step', info: 'Vanish into shadow, strike from behind', clip: 'slash', dur: .72, teleport: { at: .2, gap: -.95 }, on: [.34, .48], dmg: 13, r: .42, elem: 'shadow', range: 9, cool: 2.8 }),
    ult: ultimate({ name: 'Black Storm', info: 'Night falls, then five bolts hunt the rival', clip: 'castUp', dur: 2.3, strikes: [.8, 1.05, 1.3, 1.55, 1.95], strikeDmg: 10, dim: .55, elem: 'lightning' }),
  },
  reigo: {
    s1: special({ name: 'Hundred Knuckles', info: 'A blur of five straight punches', clip: 'flurry', dur: .95, multi: windows(.16, 5, .13, .08), dmg: 4, hit: .3, push: .9, lunge: [.1, .7, 3.2], bone: ['hand_l', 'hand_r'], elem: 'force', range: 2 }),
    s2: special({ name: 'Skybreaker Knee', info: 'Leaping knee that launches', clip: 'knee', dur: .75, on: [.16, .46], hop: [.14, 4.8], lunge: [.14, .4, 5], bone: ['calf_r', 'foot_r'], r: .4, dmg: 15, launch: 5.2, elem: 'force', range: 2.4 }),
    ult: opener({ name: 'Unbroken Will', info: 'Six-blow finishing barrage', elem: 'force', beats: beats([[.05, 'lp', 5], [.3, 'hook', 6], [.62, 'knee', 7], [1.0, 'hk', 8], [1.55, 'spinKick', 9], [2.15, 'uppercut', 17]]) }),
  },
  nejiro: {
    s1: special({ name: 'Needle Point', info: 'Concentrated lance that stuns', clip: 'palm', dur: .72, shots: [{ at: .34, style: 'lance', speed: 15, dmg: 11, stun: .9 }], elem: 'energy', range: 9 }),
    s2: special({ name: 'Mirror Guard', info: 'Stance that turns a hit into a counter', clip: 'counter', dur: .75, cost: 20, counter: [.05, .55], reply: { clip: 'doublePalm', dmg: 18 }, elem: 'energy', range: 2 }),
    ult: ultimate({ name: 'Sevenfold Seal', info: 'Sensing field that bursts and drains energy', clip: 'castUp', dur: 1.5, area: [{ at: .7, radius: 3.4, dmg: 18, push: 2 }, { at: 1.0, radius: 3.8, dmg: 22, launch: 5, drain: 60 }], elem: 'energy' }),
  },
  raiden: {
    s1: special({ name: 'Phantom Trio', info: 'Illusions strike in sequence', clip: 'flurry', dur: 1.0, multi: windows(.2, 3, .2, .1), dmg: 6, hit: .34, push: .8, lunge: [.12, .72, 5.5], bone: ['hand_l', 'hand_r'], r: .42, elem: 'illusion', ghost: true, range: 3 }),
    s2: special({ name: 'False Step', info: 'A decoy remains as he reappears behind', clip: 'Melee_Hook', map: [[0, 0], [.2, .1], [.34, .3], [.7, .47]], dur: .7, teleport: { at: .14, gap: -.9, decoy: true }, on: [.32, .46], dmg: 14, r: .4, elem: 'illusion', range: 9, cool: 2.8 }),
    ult: ultimate({ name: 'Nightmare Theatre', info: 'Darkness slows the rival under phantom blows', clip: 'castUp', dur: 2.2, dim: .7, slow: { at: .4, time: 2.6, factor: .35 }, area: [{ at: .9, radius: 9, dmg: 10, push: .2 }, { at: 1.3, radius: 9, dmg: 10, push: .2 }, { at: 1.75, radius: 9, dmg: 22, launch: 5 }], elem: 'illusion', ghost: true }),
  },
  kaizen: {
    s1: special({ name: 'Spirit Sphere', info: 'Steady energy projectile', clip: 'charge', dur: .85, shots: [{ at: .42, style: 'orb', speed: 8.5, dmg: 15 }], elem: 'energy', range: 9 }),
    s2: special({ name: 'Crane Wheel', info: 'Travelling double spin kick', clip: 'spinKick', dur: .95, multi: [[.28, .42], [.52, .68]], dmg: 9, bone: ['foot_r', 'calf_r'], lunge: [.15, .75, 4.6], hop: [.18, 2.6], elem: 'wind', range: 2.6 }),
    ult: ultimate({ name: 'Mountain Heart', info: 'A single concentrated torrent', clip: 'charge', map: [[0, 0], [.7, .42], [1.6, .65], [1.9, .9]], dur: 1.9, beam: { from: .72, to: 1.55, tick: .12, dmg: 7, width: .22 }, elem: 'energy' }),
  },
  kairo: {
    s1: special({ name: 'Blaze Fist', info: 'Charging flame straight', clip: 'rush', dur: .8, on: [.3, .54], lunge: [.28, .52, 11], dmg: 17, r: .42, elem: 'fire', range: 4 }),
    s2: special({ name: 'Fire Tide', info: 'Low wave of flame: block low or jump', clip: 'groundPunch', dur: .85, shots: [{ at: .36, style: 'wave', speed: 7, dmg: 14, low: true }], elem: 'fire', range: 9 }),
    ult: ultimate({ name: 'Inferno Core', info: 'Detonation around the striker', clip: 'castUp', dur: 1.5, area: [{ at: .55, radius: 1.8, dmg: 10, push: .5 }, { at: 1.0, radius: 3.6, dmg: 38, launch: 6 }], elem: 'fire' }),
  },
  darius: {
    s1: special({ name: 'Iron Clutch', info: 'Unblockable grab and slam', clip: 'grab', dur: .9, grab: { from: .22, to: .34, range: 1.25, dmg: 22 }, elem: 'force', range: 1.3, cost: 25 }),
    s2: special({ name: 'Faultline', info: 'Ground shock: jump to escape', clip: 'groundPunch', dur: .95, area: [{ at: .4, radius: 3.6, dmg: 14, ground: true, launch: 3.6 }], elem: 'force', range: 3.4 }),
    ult: opener({ name: 'Titanfall', info: 'Seize, lift and break', elem: 'force', lunge: [.34, .64, 8], beats: beats([[.05, 'grab', 8], [.6, 'knee', 10], [1.2, 'groundPunch', 12], [1.85, 'uppercut', 22]]) }),
  },
  vanguard: {
    s1: special({ name: 'Breach Kick', info: 'Armoured driving kick', clip: 'kickHeavy', map: [[0, 0], [.24, .17], [.38, .34], [.54, .4], [.75, .7]], dur: .75, on: [.26, .48], lunge: [.14, .42, 9], bone: ['foot_r', 'calf_r'], dmg: 16, push: 4.5, elem: 'tech', range: 3 }),
    s2: special({ name: 'Iron Riposte', info: 'Guard stance with a shockwave reply', clip: 'counter', dur: .8, cost: 20, counter: [.05, .6], reply: { clip: 'palm', dmg: 19 }, elem: 'tech', range: 2 }),
    ult: ultimate({ name: 'Command Barrage', info: 'Three advancing shockwaves', clip: 'groundPunch', map: [[0, 0], [.3, .25], [.55, .42], [1.4, .55], [1.8, .9]], dur: 1.8, shots: [{ at: .55, style: 'wave', speed: 8, dmg: 14, low: true }, { at: .95, style: 'crescent', speed: 10, dmg: 14 }, { at: 1.35, style: 'wave', speed: 11, dmg: 22, low: true, big: true }], elem: 'tech' }),
  },
  zorvax: {
    s1: special({ name: 'Void Orbs', info: 'Two slow orbs of dark energy', clip: 'palm', dur: .95, shots: [{ at: .3, style: 'orb', speed: 5.5, dmg: 9 }, { at: .58, style: 'orb', speed: 7, dmg: 9 }], elem: 'dark', range: 9 }),
    s2: special({ name: 'Dominion Grip', info: 'Telekinesis: lift from afar and absorb', clip: 'castUp', dur: .95, area: [{ at: .5, radius: 4.2, dmg: 12, pull: 1.5, launch: 4, heal: 12, unblockable: false }], elem: 'dark', range: 4, cool: 3.5 }),
    ult: ultimate({ name: 'Eclipse Throne', info: 'A singularity drags in, then ruptures', clip: 'castUp', map: [[0, 0], [.5, .5], [1.9, .7], [2.1, .9]], dur: 2.1, dim: .5, vortex: { from: .5, to: 1.5, strength: 3.2 }, area: [{ at: 1.55, radius: 3.2, dmg: 48, launch: 6 }], elem: 'dark' }),
  },
  auron: {
    s1: special({ name: 'Dawn Bolt', info: 'Quick celestial blast', clip: 'palm', dur: .66, cost: 25, shots: [{ at: .26, style: 'orb', speed: 12, dmg: 12 }], elem: 'celestial', range: 9 }),
    s2: special({ name: 'Halo Ascent', info: 'Spiralling rise into the air', clip: 'spinKick', dur: .9, multi: [[.28, .42], [.52, .66]], dmg: 9, bone: ['foot_r', 'calf_r'], hop: [.16, 5.2], lunge: [.14, .5, 3], launch: 5, elem: 'celestial', range: 2 }),
    ult: ultimate({ name: 'Ascension', info: 'Transforms: faster and stronger for 9 seconds', clip: 'castUp', dur: 1.3, area: [{ at: .7, radius: 2.4, dmg: 16, launch: 4.5 }], buff: { at: .7, time: 9, attack: 1.3, speed: 1.3, heal: 25 }, elem: 'celestial' }),
  },
  veyron: {
    s1: special({ name: 'Ruin Burst', info: 'Point-blank explosion', clip: 'doublePalm', dur: .75, area: [{ at: .3, radius: 1.7, dmg: 17, launch: 3.8 }], elem: 'destruct', range: 1.6 }),
    s2: special({ name: 'Crushing Descent', info: 'Leap and slam the ground', clip: 'airSmash', dur: .95, hop: [.12, 6], lunge: [.12, .6, 4.5], area: [{ at: .72, radius: 1.6, dmg: 19, launch: 3 }], elem: 'destruct', range: 3 }),
    ult: ultimate({ name: 'Annihilation', info: 'A vast sphere that hits repeatedly', clip: 'charge', map: [[0, 0], [.6, .3], [.9, .5], [1.3, .65], [1.6, .9]], dur: 1.6, shots: [{ at: .9, style: 'nova', speed: 4.6, dmg: 17, hits: 3 }], elem: 'destruct' }),
  },
  kael: {
    s1: special({ name: 'Stasis Cut', info: 'Blade wave that slows time for the rival', clip: 'slash', dur: .75, shots: [{ at: .32, style: 'crescent', speed: 9, dmg: 10, slow: { time: 2.2, factor: .5 } }], elem: 'time', range: 9 }),
    s2: special({ name: 'Temporal Dash', info: 'Skips through time, sword first', clip: 'thrust', dur: .7, on: [.26, .46], lunge: [.2, .34, 24], through: true, r: .55, dmg: 15, elem: 'time', ghost: true, range: 4 }),
    ult: ultimate({ name: 'Broken Hour', info: 'Nearly stops time, then three cuts', clip: 'castUp', map: [[0, 0], [.4, .4], [.8, .9]], dur: .8, slow: { at: .4, time: 3.6, factor: .08 }, elem: 'time', then: { at: .8, beats: beats([[.1, 'slash', 11], [.55, 'slashFlat', 11], [1.1, 'thrust', 26]]) } }),
  },
  rhaizen: {
    s1: special({ name: 'Echo Counter', info: 'Reads the blow and answers harder', clip: 'counter', dur: .7, cost: 20, counter: [.04, .52], reply: { clip: 'uppercut', dmg: 20 }, elem: 'awaken', range: 2 }),
    s2: special({ name: 'Pulse Burst', info: 'Shockwave that clears space', clip: 'doublePalm', dur: .7, area: [{ at: .28, radius: 2, dmg: 13, push: 6 }], elem: 'awaken', range: 1.9 }),
    ult: ultimate({ name: 'Hidden Power', info: 'Awakens: far faster and stronger for 10 seconds', clip: 'castUp', dur: 1.2, area: [{ at: .6, radius: 2.6, dmg: 18, launch: 4.5 }], buff: { at: .6, time: 10, attack: 1.35, speed: 1.4, heal: 0 }, elem: 'awaken' }),
  },
  zayron: {
    s1: special({ name: 'Twin Stream', info: 'Gold and azure bolts in turn', clip: 'flurry', dur: .85, shots: [{ at: .24, style: 'orb', speed: 11, dmg: 8, color: '#ffc23a' }, { at: .48, style: 'orb', speed: 11, dmg: 8, color: '#3aa0ff' }], elem: 'fusion', range: 9 }),
    s2: special({ name: 'Comet Chain', info: 'Aerial rush of linked blows', clip: 'airKickLong', dur: .95, multi: windows(.2, 3, .2, .14), dmg: 7, hop: [.14, 4.6], lunge: [.14, .75, 5], bone: ['foot_r', 'calf_r'], r: .4, elem: 'fusion', ghost: true, range: 3 }),
    ult: ultimate({ name: 'Convergence', info: 'Two energies fused into one vast beam', clip: 'doublePalm', map: [[0, 0], [.8, .24], [1.9, .42], [2.2, .7]], dur: 2.2, beam: { from: .85, to: 1.75, tick: .11, dmg: 7, width: .38, dual: true }, dim: .35, elem: 'fusion' }),
  },
};

/* normal attacks differ by fighting school */
export const STYLES = {
  ryuzen: { hp: 'palm', hk: 'spinKick' }, shinrei: { lp: 'slashFlat', hp: 'slash' }, reigo: { lk: 'knee', hk: 'axeKick' },
  nejiro: { lp: 'palm', hp: 'doublePalm' }, raiden: { hp: 'backfist', hk: 'axeKick' }, kaizen: { hp: 'palm', hk: 'spinKick' },
  kairo: { hp: 'hook', hk: 'axeKick' }, darius: { lp: 'elbow', hp: 'hammer', lk: 'knee' }, vanguard: { lp: 'elbow', hp: 'hook' },
  zorvax: { lp: 'backfist', hp: 'doublePalm' }, auron: { hk: 'spinKick' }, veyron: { hp: 'hammer', lp: 'hook' },
  kael: { lp: 'slashFlat', hp: 'slash', hk: 'thrust' }, rhaizen: { lp: 'backfist', lk: 'knee' }, zayron: { hp: 'palm', hk: 'spinKick' },
};
