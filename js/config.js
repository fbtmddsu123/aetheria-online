/* =========================================================
   AETHERIA ONLINE — world constants, terrain math, classes,
   skills, monsters and quest chain.
   ========================================================= */

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const angleDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/* ---------------- World ---------------- */
export const WORLD = {
  radius: 112,
  spawn: {x: 0, z: 16.5},
  fountain: {x: 0, z: 0, r: 2.6, healRadius: 7.5},
  bossPos: {x: 0, z: 76},
  arenaRadius: 20,
  lavaPools: [
    {x: 9.5, z: 69.5, r: 2.7}, {x: -9.5, z: 69.5, r: 2.7},
    {x: 9.5, z: 82.5, r: 2.7}, {x: -9.5, z: 82.5, r: 2.7}
  ]
};

export const ZONES = [
  {id: 'town',    name: '성소의 성채',      en: 'Sanctuary Town',  cx: 0,   cz: 0,   r: 30, color: '#e2b96b', mapColor: '#8e7c52', ground: [0.40, 0.48, 0.30]},
  {id: 'plains',  name: '에메랄드 평원',     en: 'Emerald Plains',  cx: 64,  cz: -22, r: 40, color: '#5fe08a', mapColor: '#2f8a4c', ground: [0.125, 0.40, 0.195]},
  {id: 'ruins',   name: '고대 유적지',       en: 'Ancient Ruins',   cx: -62, cz: -24, r: 40, color: '#b9a7ff', mapColor: '#6c6580', ground: [0.205, 0.195, 0.25]},
  {id: 'caldera', name: '심연의 화산 지대',  en: 'Abyssal Caldera', cx: 0,   cz: 76,  r: 38, color: '#ff7a3c', mapColor: '#7a2f1f', ground: [0.065, 0.028, 0.024]}
];

export function zoneWeights(x, z) {
  const w = ZONES.map(zn => {
    const d = Math.hypot(x - zn.cx, z - zn.cz);
    return Math.max(0.0001, 1 - d / (zn.r * 1.6));
  });
  const sum = w[0] + w[1] + w[2] + w[3];
  return w.map(v => v / sum);
}

export function zoneIndexAt(x, z) {
  const w = zoneWeights(x, z);
  let best = 0;
  for (let i = 1; i < 4; i++) if (w[i] > w[best]) best = i;
  return best;
}

export function terrainHeight(x, z) {
  const dTown = Math.hypot(x, z);
  const dCal = Math.hypot(x, z - WORLD.bossPos.z);
  // rolling hills
  const base = Math.sin(x * 0.052) * 1.5 + Math.cos(z * 0.047) * 1.4 + Math.sin((x + z) * 0.031) * 2.1 + Math.sin(x * 0.12 - z * 0.09) * 0.45;
  const ft = smoothstep(21, 36, dTown);
  const fc = smoothstep(19, 29, dCal);
  let h = (base + 0.9) * ft * fc;
  // caldera rim bowl
  h += Math.exp(-Math.pow((dCal - 31) / 6.5, 2)) * 8.5;
  // outer boundary mountains
  const dB = Math.hypot(x, z);
  h += smoothstep(98, 122, dB) * 16;
  return h;
}

/* ---------------- Experience ---------------- */
export const xpForLevel = lvl => Math.round(80 * Math.pow(lvl, 1.45));
export const MAX_LEVEL = 30;

