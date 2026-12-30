export const UNIVERSES = ['Dojo Circuit', 'Hidden Paths', 'Skyforce', 'Steel Order'];
// name, title, body(m/f), cloth, accent, hair, hp, speed, special(w=projectile,l=lunge), special name, damage, weapon length
const R = [
 ['BRAM','Iron Palm','m','#e8e2d4','#7a1f1f','#2a1a12',220,1,'w','Temple Bell',16,0],
 ['SOLENNE','Ring Tactician','f','#243d2e','#d8b04a','#101010',204,1.1,'l','Gilded Rush',15,0],
 ['OKORO','Harbour Boxer','m','#14304a','#e8742a','#0c0a09',236,.94,'l','Anchor Drive',20,0],
 ['PILAR','Flamenco Kicker','f','#5a0f22','#f2c9a0','#3a1408',200,1.14,'w','Red Fan',14,0],
 ['VOSK','The Warden','m','#22232a','#8a3ad0','#888890',248,.88,'l','Iron Verdict',22,0],
 ['TAMSIN','Lantern Scout','f','#3c3550','#ffd36a','#c8a878',198,1.16,'w','Lantern Dart',13,0],
 ['RUNE','Frost Courier','m','#c9dde6','#2f7f9f','#e8f0f4',208,1.08,'w','Hoarfrost',17,0],
 ['MIRREN','Root Binder','f','#35421f','#b58a4a','#4a2f18',226,.96,'l','Bramble Surge',18,0],
 ['CASSIAN','Ink Strategist','m','#1b1b22','#d8d8d0','#1a1a2a',212,1.04,'w','Ink Lance',16,0],
 ['NOOR','Mirage Dancer','f','#4a2a55','#4ee0c0','#140c18',196,1.15,'l','Heat Shimmer',14,0],
 ['HALVARD','Thunder Smith','m','#4a3a2a','#ffe25a','#b0602a',240,.92,'w','Anvil Bolt',20,0],
 ['IXCHEL','Comet Pilot','f','#0f4a48','#ff7ab0','#231018',202,1.12,'l','Comet Tail',16,0],
 ['QUILL','Gravity Monk','m','#b86a20','#3a2060','#d8d0c0',228,.98,'w','Heavy Star',18,0],
 ['ZURI','Solar Cadet','f','#e8e0c0','#e0501a','#2a120a',206,1.08,'w','Sunspot',15,0],
 ['MORROW','Void Regent','m','#101018','#e03050','#404058',232,1,'l','Eclipse Step',19,0],
 ['ALDRIC','Oath Greatsword','m','#4a5260','#c8a050','#7a5a30',244,.9,'l','Oathcleave',22,1.15],
 ['SEREN','Twin Fang','f','#1f2a44','#b0c8e0','#d0d4e0',200,1.14,'l','Crosswind',15,.6],
 ['KOJO','Reed Saber','m','#203a30','#e8e8d8','#0c0c0c',210,1.08,'w','Reed Arc',16,.85],
 ['BRIAR','Thorn Rapier','f','#3a1028','#60d080','#8a1c1c',204,1.1,'l','Needle Waltz',17,.9],
 ['GARRET','Shield Captain','m','#263c6a','#d8d8d8','#a07040',246,.93,'w','Aegis Throw',17,.7],
];
export const CHARS = R.map(([name,title,b,cloth,accent,hair,hp,speed,type,sn,dmg,blade], i) => ({
  id: name.toLowerCase(), name, title, female: b === 'f', cloth, accent, hairColor: hair, hp, speed, type, sn, dmg, blade,
  universe: Math.floor(i / 5), color: accent, special: 's_' + name.toLowerCase(), ultimate: i % 2 ? 'tempest' : 'phoenix', un: sn + ' Finale'
}));
