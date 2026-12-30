import re
def edit(f, old, new, n=1):
    s=open(f).read(); assert old in s,(f,old); open(f,'w').write(s.replace(old,new,n))
s=open('sim.js').read()
a=s.index('export const ROSTER = {'); b=s.index('\n};',a)+3
s=s[:a]+"""export const ROSTER = Object.fromEntries(CHARS.map(c => [c.id, c]));
for (const c of CHARS) MOVES[c.special] = c.type === 'w' ? { ...MOVES.wave, dmg: c.dmg, cool: c.dmg / 10 } : { ...MOVES.storm, dmg: c.dmg, lunge: [.36, .54, 14 * c.speed] };
"""+s[b:]
open('sim.js','w').write("import { CHARS } from './roster.js';\n"+s)
edit('sim.js',"{ dmg: 16, hit: .55","{ dmg: MOVES[s.owner.info.special].dmg || 16, hit: .55")
s=open('main.js').read()
a=s.index('const LOOK = {'); b=s.index('\n};',a)+3
s=s[:a]+"""const LOOK = Object.fromEntries(CHARS.map(c => [c.id, { base: c.female ? 'nyra' : 'kael', hair: c.female ? ['nyra_hair'] : c.hp % 4 ? ['kael_hair'] : ['kael_hair', 'kael_beard'],
  hairColor: c.hairColor, cloth: c.cloth, second: c.accent, trim: c.accent, glow: c.accent, female: c.female, blade: c.blade }]));"""+s[b:]
s=s.replace("const out = {};\n    for (const id of Object.keys(LOOK)) {\n      const look = LOOK[id], model = A[id].scene,","const cache = {};\n    const make = id => {\n      if (cache[id]) return cache[id];\n      const look = LOOK[id], model = cloneSkinned(A[look.base].scene),")
s=s.replace("mesh.material.color.set(look.hairColor); mesh.material.side","mesh.material = mesh.material.clone(); mesh.material.color.set(look.hairColor); mesh.material.side")
s=s.replace("o.material.color.set(look.hairColor);","{ o.material = o.material.clone(); o.material.color.set(look.hairColor); }")
s=s.replace("out[id] = { rig, model, clips, glow };\n    }\n    onProgress(1);\n    return out;","""if (look.blade && bones.hand_r) {
        const sword = new THREE.Mesh(new THREE.BoxGeometry(.06, look.blade, .015), new THREE.MeshStandardMaterial({ color: '#d8e0ea', metalness: .9, roughness: .25 }));
        sword.geometry.translate(0, look.blade / 2, 0); sword.castShadow = true;
        model.updateMatrixWorld(true); sword.scale.setScalar(1 / bones.hand_r.getWorldScale(V(0, 0, 0)).x); sword.rotation.x = Math.PI / 2; bones.hand_r.add(sword);
      }
      return cache[id] = { rig, model, clips, glow };
    };
    onProgress(1);
    return make;""")
s=re.sub(r"const playerId = .*\n","let playerId, cpuId;\n",s)
s=s.replace("chars = assets; qualityName","const pick = opts.demo ? ['bram', 'seren'] : await select(env, assets, Animator, localStorage.getItem('duel.pick'));\n      if (dead) return;\n      [playerId, cpuId] = pick; try { localStorage.setItem('duel.pick', playerId); } catch {}\n      chars = { [playerId]: assets(playerId), [cpuId]: assets(cpuId) }; qualityName")
s=s.replace("localStorage.getItem('duel.pick'));","(() => { try { return localStorage.getItem('duel.pick'); } catch { return null; } })());")
s=s.replace("f.id === 'kael' ? 'Chest_Open' : 'Idle_FoldArms_Loop'","f === match.f[0] ? 'Chest_Open' : 'Idle_FoldArms_Loop'").replace("loop: f.id !== 'kael'","loop: f !== match.f[0]")
s=s.replace("f.id === 'kael' ? 'Chest_Open' : 'Yes'","f === match.f[0] ? 'Chest_Open' : 'Yes'").replace("e.a.id === 'kael' && e.m.special ? '#ff6a1a'","e.m.special ? e.a.info.color")
s="import { CHARS } from './roster.js';\nimport { select } from './select.js';\nimport { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';\n"+s
open('main.js','w').write(s)
g='../../games.html'; s=open(g,encoding='utf-8',newline='').read()
s,n=re.subn(r"\{k:'fighter',label:'Your fighter'.*?\]\},(?=\{k:'level')","",s); assert n==1
open(g,'w',encoding='utf-8',newline='').write(s)