/* ---------------- Classes ---------------- */
export const CLASSES = {
  blade: {
    id: 'blade', name: '검사', en: 'Blade', role: '근접 폭딜 · 3단 콤보',
    desc: '무거운 대검으로 3단 콤보를 꽂아 넣는 근접 딜러. 돌진 베기로 파고들고 회전 참격으로 주위를 쓸어 버린다.',
    color: '#ff6a5e', accent: 0xff5a4a,
    base: {hp: 220, hpPer: 27, mp: 70, mpPer: 6, atk: 25, atkPer: 3.5, def: 7, defPer: 1.2, speed: 8.7},
    weaponName: '강철 대검',
    skills: [
      {id: 'combo', name: '연속 베기', icon: 'sword', cd: 0.42, mp: 0, mult: [1.0, 1.05, 1.6], range: 3.6, arc: 2.1, desc: '3단 근접 콤보 · 3타는 강타'},
      {id: 'dash', name: '돌진 베기', icon: 'dash', cd: 6, mp: 12, mult: 1.75, dist: 8.5, range: 3.4, desc: '전방 8.5m 돌진하며 베어 가르기'},
      {id: 'whirl', name: '회전 참격', icon: 'whirl', cd: 9, mp: 20, mult: 0.72, radius: 4.8, hits: 3, desc: '주위 4.8m를 3회 회전 베기'}
    ]
  },
  mage: {
    id: 'mage', name: '마법사', en: 'Arcane', role: '공간 절단 · 원거리 마법',
    desc: '차원을 순식간에 베어 가르는 「공간 절단」으로 적을 조각내고, 유도 마법탄과 운석 낙하로 광역을 지배하는 공간 마법사.',
    color: '#8f7bff', accent: 0x8a6bff,
    base: {hp: 160, hpPer: 20, mp: 130, mpPer: 12, atk: 27, atkPer: 4.0, def: 4, defPer: 0.8, speed: 8.3},
    weaponName: '비전 스태프',
    skills: [
      {id: 'bolt', name: '유도 마법탄', icon: 'orb', cd: 0.52, mp: 4, mult: 1.1, range: 24, speed: 26, desc: '적을 추적하는 비전 마법탄'},
      {id: 'meteor', name: '운석 낙하', icon: 'meteor', cd: 8, mp: 24, mult: 2.7, radius: 4.2, delay: 0.85, range: 17, desc: '지정 지점에 운석 소환 · 광역 폭발'},
      {id: 'cleave', name: '공간 절단', icon: 'cleave', cd: 9, mp: 26, mult: 0.98, hits: 4, radius: 6.6, range: 16, desc: '전방 공간을 다중 참격으로 4연타 베어 가르기'}
    ]
  },
  ranger: {
    id: 'ranger', name: '레인저', en: 'Ranger', role: '원거리 연사 · 기동',
    desc: '빠른 연사와 백스텝 사격으로 거리를 유지하고, 관통 화살 비로 일직선의 적들을 꿰뚫는 활의 달인.',
    color: '#4fd68a', accent: 0x3fd07a,
    base: {hp: 180, hpPer: 23, mp: 95, mpPer: 9, atk: 23, atkPer: 3.3, def: 5, defPer: 1.0, speed: 9.3},
    weaponName: '바람의 장궁',
    skills: [
      {id: 'shot', name: '빠른 연사', icon: 'arrow', cd: 0.40, mp: 2.5, mult: 0.95, range: 22, speed: 38, desc: '빠르게 날아가는 관통력 높은 화살'},
      {id: 'backstep', name: '백스텝 사격', icon: 'backstep', cd: 6, mp: 10, mult: 1.25, range: 20, dist: 5.5, arrows: 3, desc: '뒤로 5.5m 회피하며 3발 사격'},
      {id: 'volley', name: '관통 화살 비', icon: 'volley', cd: 9, mp: 22, mult: 0.95, length: 16, width: 3.6, delay: 0.6, range: 15, desc: '전방 일직선에 화살 폭우 · 관통'}
    ]
  }
};
export const CLASS_LIST = ['blade', 'mage', 'ranger'];

/* ---------------- Monsters ---------------- */
export const MONSTERS = {
  slime:    {name: '에메랄드 슬라임', lvl: 2,  hp: 62,   atk: 9,  def: 1,  speed: 3.5, xp: 16,  gold: 7,  aggro: 12, radius: 0.95, quest: 'slime',
             attack: {range: 2.0, cd: 1.7, windup: 0.5,  mult: 1.0}, zone: 'plains'},
  goblin:   {name: '고블린 정찰병',   lvl: 4,  hp: 96,   atk: 14, def: 2,  speed: 5.4, xp: 28,  gold: 12, aggro: 15, radius: 0.9,  quest: 'goblin',
             attack: {range: 2.3, cd: 1.4, windup: 0.38, mult: 1.0}, zone: 'plains'},
  wolf:     {name: '굶주린 늑대',     lvl: 6,  hp: 142,  atk: 20, def: 3,  speed: 6.9, xp: 42,  gold: 17, aggro: 17, radius: 1.05, quest: 'wolf',
             attack: {range: 2.9, cd: 1.7, windup: 0.55, mult: 1.15, lunge: 5.5}, zone: 'plains'},
  skeleton: {name: '스켈레톤 기사',   lvl: 9,  hp: 275,  atk: 28, def: 6,  speed: 4.7, xp: 72,  gold: 28, aggro: 16, radius: 1.1,  quest: 'skeleton',
             attack: {range: 3.3, cd: 1.8, windup: 0.65, mult: 1.1, arc: 1.9}, zone: 'ruins'},
  golem:    {name: '아케인 골렘',     lvl: 12, hp: 430,  atk: 34, def: 9,  speed: 3.1, xp: 112, gold: 46, aggro: 22, radius: 1.5,  quest: 'golem',
             attack: {range: 14, cd: 2.4, windup: 0.6, mult: 1.0, ranged: true},
             aoe: {radius: 4.6, cd: 6.5, windup: 1.25, mult: 1.35}, zone: 'ruins'},
  imp:      {name: '화염 임프',       lvl: 14, hp: 225,  atk: 30, def: 5,  speed: 5.8, xp: 85,  gold: 34, aggro: 16, radius: 0.85, quest: null,
             attack: {range: 11, cd: 2.0, windup: 0.45, mult: 0.9, ranged: true}, zone: 'caldera'},
  boss:     {name: '심연의 화염 군주 이그니스', lvl: 20, hp: 3200, atk: 46, def: 12, speed: 4.4, xp: 900, gold: 350, aggro: 32, radius: 3.0, quest: 'boss', zone: 'caldera', isBoss: true},
  dummy:    {name: '허수아비', lvl: 1, hp: 3000, atk: 0, def: 0, speed: 0, xp: 0, gold: 0, aggro: 0, radius: 0.85, quest: null, zone: 'town', dummy: true}
};

