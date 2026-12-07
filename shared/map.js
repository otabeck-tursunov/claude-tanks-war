// Xaritalar: "Eski Vodiy" va "Qizilqum" cho'li. Relyef va obyektlar server va klientda bir xil hosil bo'ladi.
import { MAP_HALF, WATER_LEVEL, CAP_RADIUS, clamp, lerp, smoothstep } from './constants.js';

export function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u),
    v
  );
}

export function fbm(x, y, oct = 4) {
  let a = 0.5, s = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f + i * 17.3, y * f - i * 9.1);
    f *= 2.03;
    a *= 0.5;
  }
  return s / (1 - Math.pow(0.5, oct));
}

// kuch beruvchi bonuslar joylashgan nuqtalar (har ikki xarita uchun umumiy)
export const POWER_SPOTS = [[0, -34], [0, 34], [-4, 96], [4, -96], [92, -76], [-92, 76], [36, 56], [-36, -56]];
export const BASES = [{ x: -138, z: 0 }, { x: 138, z: 0 }];
export const CAP = { x: 0, z: 0, r: CAP_RADIUS };
const valleyRoadZ = (x) => 16 * Math.sin(x / 42);
const riverX = (side, z) => side * 66 + 13 * Math.sin(z / 40);
const valleyRiverDist = (x, z) => Math.min(Math.abs(x - riverX(1, z)), Math.abs(x - riverX(-1, z)));

function valleyHeight(x, z) {
  const n = (a, b) => (fbm(a / 62 + 11.7, b / 62 + 4.2, 4) - 0.5) * 17;
  // nuqtaviy simmetriya: ikkala jamoa uchun adolatli relyef
  let h = (n(x, z) + n(-x, -z)) * 0.5 + 1.4;
  h = Math.max(h, -0.2);

  // markaziy tepalik (qishloq maydoni)
  const dc = Math.hypot(x, z);
  h = lerp(h, 3.0, 1 - smoothstep(CAP_RADIUS + 4, CAP_RADIUS + 30, dc));

  // bazalar tekis
  for (const b of BASES) {
    const d = Math.hypot(x - b.x, z - b.z);
    h = lerp(h, 1.6, 1 - smoothstep(24, 46, d));
  }
  // yo'l biroz tekislangan
  const dr = Math.abs(z - valleyRoadZ(x));
  h = lerp(h, h * 0.55 + 0.7, 1 - smoothstep(4, 14, dr));

  // daryolar (sayoz, kechib o'tsa bo'ladi)
  const rd = valleyRiverDist(x, z);
  h = lerp(h, -2.05, 1 - smoothstep(3.5, 12, rd));

  // chetdagi tog'lar
  const e = Math.max(Math.abs(x), Math.abs(z));
  const m = smoothstep(MAP_HALF - 4, MAP_HALF + 36, e);
  if (m > 0) h += m * (16 + fbm(x / 26, z / 26, 4) * 30);
  return h;
}

export const GRID_HALF = 215;
const GN = GRID_HALF * 2 + 1;

// Faol xarita: heightAt, roadZ va riverDist shu xaritaga qarab ishlaydi.
// Server bir nechta xonani yuritadi, shuning uchun har amaldan oldin useMap() chaqiriladi.
const grids = new Map();
const DEFS = {};
let def = null;
let heights = null;
export let activeMap = 'valley';

export const roadZ = (x) => def.roadZ(x);
export const riverDist = (x, z) => def.riverDist(x, z);

export function useMap(id) {
  if (!DEFS[id]) id = 'valley';
  def = DEFS[id];
  activeMap = id;
  if (!grids.has(id)) {
    const g = new Float32Array(GN * GN);
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++) g[j * GN + i] = def.height(i - GRID_HALF, j - GRID_HALF);
    grids.set(id, g);
  }
  heights = grids.get(id);
  return id;
}

