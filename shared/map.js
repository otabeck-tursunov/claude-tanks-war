// "Eski Vodiy" xaritasi: relyef va obyektlar. Server va klientda bir xil hosil bo'ladi.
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

export const BASES = [{ x: -138, z: 0 }, { x: 138, z: 0 }];
export const CAP = { x: 0, z: 0, r: CAP_RADIUS };
export const roadZ = (x) => 16 * Math.sin(x / 42);
export const riverX = (side, z) => side * 66 + 13 * Math.sin(z / 40);
export const riverDist = (x, z) => Math.min(Math.abs(x - riverX(1, z)), Math.abs(x - riverX(-1, z)));

function rawHeight(x, z) {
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
  const dr = Math.abs(z - roadZ(x));
  h = lerp(h, h * 0.55 + 0.7, 1 - smoothstep(4, 14, dr));

  // daryolar (sayoz, kechib o'tsa bo'ladi)
  const rd = riverDist(x, z);
  h = lerp(h, -2.05, 1 - smoothstep(3.5, 12, rd));

  // chetdagi tog'lar
  const e = Math.max(Math.abs(x), Math.abs(z));
  const m = smoothstep(MAP_HALF - 4, MAP_HALF + 36, e);
  if (m > 0) h += m * (16 + fbm(x / 26, z / 26, 4) * 30);
  return h;
}

export const GRID_HALF = 215;
const GN = GRID_HALF * 2 + 1;
let heights = null;

function buildHeights() {
  heights = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) heights[j * GN + i] = rawHeight(i - GRID_HALF, j - GRID_HALF);
}

export function heightAt(x, z) {
  if (!heights) buildHeights();
  const fx = clamp(x + GRID_HALF, 0, GN - 1.001), fz = clamp(z + GRID_HALF, 0, GN - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const k = j * GN + i;
  return lerp(lerp(heights[k], heights[k + 1], u), lerp(heights[k + GN], heights[k + GN + 1], u), v);
}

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
};

function generateObstacles() {
  const rng = mulberry32(20260);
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

  const clear = (x, z, pad) => {
    if (Math.abs(x) > MAP_HALF - 3 || Math.abs(z) > MAP_HALF - 3) return false;
    if (Math.hypot(x, z) < CAP_RADIUS + 6) return false;
    for (const b of BASES) if (Math.hypot(x - b.x, z - b.z) < 27) return false;
    if (Math.abs(z - roadZ(x)) < 7 + pad) return false;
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

  for (const o of list) {
    o.hp = PROP_TYPES[o.type].hp;
    o.cos = Math.cos(o.rot);
    o.sin = Math.sin(o.rot);
    o.bound = o.shape === 'box' ? Math.hypot(o.hx, o.hz) : o.r;
  }
  return list;
}

const CELL = 16;
const key = (i, j) => (i + 64) * 128 + (j + 64);

export function createWorld() {
  const obstacles = generateObstacles();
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