/* Spawn table (shared deterministic layout — hosts and clients agree on ids) */
export function buildSpawnTable() {
  const out = [];
  let id = 0;
  const add = (type, x, z, yaw = 0) => out.push({id: id++, type, spawnX: x, spawnZ: z, spawnYaw: yaw});
  // Training dummies in Sanctuary Town (in front of spawn)
  for (const [x, z] of [[-5.5, 11.5], [0, 12.2], [5.5, 11.5]]) add('dummy', x, z, Math.PI);
  const rnd = seeded(20261221);
  const scatter = (type, count, cx, cz, rMin, rMax) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rnd() * 0.8;
      const r = rMin + rnd() * (rMax - rMin);
      add(type, cx + Math.cos(a) * r, cz + Math.sin(a) * r, rnd() * Math.PI * 2);
    }
  };
  // Emerald Plains (74, -24)
  scatter('slime', 8, 62, -26, 8, 28);
  scatter('goblin', 5, 70, -22, 10, 28);
  scatter('wolf', 4, 72, -16, 12, 28);
  // Ancient Ruins (-62, -24)
  scatter('skeleton', 5, -60, -26, 8, 26);
  scatter('golem', 3, -66, -22, 10, 26);
  // Abyssal Caldera (0, 76)
  add('boss', WORLD.bossPos.x, WORLD.bossPos.z, Math.PI);
  scatter('imp', 4, 0, 76, 12, 17);
  return out;
}

/* ---------------- Quests ---------------- */
export const QUESTS = [
  {id: 'q1', target: 'slime',    need: 5, title: '평원의 슬라임 정화',   desc: '에메랄드 평원의 에메랄드 슬라임 5마리 처치', gold: 90,  xp: 70},
  {id: 'q2', target: 'goblin',   need: 4, title: '고블린 정찰병 토벌',   desc: '고블린 정찰병 4마리 처치',                    gold: 130, xp: 130},
  {id: 'q3', target: 'wolf',     need: 4, title: '늑대 무리 소탕',       desc: '굶주린 늑대 4마리 처치',                      gold: 170, xp: 190},
  {id: 'q4', target: 'skeleton', need: 4, title: '잠들지 못한 기사들',   desc: '고대 유적지의 스켈레톤 기사 4마리 처치',      gold: 260, xp: 320},
  {id: 'q5', target: 'golem',    need: 2, title: '고대 문명의 수호자',   desc: '아케인 골렘 2기 파괴',                       gold: 340, xp: 440},
  {id: 'q6', target: 'boss',     need: 1, title: '심연의 화염 군주',     desc: '화산 지대의 필드 보스 이그니스 처치',        gold: 900, xp: 1100}
];

/* ---------------- Equipment / economy ---------------- */
export const EQUIP = {
  weapon: {name: '무기', baseStat: 6,  perLevel: 3.2, icon: '⚔'},
  armor:  {name: '갑옷', baseStat: 3,  perLevel: 1.8, hpPer: 14, icon: '🛡'},
  acc:    {name: '장신구', baseStat: 2, perLevel: 1.1, mpPer: 12, icon: '💠'}
};
export function enhanceCost(level) { return Math.round(55 * Math.pow(level + 1, 1.55)); }
export function enhanceChance(level) {
  // chance to go from +level to +(level+1)
  if (level < 4) return 1;
  if (level === 4) return 0.85;
  if (level === 5) return 0.72;
  if (level === 6) return 0.58;
  if (level === 7) return 0.45;
  if (level === 8) return 0.34;
  return Math.max(0.12, 0.34 - (level - 8) * 0.04);
}
export const MAX_ENHANCE = 15;

export const POTIONS = {
  small: {name: '회복 포션', price: 45,  heal: 0.35, icon: '🧪'},
  large: {name: '고급 회복 포션', price: 110, heal: 0.65, icon: '⚗'}
};

/* Draught lucky name generator for start screen */
export const NAME_PREFIX = ['달빛', '검은', '붉은', '푸른', '폭풍', '고요한', '불꽃', '서리', '황혼', '새벽', '천둥', '별빛', '강철', '은빛', '심연'];
export const NAME_SUFFIX = ['기사', '마도사', '궁수', '방랑자', '수호자', '사냥꾼', '현자', '검객', '추적자', '용사', '연금술사', '별지기'];
export function randomName() {
  return NAME_PREFIX[Math.floor(Math.random() * NAME_PREFIX.length)] + NAME_SUFFIX[Math.floor(Math.random() * NAME_SUFFIX.length)] + Math.floor(10 + Math.random() * 90);
}