export function heightAt(x, z) {
  const fx = clamp(x + GRID_HALF, 0, GN - 1.001), fz = clamp(z + GRID_HALF, 0, GN - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const k = j * GN + i;
  return lerp(lerp(heights[k], heights[k + 1], u), lerp(heights[k + GN], heights[k + GN + 1], u), v);
}

export const MAP_LIST = [
  { id: 'valley', name: 'Eski Vodiy', desc: "Yashil vodiy, ikki daryo va tog' qishloqlari: o'rta masofa va to'siqlar." },
  { id: 'desert', name: 'Qizilqum', desc: "Cho'l: qum barxanlari, quruq o'zan, vohalar va qadimiy xarobalar: ochiq maydon va uzoq masofa." },
];
export const isMap = (id) => typeof id === 'string' && Object.hasOwn(DEFS, id);

// obyekt turlari: crush — tank bosib o'tishi mumkin bo'lgan minimal tezlik
export const PROP_TYPES = {
  house:    { hp: 650, destructible: true },
  wall:     { hp: 200, destructible: true, crush: 7, heavyOnly: true, slow: 0.55 },
  crate:    { hp: 60, destructible: true, crush: 2, slow: 0.85 },
  barrel:   { hp: 40, destructible: true, explodes: true },
  tree:     { hp: 70, destructible: true, crush: 3, slow: 0.82 },
  sandbag:  { hp: 220, destructible: true, crush: 8, slow: 0.6 },
  rock:     { hp: Infinity, destructible: false },
  tower:    { hp: Infinity, destructible: false },
  hedgehog: { hp: Infinity, destructible: false },
  tent:     { hp: 90, destructible: true, crush: 2.5, slow: 0.9 },
  cactus:   { hp: 45, destructible: true, crush: 2, slow: 0.88 },
  wreck:    { hp: Infinity, destructible: false },
};

// Obyektlarni joylashtirish uchun umumiy yordamchilar (har ikki xarita ishlatadi)
function obstacleKit(seed) {
  const rng = mulberry32(seed);
  const list = [];
  const R = (a, b) => a + rng() * (b - a);

  const add = (o) => {
    o.id = list.length;
    o.y = heightAt(o.x, o.z);
    list.push(o);
    return o;
  };
  // har bir obyekt va uning simmetrik nusxasi
  const pair = (o) => {
    add({ ...o });
    add({ ...o, x: -o.x, z: -o.z, rot: (o.rot || 0) + Math.PI });
  };
  const box = (type, x, z, rot, hx, hz, h, extra = {}) =>
    pair({ type, shape: 'box', x, z, rot, hx, hz, h, ...extra });
  const circ = (type, x, z, r, h, extra = {}) =>
    pair({ type, shape: 'circle', x, z, rot: extra.rot ?? R(0, 6.28), r, h, ...extra });

  const clear = (x, z, pad) => {
    if (Math.abs(x) > MAP_HALF - 3 || Math.abs(z) > MAP_HALF - 3) return false;
    if (Math.hypot(x, z) < CAP_RADIUS + 6) return false;
    for (const b of BASES) if (Math.hypot(x - b.x, z - b.z) < 27) return false;
    if (Math.abs(z - roadZ(x)) < 7 + pad) return false;
    for (const [px, pz] of POWER_SPOTS) if (Math.hypot(x - px, z - pz) < 7) return false;
    if (heightAt(x, z) < WATER_LEVEL + 0.5) return false;
    return list.every((o) => Math.hypot(o.x - x, o.z - z) > (o.r || Math.hypot(o.hx, o.hz)) + pad);
  };
  const scatter = (count, pad, make) => {
    let n = 0;
    for (let tries = 0; n < count && tries < count * 30; tries++) {
      const x = R(0, MAP_HALF - 3), z = R(-MAP_HALF + 3, MAP_HALF - 3);
      if (!clear(x, z, pad) || !clear(-x, -z, pad)) continue;
      make(x, z);
      n++;
    }
  };
  const finish = () => {
    for (const o of list) {
      o.hp = PROP_TYPES[o.type].hp;
      o.cos = Math.cos(o.rot);
      o.sin = Math.sin(o.rot);
      o.bound = o.shape === 'box' ? Math.hypot(o.hx, o.hz) : o.r;
    }
    return list;
  };
  return { rng, list, R, add, pair, box, circ, clear, scatter, finish };
}

function valleyObstacles() {
  const { rng, R, add, box, circ, clear, scatter, finish } = obstacleKit(20260);

  // markaz: qo'riqchi minorasi va xaroba devorlar
  add({ type: 'tower', shape: 'circle', x: 0, z: 0, rot: 0, r: 2.8, h: 14 });
  box('wall', 11, 8, 0.0, 4, 0.6, 2.2);
  box('wall', 15, 3, Math.PI / 2, 4.5, 0.6, 1.7);
  box('wall', -6, 14, 0.15, 3.5, 0.6, 2.0);
  box('sandbag', 7, -13, -0.35, 3, 0.8, 1.3);
  circ('barrel', 13, -4, 0.7, 1.5);
  box('crate', 4, 10, 0.4, 0.9, 0.9, 1.8);

  // qishloq uylari
  const houses = [
    [29, 31, 0.1, 5, 4], [47, 18, 1.62, 4.5, 3.6], [24, -36, -0.2, 5.5, 4],
    [44, -29, 0.35, 4, 3.4], [9, 45, 1.5, 4.6, 3.8], [-33, 52, 0.45, 5, 4],
    [91, 41, -0.5, 4.5, 3.6], [101, -46, 0.8, 5, 4], [38, 83, 0.2, 4.2, 3.5],
  ];
  houses.forEach(([x, z, rot, hx, hz], i) => {
    box('house', x, z, rot, hx, hz, 5.2, { variant: i % 3 });
    // uy yonidagi mayda narsalar
    const c = Math.cos(rot), s = Math.sin(rot);
    const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    let [px, pz] = at(hx + 1.6, R(-2, 2));
    box('crate', px, pz, R(0, 3), 0.85, 0.85, 1.7);
    if (i % 2 === 0) {
      [px, pz] = at(-hx - 1.5, R(-2, 2));
      circ('barrel', px, pz, 0.7, 1.5);
    } else {
      [px, pz] = at(R(-2, 2), hz + 4.5);
      box('wall', px, pz, rot, R(3, 4.5), 0.5, 1.6);
    }
  });

  // himoya chiziqlari
  const lines = [
    [96, 12, 1.45], [98, -16, 1.75], [50, 56, 0.9], [52, -62, -0.8], [116, 30, 1.1], [112, -28, 2.0],
  ];
  for (const [x, z, rot] of lines) box('sandbag', x, z, rot, 4, 0.9, 1.35);
  for (const [x, z] of [[82, 6], [83, 26], [80, -22], [34, 2], [37, -7], [60, 34]])
    circ('hedgehog', x, z, 1.1, 1.8);
  for (const [x, z] of [[55, -4], [118, 14], [20, 66]]) {
    circ('barrel', x, z, 0.7, 1.5);
    circ('barrel', x + 1.7, z + 0.6, 0.7, 1.5);
    box('crate', x - 1.9, z - 0.4, R(0, 3), 0.9, 0.9, 1.8);
  }

  // qoyalar
  scatter(34, 4, (x, z) => {
    const r = R(1.4, 3.6);
    circ('rock', x, z, r, r * R(0.9, 1.35), { variant: (rng() * 4) | 0 });
  });
  // o'rmonzorlar
  scatter(26, 5, (x, z) => {
    const n = 4 + ((rng() * 9) | 0);
    const kind = rng() < 0.6 ? 0 : 1;
    for (let k = 0; k < n; k++) {
      const tx = x + R(-9, 9), tz = z + R(-9, 9);
      if (!clear(tx, tz, 1.3) || !clear(-tx, -tz, 1.3)) continue;
      circ('tree', tx, tz, 0.55, R(6, 10), { variant: rng() < 0.85 ? kind : 1 - kind });
    }
  });
  scatter(30, 2, (x, z) => circ('tree', x, z, 0.55, R(6, 9), { variant: (rng() * 2) | 0 }));

  return finish();
}

// ======================= "QIZILQUM" CHO'LI =======================
const desertRoadZ = (x) => 18 * Math.sin(x / 46);
const wadiX = (side, z) => side * 72 + 15 * Math.sin(z / 38);
const desertRiverDist = (x, z) => Math.min(Math.abs(x - wadiX(1, z)), Math.abs(x - wadiX(-1, z)));

// pog'onali tepaliklar (mesa): x, z, radius, balandlik. Nuqtaviy simmetriya bilan ikkinchi yarmi avtomatik hosil bo'ladi.
export const MESAS = [[62, 124, 15, 7], [126, -96, 13, 6], [24, 146, 12, 6], [46, -52, 6.5, 4.4], [104, 30, 6, 4], [-66, 48, 5.5, 4]];
// vohalar (suv havzalari)
export const OASES = [[116, 98, 11], [34, -106, 8]];

// pog'onali (qatlamli) profil: tekis maydonlar va qisqa jarlar almashadi
const terrace = (v, n, k) => {
  const f = v * n, i = Math.floor(f);
  return (i + smoothstep(1 - k, 1, f - i)) / n;
};

// Shamol yo'nalishiga ko'ndalang barxan tizmalari: silliq shamol tomoni va tik qarama-qarshi yon bag'ir
function dunes(x, z) {
  const ca = Math.cos(0.62), sa = Math.sin(0.62);
  const wx = x + (fbm(x / 48 + 9.1, z / 48 + 2.3, 3) - 0.5) * 46;
  const wz = z + (fbm(x / 48 + 3.7, z / 48 + 7.9, 3) - 0.5) * 46;
  const u = (wx * ca + wz * sa) / 36, v = (-wx * sa + wz * ca) / 90;
  const phase = u + (fbm(v * 3 + 1.7, u * 0.6 + 4.4, 3) - 0.5) * 1.6;
  const s = phase - Math.floor(phase);
  const prof = s < 0.72 ? Math.pow(s / 0.72, 1.35) : Math.pow(1 - (s - 0.72) / 0.28, 1.6);
  const field = smoothstep(0.38, 0.62, fbm(x / 80 + 21, z / 80 + 5, 3));
  const amp = 2.2 + 3.4 * smoothstep(0.3, 0.7, fbm(x / 130 + 3, z / 130 + 14, 2));
  return prof * amp * field + (fbm(x / 22 + 6, z / 22 + 9, 3) - 0.5) * 1.1;
}

function desertHalf(x, z) {
  let h = 1.0 + dunes(x, z);

  // mesalar
  for (const [mx, mz, r, ht] of MESAS) {
    const d = Math.hypot(x - mx, z - mz) + (fbm(x / 9 + 3, z / 9 + 5, 2) - 0.5) * 4;
    const t = 1 - smoothstep(r * 0.5, r, d);
    if (t > 0) h = Math.max(h, 1.0 + ht * terrace(t, 4, 0.5));
  }
  // vohalar
  for (const [px, pz, r] of OASES) {
    const d = Math.hypot(x - px, z - pz) + (fbm(x / 6 + 1, z / 6 + 8, 2) - 0.5) * 3;
    h = lerp(h, -2.0, 1 - smoothstep(r * 0.55, r * 1.45, d));
  }
  // markaz: qadimiy shahar xarobalari, pog'onali tosh poydevor
  const dc = Math.hypot(x, z);
  const plinth = 3.0 + 0.9 * terrace(1 - smoothstep(4, 22, dc), 3, 0.5);
  h = lerp(h, plinth, 1 - smoothstep(CAP_RADIUS + 3, CAP_RADIUS + 28, dc));
  // bazalar: qattiq tekis tuproq
  for (const b of BASES) h = lerp(h, 1.6, 1 - smoothstep(24, 46, Math.hypot(x - b.x, z - b.z)));
  // karvon yo'li: zichlangan
  const dr = Math.abs(z - desertRoadZ(x));
  h = lerp(h, h * 0.55 + 0.7, 1 - smoothstep(4, 14, dr));
  // quruq o'zan (vodiy) va uning qirg'oq to'siqlari
  const rd = desertRiverDist(x, z);
  h = lerp(h, -0.35 + (fbm(x / 7, z / 7, 2) - 0.5) * 0.3, 1 - smoothstep(4, 14, rd));
  h += 1.1 * Math.exp(-(((rd - 17) / 5) ** 2));
  // chetdagi qatlamli qoya devorlar
  const e = Math.max(Math.abs(x), Math.abs(z));
  const m = smoothstep(MAP_HALF - 4, MAP_HALF + 34, e);
  if (m > 0) h += terrace(m, 5, 0.45) * (18 + fbm(x / 24, z / 24, 4) * 34);
  return Math.max(h, -2.4);
}

// markaz atrofida ikki yarmi o'zaro aks etadi: ikkala jamoa uchun bir xil relyef
function desertHeight(x, z) {
  const w = smoothstep(-22, 22, x);
  return w * desertHalf(x, z) + (1 - w) * desertHalf(-x, -z);
}

function desertObstacles() {
  const { rng, R, add, pair, box, circ, clear, scatter, finish } = obstacleKit(31337);
  const at = (cx, cz, rot, lx, lz) => [cx + lx * Math.cos(rot) + lz * Math.sin(rot), cz - lx * Math.sin(rot) + lz * Math.cos(rot)];

  // markaz: ziggurat-minora, obelisklar, qulagan ustunlar va xarobalar
  add({ type: 'tower', shape: 'circle', x: 0, z: 0, rot: 0, r: 3.2, h: 15, variant: 0 });
  for (const [x, z] of [[11, 11], [11, -11]]) pair({ type: 'tower', shape: 'circle', x, z, rot: R(0, 6.28), r: 0.9, h: 8, variant: 1 });
  for (const a of [0.45, 1.2, 1.95]) pair({ type: 'tower', shape: 'circle', x: Math.cos(a) * 15.5, z: Math.sin(a) * 15.5, rot: R(0, 6.28), r: 0.62, h: R(2.8, 4.4), variant: 2 });
  box('wall', 18, 6, 0.28, 4, 0.6, 2.4);
  box('wall', 17, -10, -0.3, 3.6, 0.6, 1.8);
  box('wall', 6, 19, 1.35, 4, 0.6, 2.1);
  box('sandbag', 8, -14, 0.4, 3, 0.8, 1.3);
  circ('barrel', 13, -3, 0.7, 1.5);
  box('crate', 5, 11, 0.4, 0.9, 0.9, 1.8);

  // karvonsaroy: to'rtburchak hovli, devor va uylar, darvozalar ochiq
  const C = { x: 52, z: -36 };
  box('wall', C.x - 7, C.z + 10, 0, 4.6, 0.6, 2.6);
  box('wall', C.x + 8, C.z + 10, 0, 3.6, 0.6, 2.6);
  box('wall', C.x - 7, C.z - 10, 0, 4.6, 0.6, 2.6);
  box('wall', C.x + 8, C.z - 10, 0, 3.6, 0.6, 2.6);
  box('wall', C.x - 12, C.z, Math.PI / 2, 6.5, 0.6, 2.6);
  box('house', C.x - 5, C.z - 3, 0, 4.4, 3.4, 5.0, { variant: 1 });
  box('house', C.x + 6, C.z + 4, 0.1, 4, 3.2, 4.6, { variant: 0 });
  circ('barrel', C.x + 3, C.z - 7, 0.7, 1.5);
  box('crate', C.x + 8, C.z - 6, 0.5, 0.9, 0.9, 1.8);
  box('tent', C.x - 1, C.z + 6.5, 0.2, 2.2, 2.8, 2.4, { variant: 0 });

  // qishloq: sinch (loy) uylar
  const houses = [
    [29, 31, 0.1, 5, 4, 0], [45, 38, 1.6, 4.5, 3.6, 1], [16, 50, 1.5, 4.6, 3.8, 2],
    [100, 44, -0.5, 4.5, 3.6, 0], [108, -52, 0.8, 5, 4, 1], [38, 84, 0.2, 4.2, 3.5, 2], [88, -4, 1.1, 4.4, 3.5, 0],
  ];
  houses.forEach(([x, z, rot, hx, hz, v], i) => {
    box('house', x, z, rot, hx, hz, 5.2, { variant: v });
    let [px, pz] = at(x, z, rot, hx + 1.7, R(-2, 2));
    box('crate', px, pz, R(0, 3), 0.85, 0.85, 1.7);
    if (i % 2 === 0) { [px, pz] = at(x, z, rot, -hx - 1.5, R(-2, 2)); circ('barrel', px, pz, 0.7, 1.5); }
    else { [px, pz] = at(x, z, rot, R(-2, 2), hz + 4.5); box('wall', px, pz, rot, R(2.6, 4), 0.5, 1.6); }
  });

  // voha lageri: chodirlar, yashiklar va bochkalar
  for (const [ox, oz, r] of OASES) {
    const n = 4;
    for (let k = 0; k < n; k++) {
      const a = 0.5 + k * 1.55 + R(-0.2, 0.2), d = r * 1.9 + R(0, 3);
      const x = ox + Math.cos(a) * d, z = oz + Math.sin(a) * d;
      if (clear(x, z, 1)) box('tent', x, z, a + Math.PI / 2, 2.2, 2.7, 2.4, { variant: k % 3 });
    }
    // palmalar
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2 + R(-0.25, 0.25), d = r * R(1.15, 1.75);
      const x = ox + Math.cos(a) * d, z = oz + Math.sin(a) * d;
      if (clear(x, z, 1.2)) circ('tree', x, z, 0.55, R(7, 10), { variant: 0 });
    }
    circ('barrel', ox + r * 1.5, oz - r * 1.1, 0.7, 1.5);
    box('crate', ox - r * 1.4, oz + r * 1.2, R(0, 3), 0.9, 0.9, 1.8);
  }

  // himoya chiziqlari va qarshi tank tuzoqlari
  for (const [x, z, rot] of [[96, 12, 1.45], [98, -16, 1.75], [50, 58, 0.9], [118, 30, 1.1], [112, -28, 2.0]]) box('sandbag', x, z, rot, 4, 0.9, 1.35);
  for (const [x, z] of [[82, 18], [80, -22], [34, 2], [37, -9], [62, 40]]) circ('hedgehog', x, z, 1.1, 1.8);
  // karvon yo'li bo'ylab kuygan texnika qoldiqlari
  for (const [x, z, rot] of [[58, 14, 0.5], [84, -34, 2.4], [24, -70, 1.2], [118, 70, 0.2]]) pair({ type: 'wreck', shape: 'box', x, z, rot, hx: 3.3, hz: 1.7, h: 2.3, variant: (x | 0) % 2 });

  // qumtosh qoyalar, kaktuslar, qurigan daraxtlar va xarobalar
  scatter(40, 4, (x, z) => {
    const r = R(1.4, 3.8);
    circ('rock', x, z, r, r * R(0.9, 1.5), { variant: (rng() * 4) | 0 });
  });
  scatter(18, 4, (x, z) => {
    const n = 3 + ((rng() * 4) | 0);
    for (let k = 0; k < n; k++) {
      const tx = x + R(-5, 5), tz = z + R(-5, 5);
      if (clear(tx, tz, 1.2) && clear(-tx, -tz, 1.2)) circ('cactus', tx, tz, 0.55, R(2.4, 4.2), { variant: (rng() * 3) | 0 });
    }
  });
  scatter(24, 3, (x, z) => circ('tree', x, z, 0.5, R(4, 6.4), { variant: 1 }));
  scatter(14, 5, (x, z) => box('wall', x, z, R(0, 3.14), R(2, 4), 0.55, R(1.4, 2.2)));
  scatter(10, 3, (x, z) => box('crate', x, z, R(0, 3), 0.9, 0.9, 1.8));
  return finish();
}

