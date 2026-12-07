// Qizilqum obyektlari: sinch uylar, chodirlar, palma va akatsiyalar, kaktuslar, ziggurat, kuygan texnika
import * as THREE from 'three';
import { Builder } from './geo.js';
import { plasterTexture, brickTexture, woodTexture, noiseColor, texture, desertTextures } from './textures.js';
import { addWind } from './environment.js';
import { desertSplat } from './desertEnv.js';
import { makeMaterials, wall, sandbags, crate, barrel, hedgehog, houseRubble, rockGeometry, buildObjectives } from './props.js';
import { heightAt, mulberry32, fbm, BASES, OASES } from '/shared/map.js';
import { WATER_LEVEL } from '/shared/constants.js';

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
const up = new THREE.Vector3(0, 1, 0);

// ---------------- materiallar ----------------
function stripes(cols, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const w = size / cols.length;
  cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * w, 0, w + 1, size); });
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${i % 2 ? '255,240,210' : '40,25,10'},${0.03 + Math.random() * 0.05})`;
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1);
  }
  return texture(c);
}

function desertMaterials() {
  const M = makeMaterials();
  const tex = desertTextures();
  // qoyalar uchun och, tabiiy qumtosh: yengil gorizontal qatlamlar
  const [rockC, rg] = noiseColor(512, [0xb69674, 0xcdb08a, 0x9d7f5c], 91, { base: 4, grain: 22, contrast: 2 });
  for (let i = 0; i < 26; i++) {
    rg.fillStyle = `rgba(${i % 3 ? '90,60,35' : '235,215,175'},${0.07 + (i % 4) * 0.025})`;
    rg.fillRect(0, (i / 26) * 512 + Math.sin(i * 3.1) * 6, 512, 4 + (i % 5) * 3);
  }
  const rockMap = texture(rockC);
  rockMap.repeat.set(0.35, 0.35);
  const [cactusC] = noiseColor(256, [0x4f6e3a, 0x3d5b30, 0x6f8c4c], 89, { base: 5, grain: 18 });
  Object.assign(M, {
    plaster: [std(plasterTexture(0xcfae7e, 81)), std(plasterTexture(0xb98d60, 82)), std(plasterTexture(0xdcc296, 83))],
    roof: [std(woodTexture(0x6b5034, 84)), std(woodTexture(0x7a5a3a, 85)), std(woodTexture(0x5a4630, 86))],
    stone: std(brickTexture(0xc2a472, 0x7a6342, 87, 8, 4)),
    deep: std(brickTexture(0x9c7d52, 0x5a4630, 88, 6, 3)),
    rock: std({ map: rockMap, roughness: 0.96 }),
    sand: std(plasterTexture(0xb89d6a, 90)),
    gold: std({ color: 0xc9a03c, metalness: 0.85, roughness: 0.35 }),
    pot: std({ color: 0x9c5a3a, roughness: 0.8 }),
    rust: std({ color: 0x95643f, roughness: 0.78, metalness: 0.3 }),
    burnt: std({ color: 0x3f352c, roughness: 0.92, metalness: 0.2 }),
    scorch: std({ color: 0x6b5a46, roughness: 1 }),
    cloth: [
      std({ map: stripes(['#c9b28a', '#b09a72']), side: THREE.DoubleSide, roughness: 1 }),
      std({ map: stripes(['#8a3b2c', '#c9b28a', '#8a3b2c', '#7a3226']), side: THREE.DoubleSide, roughness: 1 }),
      std({ map: stripes(['#2f4c63', '#d9ceb4', '#2f4c63', '#27414f']), side: THREE.DoubleSide, roughness: 1 }),
    ],
    rug: std({ map: stripes(['#7a2e22', '#d0b27a', '#2e4a5c', '#a24a2a', '#d0b27a']), roughness: 1 }),
    cactusMap: std({ map: texture(cactusC), roughness: 0.85, vertexColors: true, side: THREE.DoubleSide }),
  });
  return M;
}

// ---------------- vertex-rangli geometriya yordamchilari ----------------
class Geo {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  v(p, n, c) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); }
  tri(a, b, c) { for (const q of [a, b, c]) this.v(q.p, q.n, q.c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// nuqtalar bo'ylab yo'g'onligi o'zgaruvchi naycha; rib - qovurg'alar chuqurligi
function tube(g, pts, radii, sides, colorAt, rib = 0) {
  const rings = pts.map((p, i) => {
    const tan = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const ref = Math.abs(tan[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(tan, ref)), w = cross(tan, u);
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2, rr = radii[i] * (1 + rib * Math.cos(a * (sides / 2)));
      const d = [u[0] * Math.cos(a) + w[0] * Math.sin(a), u[1] * Math.cos(a) + w[1] * Math.sin(a), u[2] * Math.cos(a) + w[2] * Math.sin(a)];
      return { p: [p[0] + d[0] * rr, p[1] + d[1] * rr, p[2] + d[2] * rr], n: d, c: colorAt(i / (pts.length - 1), k, a) };
    });
  });
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < sides; k++) g.quad(rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]);
}

// to'g'ri tayoq, uchi yarim shar bilan yopilgan
function rod(g, p0, p1, r, colorAt, sides = 16, rib = 0.1) {
  const d = norm(sub(p1, p0)), len = Math.hypot(...sub(p1, p0));
  const pts = [], radii = [];
  for (let i = 0; i <= 3; i++) { pts.push([p0[0] + d[0] * len * (i / 3) * 0.84, p0[1] + d[1] * len * (i / 3) * 0.84, p0[2] + d[2] * len * (i / 3) * 0.84]); radii.push(r); }
  const base = pts[3];
  for (let j = 1; j <= 5; j++) {
    const th = (j / 5) * (Math.PI / 2);
    pts.push([base[0] + d[0] * r * 1.0 * Math.sin(th) * 1.15 + d[0] * len * 0.16 * (j / 5), base[1] + d[1] * r * Math.sin(th) * 1.15 + d[1] * len * 0.16 * (j / 5), base[2] + d[2] * r * Math.sin(th) * 1.15 + d[2] * len * 0.16 * (j / 5)]);
    radii.push(Math.max(0.0005, r * Math.cos(th)));
  }
  tube(g, pts, radii, sides, colorAt, rib);
}

// bargli blob (akatsiya toji, buta)
function blob(g, c, rx, ry, rz, colorFn, detail = 1, seed = 1) {
  const ico = new THREE.IcosahedronGeometry(1, detail).toNonIndexed();
  const p = ico.attributes.position;
  const h = (x, y, z) => Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + seed * 5.1) * 0.5 + 0.5;
  const verts = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.88 + h(x, y, z) * 0.24;
    verts.push({ p: [c[0] + x * rx * k, c[1] + y * ry * k, c[2] + z * rz * k], n: norm([x, y * 1.8 + 0.3, z]), c: colorFn(x, y, z, h(z, x, y)) });
  }
  for (let i = 0; i < verts.length; i += 3) g.tri(verts[i], verts[i + 1], verts[i + 2]);
  ico.dispose();
}

// ---------------- o'simlik geometriyalari (balandligi ~1) ----------------
function palmGeometry() {
  const g = new Geo(), rng = mulberry32(21);
  const trunk = [], rad = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    trunk.push([0.1 * t * t + 0.02 * Math.sin(t * 6), t * 0.94, 0.03 * Math.sin(t * 4)]);
    rad.push(0.036 - 0.014 * t + (i % 2 ? 0.0045 : 0) + (i < 2 ? 0.012 * (2 - i) : 0));
  }
  tube(g, trunk, rad, 7, (t, k) => {
    const s = k % 2 ? 0.92 : 1;
    return t * 18 % 2 < 1 ? [0.46 * s, 0.37 * s, 0.26 * s] : [0.36 * s, 0.29 * s, 0.2 * s];
  });
  const top = trunk[18];
  const frond = (a, len, lift, droop, shade, dead) => {
    const pts = [], widths = [], cols = [];
    const S = 10;
    for (let i = 0; i <= S; i++) {
      const t = i / S;
      pts.push([top[0] + Math.cos(a) * len * t, top[1] + len * (lift * t - droop * t * t), top[2] + Math.sin(a) * len * t]);
      widths.push(0.052 * Math.pow(1 - t, 0.7) * (i % 2 ? 1 : 0.5) * (dead ? 0.7 : 1));
      cols.push(dead ? [0.42 * shade, 0.34 * shade, 0.18 * shade] : [(0.16 + t * 0.2) * shade, (0.3 + t * 0.2) * shade, (0.09 + t * 0.07) * shade]);
    }
    const s = [-Math.sin(a), 0, Math.cos(a)];
    for (let i = 0; i < S; i++) {
      const mk = (j, side) => ({ p: [pts[j][0] + s[0] * widths[j] * side, pts[j][1] + widths[j] * 0.15, pts[j][2] + s[2] * widths[j] * side], n: [0, 1, 0], c: cols[j] });
      g.quad(mk(i, -1), mk(i, 1), mk(i + 1, 1), mk(i + 1, -1));
    }
  };
  for (let k = 0; k < 13; k++) frond((k / 13) * Math.PI * 2 + rng() * 0.25, 0.34 + rng() * 0.1, 0.62 + rng() * 0.2, 0.95 + rng() * 0.3, 0.85 + rng() * 0.3, false);
  for (let k = 0; k < 5; k++) frond((k / 5) * Math.PI * 2 + rng(), 0.26 + rng() * 0.06, -0.05, 0.9, 0.9, true);
  for (let k = 0; k < 7; k++) {
    const a = rng() * 6.28;
    blob(g, [top[0] + Math.cos(a) * 0.03, top[1] - 0.04, top[2] + Math.sin(a) * 0.03], 0.02, 0.03, 0.02, () => [0.55, 0.28, 0.1], 0, k);
  }
  return g.build();
}

function acaciaGeometry() {
  const g = new Geo();
  const bark = (t) => [0.34 - t * 0.08, 0.27 - t * 0.06, 0.2 - t * 0.05];
  tube(g, [[0, 0, 0], [0.03, 0.22, 0.01], [0.05, 0.46, 0], [0.03, 0.6, 0.02]], [0.05, 0.042, 0.034, 0.03], 7, bark);
  tube(g, [[0.04, 0.46, 0], [-0.1, 0.62, 0.02], [-0.24, 0.8, 0]], [0.03, 0.022, 0.014], 6, bark);
  tube(g, [[0.04, 0.5, 0], [0.18, 0.68, -0.04], [0.32, 0.8, 0.04]], [0.03, 0.022, 0.014], 6, bark);
  tube(g, [[0.03, 0.58, 0.02], [0, 0.74, 0.14], [-0.04, 0.82, 0.24]], [0.024, 0.016, 0.01], 6, bark);
  const leaf = (x, y, z, w) => { const v = 0.78 + 0.42 * (y * 0.5 + 0.5); return [(0.4 + w * 0.12) * v, (0.46 + w * 0.1) * v, (0.2 + w * 0.06) * v]; };
  [[-0.25, 0.86, 0, 0.27], [0.32, 0.86, 0.04, 0.27], [0.03, 0.95, 0.0, 0.3], [-0.04, 0.84, 0.25, 0.22], [0.08, 0.84, -0.26, 0.22], [-0.2, 0.9, -0.2, 0.19], [0.22, 0.91, 0.2, 0.19]]
    .forEach(([x, y, z, r], i) => blob(g, [x, y, z], r, r * 0.34, r, leaf, 1, i + 3));
  return g.build();
}

function cactusGeometry(v) {
  const g = new Geo(), rng = mulberry32(40 + v);
  const col = (t, k, a) => { const s = 0.78 + 0.22 * Math.cos(a * 8); return [0.3 * s, 0.46 * s, 0.22 * s]; };
  if (v === 2) {
    // bochkasimon kaktus to'plami
    [[0, 0, 0.26, 0.5], [0.4, 0.1, 0.2, 0.36], [-0.34, -0.12, 0.17, 0.3], [0.1, -0.4, 0.15, 0.24]].forEach(([x, z, r, h]) => {
      rod(g, [x, 0, z], [x, h, z], r, col, 16, 0.16);
      blob(g, [x, h + 0.01, z], r * 0.22, r * 0.06, r * 0.22, () => [0.95, 0.7, 0.2], 0, 5);
    });
  } else {
    const h = v === 0 ? 1 : 0.9;
    rod(g, [0, 0, 0], [0, h, 0], 0.15, col, 16, 0.1);
    const arms = v === 0 ? [[0.45, 0.28, -1], [0.58, 0.3, 1]] : [[0.5, 0.26, 1]];
    for (const [y, len, side] of arms) {
      rod(g, [0, y, 0], [side * len, y + 0.04, 0], 0.095, col, 12, 0.1);
      rod(g, [side * len, y + 0.04, 0], [side * len, y + 0.04 + 0.26 + rng() * 0.12, 0], 0.095, col, 12, 0.1);
    }
    blob(g, [0, h + 0.02, 0], 0.04, 0.02, 0.04, () => [0.95, 0.4, 0.55], 0, 9);
  }
  return g.build();
}

function bushGeometry() {
  const g = new Geo(), rng = mulberry32(55);
  const twig = (t) => [0.4 + t * 0.1, 0.33 + t * 0.06, 0.22];
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + rng() * 0.4, len = 0.4 + rng() * 0.35, hi = 0.35 + rng() * 0.4;
    const pts = [0, 1, 2, 3].map((i) => { const t = i / 3; return [Math.cos(a) * len * t, hi * Math.sin(t * 1.5) * 0.85, Math.sin(a) * len * t]; });
    tube(g, pts, [0.016, 0.012, 0.008, 0.004], 4, twig);
    const e = pts[3];
    blob(g, [e[0], e[1] + 0.02, e[2]], 0.12, 0.08, 0.12, (x, y, z, h) => [0.5 + h * 0.12, 0.5 + h * 0.1, 0.3 + h * 0.05], 0, k);
    const m = pts[2];
    blob(g, [m[0], m[1], m[2]], 0.09, 0.06, 0.09, (x, y, z, h) => [0.46 + h * 0.1, 0.47 + h * 0.1, 0.28], 0, k + 20);
  }
  return g.build();
}

function reedGeometry() {
  const g = new Geo(), rng = mulberry32(66);
  for (let k = 0; k < 16; k++) {
    const a = rng() * 6.28, d = rng() * 0.35, h = 0.8 + rng() * 0.7, lean = (0.1 + rng() * 0.3) * h, la = rng() * 6.28;
    const base = [Math.cos(a) * d, 0, Math.sin(a) * d];
    const S = 4, pts = [], cols = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S;
      pts.push([base[0] + Math.cos(la) * lean * t * t, h * t, base[2] + Math.sin(la) * lean * t * t]);
      cols.push([0.2 + t * 0.35, 0.26 + t * 0.28, 0.1 + t * 0.1]);
    }
    const s = [-Math.sin(la + 1.2), 0, Math.cos(la + 1.2)];
    for (let i = 0; i < S; i++) {
      const w0 = 0.035 * (1 - i / S), w1 = 0.035 * (1 - (i + 1) / S);
      g.quad(
        { p: [pts[i][0] - s[0] * w0, pts[i][1], pts[i][2] - s[2] * w0], n: [0, 1, 0], c: cols[i] },
        { p: [pts[i][0] + s[0] * w0, pts[i][1], pts[i][2] + s[2] * w0], n: [0, 1, 0], c: cols[i] },
        { p: [pts[i + 1][0] + s[0] * w1, pts[i + 1][1], pts[i + 1][2] + s[2] * w1], n: [0, 1, 0], c: cols[i + 1] },
        { p: [pts[i + 1][0] - s[0] * w1, pts[i + 1][1], pts[i + 1][2] - s[2] * w1], n: [0, 1, 0], c: cols[i + 1] },
      );
    }
  }
  return g.build();
}

// ---------------- binolar ----------------
function adobe(M, o, rng) {
  const b = new Builder(0.3);
  const { hx, hz } = o, v = o.variant, wallM = M.plaster[v], H = 3.7, top = 0.45 + H;
  b.box(M.stone, hx * 2 + 0.3, 1.0, hz * 2 + 0.3, 0, 0, 0);
  b.box(wallM, hx * 2, H, hz * 2, 0, 0.45 + H / 2, 0);
  // sinch devor tepasidagi to'siq
  for (const sx of [-1, 1]) b.box(wallM, 0.36, 0.6, hz * 2 + 0.1, sx * (hx - 0.12), top + 0.28, 0);
  for (const sz of [-1, 1]) b.box(wallM, hx * 2, 0.6, 0.36, 0, top + 0.28, sz * (hz - 0.12));
  b.box(M.roof[v], hx * 2 - 0.6, 0.14, hz * 2 - 0.6, 0, top + 0.07, 0);
  // devordan chiqib turgan yog'och to'sinlar
  for (let x = -hx + 0.7; x < hx - 0.5; x += 0.95) for (const sz of [-1, 1]) b.cyl(M.darkWood, 0.085, 0.085, 0.95, x, top - 0.35, sz * (hz + 0.28), Math.PI / 2, 0, 0, 7);
  for (let z = -hz + 0.7; z < hz - 0.5; z += 1.05) for (const sx of [-1, 1]) b.cyl(M.darkWood, 0.085, 0.085, 0.95, sx * (hx + 0.28), top - 0.5, z, 0, 0, Math.PI / 2, 7);
  // eshik, derazalar
  const dx = hx * 0.3;
  b.box(M.darkWood, 1.5, 2.45, 0.12, dx, 0.45 + 1.22, hz + 0.02);
  b.box(M.char, 1.15, 2.15, 0.14, dx, 0.45 + 1.1, hz + 0.04);
  for (const sx of [-1, 1]) {
    b.box(M.darkWood, 0.14, 0.95, 0.75, sx * (hx + 0.02), 0.45 + 2.3, hz * 0.2);
    b.box(M.char, 0.16, 0.7, 0.55, sx * (hx + 0.03), 0.45 + 2.3, hz * 0.2);
    b.box(M.char, 0.2, 0.5, 0.18, sx * (hx + 0.04), 0.45 + 2.3, -hz * 0.5, 0, 0, 0);
  }
  b.box(M.darkWood, 0.75, 0.14, 0.5, -hx * 0.5, 0.45 + 2.3, hz + 0.02);
  b.box(M.char, 0.55, 0.55, 0.14, -hx * 0.5, 0.45 + 2.3, hz + 0.03);
  // soyabon
  if (v !== 2) {
    b.box(M.cloth[v === 0 ? 1 : 2], 2.5, 0.07, 1.7, dx, 3.0, hz + 0.85, 0.28, 0, 0);
    for (const s of [-1, 1]) b.cyl(M.darkWood, 0.06, 0.06, 2.4, dx + s * 1.15, 1.7, hz + 1.55, 0, 0, 0, 6);
  }
  // xumlar va tom usti
  b.add(new THREE.SphereGeometry(0.45, 12, 9), M.pot, dx + 1.35, 0.45 + 0.42, hz + 0.65);
  b.cyl(M.pot, 0.2, 0.3, 0.22, dx + 1.35, 0.45 + 0.95, hz + 0.65, 0, 0, 0, 12);
  b.add(new THREE.SphereGeometry(0.34, 10, 8), M.pot, -hx * 0.6, top + 0.62, -hz * 0.3);
  b.box(M.rug, 1.2, 0.04, 0.8, hx * 0.2, top + 0.17, hz * 0.2, 0, 0.3, 0);
  if (v === 0) {
    // tom ustiga chiqadigan zina
    for (let k = 0; k < 6; k++) b.box(wallM, 0.9, 0.5 * (k + 1), 0.55, hx + 0.6, 0.45 + 0.25 * (k + 1), -hz * 0.6 + k * 0.5 - 0.5);
  } else if (v === 1) {
    b.box(wallM, hx * 0.9, 1.5, hz * 0.8, -hx * 0.5, top + 0.75, -hz * 0.1);
    b.box(M.roof[1], hx * 0.9 + 0.5, 0.14, hz * 0.8 + 0.5, -hx * 0.5, top + 1.55, -hz * 0.1);
    b.box(M.char, 0.8, 0.9, 0.14, -hx * 0.5, top + 0.75, hz * 0.7 + 0.03);
  } else {
    b.add(new THREE.SphereGeometry(hz * 0.55, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), wallM, 0, top + 0.5, 0);
    b.cyl(M.gold, 0.05, 0.05, 0.8, 0, top + 0.5 + hz * 0.55 + 0.35, 0, 0, 0, 0, 6);
    b.cyl(wallM, hz * 0.6, hz * 0.6, 0.5, 0, top + 0.25, 0, 0, 0, 0, 16);
  }
  // narvon
  for (const s of [-1, 1]) b.box(M.darkWood, 0.09, 4.6, 0.09, -hx - 0.1 + 0.0, 2.3, -hz * 0.1 + s * 0.3, 0, 0, 0.08);
  for (let y = 0.7; y < 4.2; y += 0.55) b.box(M.darkWood, 0.07, 0.07, 0.62, -hx - 0.1 + y * 0.08 - 0.02, y, -hz * 0.1);
  return b.build();
}

function tent(M, o, rng, ruined) {
  const b = new Builder(0.4);
  const { hx, hz } = o, H = 2.3, cloth = M.cloth[o.variant % 3];
  if (ruined) {
    b.box(cloth, hx * 2, 0.07, hz * 2, 0, 0.18, 0, 0.12, 0.2, 0.1);
    b.box(cloth, hx * 1.2, 0.07, hz * 1.4, hx * 0.5, 0.35, -hz * 0.2, -0.2, 0.5, 0.2);
    for (let i = 0; i < 3; i++) b.cyl(M.darkWood, 0.07, 0.07, 3 + rng(), (rng() - 0.5) * hx, 0.28 + i * 0.05, (rng() - 0.5) * hz, 0, rng() * 3, Math.PI / 2 - 0.1 + rng() * 0.2, 6);
    b.box(M.rug, 2, 0.04, 1.4, 0, 0.06, hz * 0.4, 0, 0.2, 0);
    return b.build();
  }
  const ang = Math.atan2(H, hx), len = Math.hypot(hx, H) + 0.25;
  for (const s of [-1, 1]) b.box(cloth, len, 0.06, hz * 2 + 0.4, s * hx / 2, H / 2, 0, 0, 0, -s * ang);
  b.cyl(M.darkWood, 0.07, 0.07, hz * 2 + 1.0, 0, H + 0.04, 0, Math.PI / 2, 0, 0, 7);
  for (const s of [-1, 1]) {
    b.cyl(M.darkWood, 0.08, 0.1, H + 0.2, 0, H / 2 + 0.1, s * (hz + 0.4), 0, 0, 0, 7);
    // arqon va qoziqlar
    for (const e of [-1, 1]) {
      b.cyl(M.darkWood, 0.05, 0.05, 0.6, e * (hx + 1.05), 0.25, s * (hz - 0.2), 0, 0, e * 0.4, 6);
      b.box(M.sand, 0.03, Math.hypot(1.05 + 0.15, H - 0.2), 0.03, e * (hx + 0.4), H * 0.5 + 0.05, s * (hz - 0.2), 0, 0, -e * Math.atan2(1.2, H - 0.2));
    }
  }
  // ichki: gilam, yostiqlar, chiroq
  b.box(M.rug, hx * 1.7, 0.05, hz * 1.9, 0, 0.1, 0);
  b.box(M.rug, hx * 1.1, 0.05, 1.3, 0, 0.1, hz + 1.2, 0, 0.1, 0);
  for (const s of [-1, 1]) b.box(M.cloth[(o.variant + 1) % 3], 0.9, 0.3, 0.5, s * hx * 0.45, 0.3, -hz * 0.55, 0, s * 0.3, 0);
  b.cyl(M.iron, 0.12, 0.12, 0.3, hx * 0.3, 0.28, hz * 0.4, 0, 0, 0, 8);
  b.add(new THREE.SphereGeometry(0.22, 10, 8), M.pot, -hx * 0.3, 0.32, hz + 1.5);
  return b.build();
}

// ---------------- minora, obelisk, ustun ----------------
function ziggurat(M, rng) {
  const b = new Builder(0.3);
  const tiers = [[3.35, 2.5], [2.9, 2.4], [2.45, 2.4], [2.0, 2.3], [1.55, 2.2]];
  let y = -0.5;
  tiers.forEach(([r, h], ti) => {
    b.cyl(ti % 2 ? M.deep : M.stone, r, r + 0.12, h, 0, y + h / 2, 0, 0, 0, 0, 20);
    b.cyl(M.deep, r + 0.2, r + 0.2, 0.3, 0, y + h - 0.05, 0, 0, 0, 0, 20);
    b.cyl(M.deep, r + 0.12, r + 0.16, 0.3, 0, y + 0.1, 0, 0, 0, 0, 20);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + ti * 0.3;
      b.box(M.char, 0.55, h * 0.4, 0.2, Math.sin(a) * (r + 0.04), y + h * 0.5, Math.cos(a) * (r + 0.04), 0, a, 0);
      b.box(M.deep, 0.9, 0.1, 0.3, Math.sin(a) * (r + 0.06), y + h * 0.5 - h * 0.24, Math.cos(a) * (r + 0.06), 0, a, 0);
    }
    y += h - 0.2;
  });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    for (let s = 0; s < 5; s++) {
      const d = 3.35 + 1.9 - s * 0.5, hh = (s + 1) * 0.5;
      b.box(M.stone, 1.6, hh, 0.62, Math.sin(a) * d, -0.5 + hh / 2, Math.cos(a) * d, 0, a, 0);
    }
  }
  b.box(M.stone, 1.7, 1.35, 1.7, 0, y + 0.6, 0);
  b.box(M.char, 0.7, 0.9, 0.2, 0, y + 0.5, 0.86);
  b.add(new THREE.ConeGeometry(1.35, 0.9, 4), M.gold, 0, y + 1.7, 0, 0, Math.PI / 4, 0);
  b.cyl(M.iron, 0.07, 0.07, 3.8, 0, y + 3.4, 0, 0, 0, 0, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.cyl(M.iron, 0.12, 0.2, 0.5, Math.sin(a) * 1.1, y + 0.55 + 1.1, Math.cos(a) * 1.1, 0, 0, 0, 8);
  }
  return b.build();
}

function obelisk(M) {
  const b = new Builder(0.3);
  b.box(M.deep, 2.3, 0.5, 2.3, 0, -0.1, 0);
  b.box(M.stone, 1.9, 0.5, 1.9, 0, 0.4, 0);
  b.add(new THREE.CylinderGeometry(0.5, 0.8, 6.6, 4), M.stone, 0, 3.95, 0, 0, Math.PI / 4, 0);
  b.add(new THREE.ConeGeometry(0.5 / Math.SQRT2 * Math.SQRT2, 1.1, 4), M.gold, 0, 7.8, 0, 0, Math.PI / 4, 0);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    for (let j = 0; j < 5; j++) b.box(M.char, 0.1 + (j % 2) * 0.12, 0.34, 0.06, Math.sin(a) * (0.7 - j * 0.035), 1.8 + j * 0.85, Math.cos(a) * (0.7 - j * 0.035), 0, a, 0);
  }
  return b.build();
}

function column(M, o, rng) {
  const b = new Builder(0.3);
  const h = o.h;
  b.cyl(M.deep, 0.85, 0.95, 0.45, 0, 0.05, 0, 0, 0, 0, 14);
  let y = 0.28;
  while (y < h - 0.5) {
    const dh = 0.85 + rng() * 0.2;
    b.cyl(M.stone, 0.55, 0.6, dh, rng() * 0.03, y + dh / 2, rng() * 0.03, 0, rng(), 0, 14);
    b.cyl(M.deep, 0.62, 0.62, 0.08, 0, y + dh, 0, 0, 0, 0, 14);
    y += dh + 0.04;
  }
  // sinib tushgan uchi
  for (let i = 0; i < 4; i++) b.box(M.stone, 0.3 + rng() * 0.3, 0.3 + rng() * 0.5, 0.3 + rng() * 0.3, Math.cos(i * 1.7) * 0.28, y + 0.1, Math.sin(i * 1.7) * 0.28, rng(), rng() * 3, rng());
  b.cyl(M.stone, 0.55, 0.55, 1.0, 1.15, 0.55, 0.5, 0, 0.4, Math.PI / 2, 12);
  b.cyl(M.stone, 0.5, 0.55, 0.7, -0.5, 0.35, 1.1, 0, 0, Math.PI / 2 - 0.2, 12);
  return b.build();
}

// ---------------- kuygan texnika ----------------
function wreck(M, o, rng) {
  const b = new Builder(0.45);
  if (o.variant === 0) {
    // jangovar mashina korpusi
    b.box(M.rust, 5.6, 0.95, 2.5, 0, 0.9, 0);
    b.box(M.rust, 2.0, 0.6, 2.4, 2.9, 0.75, 0, 0, 0, -0.45);
    for (const s of [-1, 1]) {
      b.box(M.burnt, 6.1, 0.85, 0.62, 0, 0.55, s * 1.5);
      for (let i = 0; i < 6; i++) b.cyl(M.iron, 0.36, 0.36, 0.2, -2.4 + i * 0.96, 0.46, s * 1.82, Math.PI / 2, 0, 0, 12);
      b.cyl(M.iron, 0.4, 0.4, 0.25, 3.0, 0.62, s * 1.8, Math.PI / 2, 0, 0, 12);
    }
    b.cyl(M.rust, 1.05, 1.15, 0.6, -0.5, 1.7, 0.1, 0.05, 0, 0.12, 16);
    b.box(M.burnt, 1.2, 0.5, 1.2, -0.7, 2.1, 0.2);
    b.cyl(M.iron, 0.11, 0.13, 3.6, 1.7, 1.55, 1.1, 0.25, 0.9, Math.PI / 2 - 0.06, 10);
    b.box(M.burnt, 2.4, 0.2, 1.6, -2.0, 1.45, -0.3, 0.05, 0, 0.2);
    b.cyl(M.rust, 0.5, 0.5, 0.12, 1.5, 0.08, -2.3, 0, 0, 0, 14);
    // jangdan keyingi shaklsiz chiqindilar
    for (let i = 0; i < 8; i++) b.box(i % 2 ? M.burnt : M.rust, 0.3 + rng() * 0.8, 0.12 + rng() * 0.3, 0.3 + rng() * 0.8, (rng() - 0.5) * 7, 0.18, (rng() - 0.5) * 4.5, rng(), rng() * 6, rng());
  } else {
    // yuk mashinasi: kabina, kuzov, g'ildiraklar
    b.box(M.rust, 2.0, 1.7, 2.6, 2.3, 1.2, 0);
    b.box(M.burnt, 0.12, 0.9, 2.0, 3.35, 1.55, 0);
    b.box(M.rust, 4.2, 0.35, 2.7, -1.0, 0.8, 0);
    for (const s of [-1, 1]) b.box(M.rust, 4.0, 0.9, 0.12, -1.0, 1.35, s * 1.3, 0, 0, s * 0.08);
    for (let i = 0; i < 4; i++) b.box(M.burnt, 0.08, 1.7, 0.08, -2.6 + i * 1.2, 1.6, 0, 0, 0, 0.1 * (i - 1.5), 0);
    for (const [x, z] of [[2.4, 1.3], [2.4, -1.3], [-0.2, 1.4], [-2.2, 1.4], [-0.2, -1.4]]) {
      b.cyl(M.burnt, 0.62, 0.62, 0.45, x, 0.55, z, Math.PI / 2, 0, 0, 14);
      b.cyl(M.iron, 0.28, 0.28, 0.5, x, 0.55, z, Math.PI / 2, 0, 0, 10);
    }
    b.cyl(M.burnt, 0.62, 0.62, 0.45, -2.6, 0.3, -2.0, 0.2, 0.4, 0.1, 14);
    for (let i = 0; i < 7; i++) b.box(i % 2 ? M.burnt : M.rust, 0.3 + rng() * 0.7, 0.1 + rng() * 0.3, 0.3 + rng() * 0.7, (rng() - 0.5) * 7, 0.15, (rng() - 0.5) * 4.5, rng(), rng() * 6, rng());
  }
  return b.build();
}

// ---------------- asosiy qurilish ----------------
export function buildDesertProps(scene, world) {
  const M = desertMaterials();
  const views = new Map();
  const falling = [];
  const dummy = new THREE.Object3D();
  const quatA = new THREE.Quaternion(), quatB = new THREE.Quaternion(), axis = new THREE.Vector3();
  const place = (group, o, sink = 0) => {
    group.position.set(o.x, o.y - sink, o.z);
    group.rotation.y = o.rot;
    scene.add(group);
    return group;
  };

  const batched = { crate: [], barrel: [] };
  const palms = [], acacias = [], cacti = [[], [], []], rocks = [[], [], [], []];
  const makers = { house: adobe, wall, sandbag: sandbags, tent };
  for (const o of world.obstacles) {
    if (batched[o.type]) { batched[o.type].push(o); continue; }
    if (o.type === 'tree') { (o.variant === 0 ? palms : acacias).push(o); continue; }
    if (o.type === 'cactus') { cacti[o.variant].push(o); continue; }
    if (o.type === 'rock') { rocks[o.variant].push(o); continue; }
    const rng = mulberry32(o.id * 977 + 3);
    if (o.type === 'tower') { place([ziggurat, obelisk, column][o.variant](M, o.variant === 2 ? o : rng, rng), o); continue; }
    if (o.type === 'wreck') { place(wreck(M, o, rng), o, 0.08); continue; }
    if (o.type === 'hedgehog') { place(hedgehog(M), o); continue; }
    const intact = place(makers[o.type](M, o, rng), o, o.type === 'wall' ? 0.05 : 0);
    let rubble = null;
    if (o.type === 'house') rubble = houseRubble(M, o, rng);
    else if (o.type === 'wall') rubble = wall(M, o, rng, true);
    else if (o.type === 'sandbag') rubble = sandbags(M, o, rng, true);
    else if (o.type === 'tent') rubble = tent(M, o, rng, true);
    if (rubble) { place(rubble, o); rubble.visible = false; }
    views.set(o.id, {
      destroy() { intact.visible = false; if (rubble) rubble.visible = true; },
      restore() { intact.visible = true; if (rubble) rubble.visible = false; },
    });
  }

  // yashik va bochkalar
  for (const [type, list] of Object.entries(batched)) {
    const proto = type === 'crate' ? crate(M, { hx: 0.88, h: 1.76 }) : barrel(M);
    const meshes = proto.children.map((c) => new THREE.InstancedMesh(c.geometry, c.material, list.length));
    list.forEach((o, i) => {
      const set = (scale) => {
        dummy.position.set(o.x, o.y - 0.03, o.z);
        dummy.rotation.set(0, o.rot, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        for (const m of meshes) { m.setMatrixAt(i, dummy.matrix); m.instanceMatrix.needsUpdate = true; }
      };
      set(1);
      views.set(o.id, { destroy: () => set(0), restore: () => set(1) });
    });
    for (const m of meshes) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  }

  // qoyalar (qumtosh) va mayda toshlar
  rocks.forEach((list, v) => {
    const mesh = new THREE.InstancedMesh(rockGeometry(v + 1), M.rock, list.length);
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y + o.r * 0.18, o.z);
      dummy.rotation.set(0, o.rot, 0);
      dummy.scale.set(o.r * 1.12, o.h * 0.9, o.r * 1.12);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  });
  const scatterRng = mulberry32(404);
  const free = (x, z, pad = 0) => {
    const y = heightAt(x, z);
    if (y < WATER_LEVEL + 0.4) return false;
    for (const b of BASES) if (Math.hypot(x - b.x, z - b.z) < 24 + pad) return false;
    return true;
  };
  {
    const mesh = new THREE.InstancedMesh(rockGeometry(7), M.rock, 900);
    for (let i = 0; i < 900; i++) {
      const x = (scatterRng() - 0.5) * 400, z = (scatterRng() - 0.5) * 400, s = 0.08 + scatterRng() ** 3 * 0.55;
      dummy.position.set(x, heightAt(x, z) - s * 0.15, z);
      dummy.rotation.set(scatterRng(), scatterRng() * 6, scatterRng());
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // ---- o'simliklar: o'yin ichidagi (yiqiladigan) va bezak ----
  const wind = (m, k) => addWind(m, k, 1);
  const plantMat = (k, side = THREE.DoubleSide) => wind(new THREE.MeshLambertMaterial({ vertexColors: true, side }), k);
  const grown = (list, geo, mat, { widen = 1, tint = 0.18, name } = {}) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const color = new THREE.Color();
    const rng = mulberry32(700 + list.length);
    list.forEach((o, i) => {
      const set = (tilt, dx, dz, sink = 0) => {
        dummy.position.set(o.x, o.y - 0.12 - sink, o.z);
        axis.set(dz, 0, -dx).normalize();
        quatA.setFromAxisAngle(axis, tilt);
        quatB.setFromAxisAngle(up, o.rot);
        dummy.quaternion.copy(quatA).multiply(quatB);
        dummy.scale.set(o.h * widen, o.h, o.h * widen);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      };
      set(0, 1, 0);
      const k = 1 - tint + rng() * tint * 2;
      mesh.setColorAt(i, color.setRGB(k, k * (0.95 + rng() * 0.1), k * 0.92));
      if (o.id === undefined) return;
      let anim = null;
      views.set(o.id, {
        destroy(dx = 1, dz = 0, instant = false) {
          anim = { t: instant ? 5 : 0, set, dx, dz, groundTilt: Math.PI / 2 - 0.06 };
          if (instant) set(anim.groundTilt, dx, dz, 0.1);
          else falling.push(anim);
        },
        restore() { if (anim) anim.t = 99; anim = null; set(0, 1, 0); },
      });
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.frustumCulled = false;
    scene.add(mesh);
  };
  grown(palms, palmGeometry(), plantMat(0.012), { widen: 1.05 });
  grown(acacias, acaciaGeometry(), plantMat(0.01), { widen: 1.15 });
  cacti.forEach((list, v) => grown(list, cactusGeometry(v), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { widen: 1 }));

  // quruq butalar (to'qnashuvsiz bezak)
  {
    const bushes = [];
    const rng = mulberry32(909);
    for (let i = 0; i < 3200 && bushes.length < 950; i++) {
      const x = (rng() - 0.5) * 400, z = (rng() - 0.5) * 400, y = heightAt(x, z);
      if (!free(x, z, 4)) continue;
      const slope = Math.abs(heightAt(x + 1, z) - y) + Math.abs(heightAt(x, z + 1) - y);
      const [clay, rock, flag] = desertSplat(x, z, Math.min(1, slope * 0.5));
      if (clay > 0.3 || rock > 0.25 || flag > 0.1 || slope > 1.0) continue;
      if (fbm(x / 26 + 4, z / 26 + 9, 3) < 0.38 && rng() < 0.7) continue;
      bushes.push({ x, y, z, s: 0.5 + rng() * 1.1, rot: rng() * 6 });
    }
    const mesh = new THREE.InstancedMesh(bushGeometry(), plantMat(0.05), bushes.length);
    const color = new THREE.Color();
    bushes.forEach((o, i) => {
      dummy.position.set(o.x, o.y - 0.05, o.z);
      dummy.rotation.set(0, o.rot, 0);
      dummy.scale.setScalar(o.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const k = 0.8 + rng() * 0.35;
      mesh.setColorAt(i, color.setRGB(k, k * (0.93 + rng() * 0.1), k * 0.9));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // voha qirg'oqlaridagi qamishlar
  {
    const reeds = [];
    const rng = mulberry32(1212);
    for (const [ox, oz, r] of [...OASES, ...OASES.map(([a, b, c]) => [-a, -b, c])])
      for (let i = 0; i < 90 && reeds.length < 400; i++) {
        const a = rng() * Math.PI * 2, d = r * (0.85 + rng() * 0.55);
        const x = ox + Math.cos(a) * d, z = oz + Math.sin(a) * d, y = heightAt(x, z);
        if (y < WATER_LEVEL - 0.25 || y > WATER_LEVEL + 0.9) continue;
        reeds.push({ x, y, z, s: 0.8 + rng() * 0.9, rot: rng() * 6 });
      }
    if (reeds.length) {
      const mesh = new THREE.InstancedMesh(reedGeometry(), plantMat(0.09), reeds.length);
      reeds.forEach((o, i) => {
        dummy.position.set(o.x, o.y - 0.1, o.z);
        dummy.rotation.set(0, o.rot, 0);
        dummy.scale.setScalar(o.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
  }

  const { flags, setCapture } = buildObjectives(scene, M);
  return {
    destroy(id, dx, dz, instant) { views.get(id)?.destroy(dx, dz, instant); },
    restore(id) { views.get(id)?.restore(); },
    restoreAll() { falling.length = 0; for (const v of views.values()) v.restore(); },
    setCapture,
    update(dt, time) {
      for (const f of flags) f.userData.time.value = time + f.position.x;
      for (let i = falling.length - 1; i >= 0; i--) {
        const a = falling[i];
        if (a.t > 50) { falling.splice(i, 1); continue; }
        a.t += dt;
        const k = Math.min(1, (a.t / 1.1) ** 2.2);
        const bounce = a.t > 1.1 ? Math.max(0, Math.sin((a.t - 1.1) * 11)) * 0.07 * Math.max(0, 1 - (a.t - 1.1) * 2) : 0;
        a.set(a.groundTilt * k - bounce, a.dx, a.dz, 0.1 * k);
        if (a.t > 1.8) falling.splice(i, 1);
      }
    },
  };
}
