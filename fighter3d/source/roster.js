export const UNIVERSES = [
  { name: 'Veiled Valley', tag: 'Shinobi of the hidden paths', arena: 'valley' },
  { name: 'World Circuit', tag: 'Martial arts champions', arena: 'colosseum' },
  { name: 'Celestial Reach', tag: 'Warriors beyond the sky', arena: 'celestial' },
];
/* id, name, title, [health, attack, defence, speed] out of 10, colour, costume colours [cloth, second, leather, trim, metal], hair */
const R = [
  ['ryuzen', 'RYUZEN', 'The Unbreakable', [8, 8, 7, 7], '#ff7a22', ['#7e1f16', '#22212a', '#2c1c14', '#c99a48', '#8b8f99'], '#541c10'],
  ['shinrei', 'SHINREI', 'The Silent Blade', [6, 7, 5, 10], '#8f7bff', ['#141a30', '#2b2450', '#16141c', '#8a86b8', '#6c7290'], '#100e18'],
  ['reigo', 'REIGO', 'The Determined', [8, 9, 6, 8], '#ffd060', ['#56482f', '#b8a887', '#2a2018', '#8c2a1c', '#777'], '#17100b'],
  ['nejiro', 'NEJIRO', 'The Prodigy', [7, 6, 10, 7], '#3fe0d0', ['#c3c9cf', '#23384a', '#1c2630', '#2a7f86', '#7d8f9c'], '#2a201a'],
  ['raiden', 'RAIDEN', 'The Lone Star', [7, 7, 6, 8], '#e0305f', ['#2c0d1d', '#111016', '#191016', '#8a2846', '#55505c'], '#b4b4c4'],
  ['kaizen', 'KAIZEN', 'The Wandering Master', [7, 7, 8, 6], '#55c8ff', ['#8a5a2a', '#3d4a35', '#4a3020', '#d8c49a', '#888'], '#aaa49c'],
  ['kairo', 'KAIRO', 'The Inferno Striker', [7, 10, 5, 8], '#ff4a10', ['#7a120a', '#c8641a', '#1a1210', '#e0a030', '#5a4a44'], '#8a2408'],
  ['darius', 'DARIUS', 'The Silent Combatant', [10, 9, 8, 3], '#e8b070', ['#2d2a26', '#141416', '#3a2416', '#8a6a40', '#6e6a66'], '#120e0c'],
  ['vanguard', 'VANGUARD', 'The Iron Commander', [9, 7, 9, 5], '#8fd858', ['#3a4430', '#232830', '#1c1a16', '#b0a478', '#4e5a58'], '#60503a'],
  ['zorvax', 'ZORVAX', 'The Dark Overlord', [9, 9, 8, 4], '#b23cff', ['#1c0e2a', '#3a0a40', '#140c1a', '#6a5090', '#2c2438'], '#c4c4d8'],
  ['auron', 'AURON', 'The Celestial Warrior', [8, 8, 7, 8], '#ffe27a', ['#e8e2d0', '#1f2f5a', '#5a3a22', '#d0a840', '#e0c888'], '#b07c3c'],
  ['veyron', 'VEYRON', 'The Prideful Conqueror', [8, 10, 7, 6], '#ff3b3b', ['#5a0c12', '#141014', '#1a1012', '#a87838', '#3a3036'], '#48080c'],
  ['kael', 'KAEL', 'The Time Guardian', [7, 8, 7, 7], '#36f0c0', ['#12363a', '#1c1c22', '#3a281a', '#c0a060', '#aab4bc'], '#241810'],
  ['rhaizen', 'RHAIZEN', 'The Hidden Power', [7, 8, 7, 8], '#c890ff', ['#4a4658', '#1a1820', '#241c24', '#b8b0c8', '#726c80'], '#7a6e74'],
  ['zayron', 'ZAYRON', 'The Ultimate Fusion', [8, 9, 8, 8], '#ffc23a', ['#173a78', '#181626', '#201820', '#d0a038', '#c8ccd8'], '#241c2c'],
];
export const CHARS = R.map(([id, name, title, stats, color, [cloth, second, leather, trim, metal], hair], i) => {
  const [hp, atk, def, spd] = stats;
  return { id, name, title, stats, color, cloth, second, leather, trim, metal, hair, universe: i / 5 | 0,
    hp: 160 + hp * 10, attack: .8 + atk * .03, defence: 1.18 - def * .03, speed: .72 + spd * .045 };
});