DEFS.valley = { height: valleyHeight, roadZ: valleyRoadZ, riverDist: valleyRiverDist, obstacles: valleyObstacles };
DEFS.desert = { height: desertHeight, roadZ: desertRoadZ, riverDist: desertRiverDist, obstacles: desertObstacles };
useMap('valley');

const CELL = 16;
const key = (i, j) => (i + 64) * 128 + (j + 64);

export function createWorld(mapId = 'valley') {
  useMap(mapId);
  const obstacles = def.obstacles();
  const grid = new Map();
  for (const o of obstacles) {
    for (let i = Math.floor((o.x - o.bound) / CELL); i <= Math.floor((o.x + o.bound) / CELL); i++)
      for (let j = Math.floor((o.z - o.bound) / CELL); j <= Math.floor((o.z + o.bound) / CELL); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
  }
  const destroyed = new Set();
  return {
    mapId: activeMap,
    obstacles,
    destroyed,
    heightAt,
    // berilgan to'rtburchak hududdagi buzilmagan obyektlar
    query(minX, minZ, maxX, maxZ) {
      const out = new Set();
      for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++)
        for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
          const cell = grid.get(key(i, j));
          if (cell) for (const o of cell) if (!destroyed.has(o.id)) out.add(o);
        }
      return out;
    },
  };
}
