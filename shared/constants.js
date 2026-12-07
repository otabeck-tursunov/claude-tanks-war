// Server va klient uchun umumiy sozlamalar
export const TICK = 1 / 30;
export const GRAVITY = 14;
export const MAP_HALF = 168;          // o'ynaladigan hudud chegarasi
export const WATER_LEVEL = -1.0;
export const TEAM_SIZE = 4;           // botlar shu songacha to'ldiradi
export const MAX_PLAYERS = 16;
export const SCORE_LIMIT = 1000;
export const MATCH_TIME = 600;
export const RESPAWN_TIME = 6;
export const CAP_RADIUS = 20;
export const KILL_SCORE = 25;
export const CAP_SCORE_PER_SEC = 2.5;
export const CHARGE_DAMAGE = 2400;    // aviazarbani to'ldirish uchun zarar

export const TEAMS = [
  { name: 'Qizil', color: '#ff5a46' },
  { name: "Ko'k", color: '#4aa8ff' },
];

export const CLASS_KEYS = ['scout', 'warrior', 'titan', 'destroyer'];

export const CLASSES = {
  scout: {
    name: 'Lochin', role: 'Yengil razvedkachi',
    hp: 700, maxSpeed: 17, reverse: 9, accel: 11, turn: 1.75, turret: 1.9,
    reload: 2.2, damage: 170,
    armor: { front: 0.85, side: 1.0, rear: 1.4 },
    w: 3.0, l: 5.0, hullTop: 1.75, top: 2.55, turretW: 1.9, turretY: 2.15, barrel: 3.4,
  },
  warrior: {
    name: "Yo'lbars", role: "O'rta jangovar tank",
    hp: 1100, maxSpeed: 13, reverse: 7, accel: 8, turn: 1.3, turret: 1.4,
    reload: 3.2, damage: 280,
    armor: { front: 0.65, side: 1.0, rear: 1.45 },
    w: 3.5, l: 6.0, hullTop: 1.95, top: 2.95, turretW: 2.3, turretY: 2.45, barrel: 4.3,
  },
  titan: {
    name: 'Alpomish', role: "Og'ir yorib o'tuvchi",
    hp: 1700, maxSpeed: 9.5, reverse: 5, accel: 5.2, turn: 0.95, turret: 1.0,
    reload: 4.8, damage: 430,
    armor: { front: 0.5, side: 0.9, rear: 1.5 },
    w: 4.1, l: 7.0, hullTop: 2.2, top: 3.4, turretW: 2.8, turretY: 2.8, barrel: 4.9,
  },
  destroyer: {
    name: 'Mergan', role: 'Tank ovchisi',
    hp: 850, maxSpeed: 11, reverse: 6, accel: 6.5, turn: 1.1, turret: 0.75,
    reload: 6.2, damage: 640,
    armor: { front: 0.42, side: 1.05, rear: 1.6 },
    w: 3.7, l: 6.6, hullTop: 1.7, top: 2.4, turretW: 2.6, turretY: 2.05, barrel: 6.0,
  },
};

export const AMMO = {
  ap: { name: 'Zirhteshar', speed: 330, dmg: 1.0, splash: 0, splashDmg: 0, ricochet: true },
  he: { name: 'Fugas', speed: 230, dmg: 0.6, splash: 7.5, splashDmg: 0.55, ricochet: false },
};

// Stvol sochilishi (radian, ~95% o'qlar shu burchak ichiga tushadi): harakat va minora aylanishi uni oshiradi, to'xtab turgan tankda tez kamayadi
export const SPREAD = { base: 0.0014, move: 0.00022, turret: 0.0012, hull: 0.0016, grow: 12, settle: 2.2 };

export const ABILITY = {
  smoke: { cooldown: 25, duration: 10, radius: 9 },
  repair: { cooldown: 30, duration: 3, amount: 0.35 },
  airstrike: { delay: 2.2, bombs: 9, spread: 15, damage: 380, radius: 8, range: 190, baseGuard: 40 },
};

export const POWERUPS = {
  hp: { name: "Ta'mirlash to'plami", color: '#5dff7a' },
  rapid: { name: "Tez o'qlash", color: '#ffd23f' },
  shield: { name: 'Energiya qalqoni', color: '#58d6ff' },
  charge: { name: 'Aviazarba quvvati', color: '#ff7ad9' },
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const lerpAngle = (a, b, t) => a + wrapAngle(b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
