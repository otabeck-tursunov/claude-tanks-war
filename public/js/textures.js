// Barcha teksturalar kod bilan chiziladi — tashqi fayl yo'q
import * as THREE from 'three';
import { mulberry32 } from '/shared/map.js';

const rng = mulberry32(99);
const R = (a, b) => a + rng() * (b - a);

// choksiz (takrorlanadigan) shovqin
function periodicNoise(period, seed) {
  const r = mulberry32(seed);
  const g = new Float32Array(period * period).map(() => r());
  const at = (i, j) => g[((j % period) + period) % period * period + ((i % period) + period) % period];
  return (u, v) => {
    const x = u * period, y = v * period;
    const i = Math.floor(x), j = Math.floor(y);
    let a = x - i, b = y - j;
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

export function tileFbm(seed, base = 4, oct = 5) {
  const layers = Array.from({ length: oct }, (_, i) => periodicNoise(base << i, seed + i * 31));
  return (u, v) => {
    let s = 0, a = 0.5;
    for (const l of layers) { s += a * l(u, v); a *= 0.55; }
    return s / (0.5 * (1 - Math.pow(0.55, oct)) / 0.45);
  };
}

export function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

export function texture(canvas, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function pixels(size, fn) {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [r, g, b, a = 255] = fn(x / size, y / size, x, y);
      img.data.set([r, g, b, a], (y * size + x) * 4);
    }
  ctx.putImageData(img, 0, 0);
  return [c, ctx];
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

export function noiseColor(size, colors, seed, { base = 4, grain = 18, contrast = 1.8 } = {}) {
  const n = tileFbm(seed, base), m = tileFbm(seed + 500, base * 3, 4);
  const cols = colors.map(hex);
  return pixels(size, (u, v) => {
    let c = mix(cols[0], cols[1], (n(u, v) - 0.5) * contrast + 0.5);
    if (cols[2]) c = mix(c, cols[2], (m(u, v) - 0.55) * 4);
    const g = (rng() - 0.5) * grain;
    return [c[0] + g, c[1] + g, c[2] + g];
  });
}

// yorqinlikdan normal xarita yasash
export function normalFromCanvas(src, strength = 2) {
  const size = src.width, h = src.height;
  const d = src.getContext('2d').getImageData(0, 0, size, h).data;
  const lum = (x, y) => {
    const i = (((y + h) % h) * size + ((x + size) % size)) * 4;
    return (d[i] + d[i + 1] + d[i + 2]) / 765;
  };
  const [c, ctx] = makeCanvas(size, h);
  const img = ctx.createImageData(size, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < size; x++) {
      const nx = (lum(x - 1, y) - lum(x + 1, y)) * strength, ny = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      img.data.set([(nx / l) * 127 + 128, (ny / l) * 127 + 128, (1 / l) * 127 + 128, 255], (y * size + x) * 4);
    }
  ctx.putImageData(img, 0, 0);
  return texture(c, { srgb: false });
}

function strokes(ctx, size, count, colors, len, width) {
  for (let i = 0; i < count; i++) {
    const x = rng() * size, y = rng() * size, a = R(-0.7, 0.7) - Math.PI / 2, l = R(len * 0.4, len);
    ctx.strokeStyle = colors[(rng() * colors.length) | 0];
    ctx.lineWidth = R(width * 0.5, width);
    for (const ox of [0, -size, size])
      for (const oy of [0, -size, size]) {
        if (Math.abs(x + ox - size / 2) > size / 2 + len || Math.abs(y + oy - size / 2) > size / 2 + len) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        ctx.stroke();
      }
  }
}

function pebbles(ctx, size, count, colors, rmin, rmax) {
  for (let i = 0; i < count; i++) {
    const x = rng() * size, y = rng() * size, r = R(rmin, rmax);
    for (const ox of [0, -size, size])
      for (const oy of [0, -size, size]) {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath(); ctx.ellipse(x + ox + 1.5, y + oy + 2, r, r * 0.75, 0, 0, 7); ctx.fill();
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath(); ctx.ellipse(x + ox, y + oy, r, r * 0.75, 0, 0, 7); ctx.fill();
      }
  }
}

export function groundTextures() {
  const S = 512;
  const [grass, g] = noiseColor(S, [0x46601f, 0x6d8631, 0x8c8a44], 1, { base: 5 });
  strokes(g, S, 5200, ['#35491899', '#7f9c3a99', '#a4ad5588', '#506d2299'], 11, 1.8);
  const [dirt, d] = noiseColor(S, [0x6b5236, 0x96794f, 0x57422c], 2, { base: 5, grain: 26 });
  pebbles(d, S, 340, ['#8d7a60', '#a8957a', '#6e5d47'], 1, 4.5);
  const [rock, r] = noiseColor(S, [0x55534e, 0x93897a, 0x3c3b38], 3, { base: 3, grain: 22, contrast: 2.8 });
  strokes(r, S, 120, ['#2b2a2766', '#c0b7a655'], 46, 2);
  const [cobble, cb] = noiseColor(S, [0x4c463c, 0x5f574a], 4);
  const step = S / 12;
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 12; i++) {
      const v = R(90, 145) | 0;
      const x = (i + (j % 2) * 0.5) * step + R(-2, 2), y = j * step + R(-2, 2);
      for (const ox of [0, -S]) {
        cb.fillStyle = `rgb(${v + 8},${v},${v - 14})`;
        cb.beginPath(); cb.roundRect(x + ox + 3, y + 3, step - 6, step - 6, 12); cb.fill();
      }
    }
  return {
    grass: texture(grass), dirt: texture(dirt), rock: texture(rock), cobble: texture(cobble),
    detailNormal: normalFromCanvas(dirt, 2.2),
  };
}

export function brickTexture(brick, mortar, seed, rows = 12, cols = 6) {
  const S = 512;
  const [c, ctx] = noiseColor(S, [mortar, mortar - 0x101010], seed);
  const h = S / rows, w = S / cols;
  const base = hex(brick);
  for (let j = 0; j < rows; j++)
    for (let i = -1; i < cols; i++) {
      const k = R(0.72, 1.12);
      ctx.fillStyle = `rgb(${base.map((v) => Math.min(255, v * k) | 0).join(',')})`;
      const x = (i + (j % 2) * 0.5) * w;
      ctx.fillRect(x + 3, j * h + 3, w - 5, h - 5);
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.fillRect(x + 3, j * h + h - 8, w - 5, 5);
    }
  pebbles(ctx, S, 260, ['#00000022', '#ffffff18'], 1, 5);
  return { map: texture(c), normalMap: normalFromCanvas(c, 2.5) };
}

export function plasterTexture(color, seed) {
  const [c, ctx] = noiseColor(512, [color, color - 0x181a1c, color - 0x2c3034], seed, { base: 3, grain: 14 });
  strokes(ctx, 512, 40, ['#00000030'], 60, 1.2);
  return { map: texture(c), normalMap: normalFromCanvas(c, 1.5) };
}

export function roofTexture(color, seed) {
  const S = 256;
  const [c, ctx] = noiseColor(S, [color, color - 0x201008], seed);
  const rows = 10, cols = 10, h = S / rows, w = S / cols;
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i < cols; i++) {
      const x = (i + (j % 2) * 0.5) * w;
      ctx.fillStyle = `rgba(0,0,0,${R(0, 0.25)})`;
      ctx.fillRect(x, j * h, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x + w / 2, j * h + h * 0.35, w * 0.52, 0.25, Math.PI - 0.25); ctx.stroke();
    }
  }
  return { map: texture(c), normalMap: normalFromCanvas(c, 3) };
}

export function woodTexture(color, seed) {
  const S = 256;
  const [c, ctx] = noiseColor(S, [color, color - 0x181008], seed, { base: 3 });
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = `rgba(30,15,5,${R(0.1, 0.35)})`;
    ctx.lineWidth = R(0.5, 2);
    const x = rng() * S;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + R(-6, 6), S * 0.33, x + R(-6, 6), S * 0.66, x, S); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(15,8,3,.8)';
  for (let i = 0; i < 5; i++) ctx.fillRect((i * S) / 5, 0, 3, S);
  return { map: texture(c), normalMap: normalFromCanvas(c, 2) };
}

export function camoTexture(palette, seed) {
  const S = 512;
  const [c, ctx] = noiseColor(S, [palette[0], palette[0]], seed, { grain: 10 });
  const blob = (color, count) => {
    for (let i = 0; i < count; i++) {
      const x = rng() * S, y = rng() * S, r = R(28, 70);
      const pts = Array.from({ length: 11 }, (_, k) => {
        const a = (k / 11) * Math.PI * 2, rr = r * R(0.45, 1.25);
        return [Math.cos(a) * rr * 1.5, Math.sin(a) * rr * 0.8];
      });
      ctx.fillStyle = color;
      for (const ox of [0, -S, S])
        for (const oy of [0, -S, S]) {
          ctx.beginPath();
          pts.forEach(([px, py], k) => {
            const [nx, ny] = pts[(k + 1) % pts.length];
            if (!k) ctx.moveTo(x + ox + px, y + oy + py);
            ctx.quadraticCurveTo(x + ox + px, y + oy + py, x + ox + (px + nx) / 2, y + oy + (py + ny) / 2);
          });
          ctx.fill();
        }
    }
  };
  blob('#' + palette[1].toString(16).padStart(6, '0'), 13);
  blob('#' + palette[2].toString(16).padStart(6, '0'), 9);
  // zang, chang va tirnalishlar
  strokes(ctx, S, 220, ['#00000040', '#c9b89a30', '#7a3d1a40'], 16, 1.4);
  pebbles(ctx, S, 90, ['#6b3c1c30', '#d8caa822'], 1, 6);
  // payvand choklari va boltlar
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2;
  for (let i = 0; i <= S; i += 128) {
    ctx.strokeRect(i, -2, 1, S + 4); ctx.strokeRect(-2, i, S + 4, 1);
    for (let k = 16; k < S; k += 32) {
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.arc(i + 7, k, 2.6, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.arc(i + 6, k - 1, 1.4, 0, 7); ctx.fill();
    }
  }
  return { map: texture(c), normalMap: normalFromCanvas(c, 1.2) };
}

export function barkTexture() {
  const [c, ctx] = noiseColor(256, [0x4a3524, 0x6b5036], 41);
  strokes(ctx, 256, 500, ['#20150c99', '#8a6c4a66'], 34, 3);
  return { map: texture(c), normalMap: normalFromCanvas(c, 3) };
}

// shaffof barg to'dasi
export function leafTexture(colors, needle = false) {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  for (let i = 0; i < (needle ? 900 : 420); i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * S * 0.45;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    ctx.fillStyle = colors[(rng() * colors.length) | 0];
    ctx.beginPath();
    ctx.ellipse(x, y, needle ? R(7, 14) : R(6, 12), needle ? R(1.2, 2.4) : R(3, 6), R(0, 6.3), 0, 7);
    ctx.fill();
  }
  return texture(c, { repeat: false });
}

export function puffTexture() {
  const n = tileFbm(77, 5, 5);
  const [c] = pixels(128, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const a = Math.max(0, 1 - d) * Math.max(0, (n(u, v) - 0.22) * 2.1);
    return [255, 255, 255, Math.min(255, a * 330)];
  });
  return texture(c, { repeat: false });
}

export function glowTexture() {
  const [c, ctx] = makeCanvas(128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return texture(c, { repeat: false });
}

export function scorchTexture() {
  const n = tileFbm(88, 6, 5);
  const [c] = pixels(256, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const a = Math.max(0, 1 - d - (n(u, v) - 0.5) * 0.9);
    return [14, 11, 8, Math.min(235, a * 420)];
  });
  return texture(c, { repeat: false });
}

export function trackMarkTexture() {
  const [c, ctx] = makeCanvas(64, 128);
  ctx.fillStyle = 'rgba(30,22,12,.35)'; ctx.fillRect(8, 0, 48, 128);
  ctx.fillStyle = 'rgba(20,14,8,.65)';
  for (let y = 0; y < 128; y += 22) ctx.fillRect(6, y, 52, 11);
  return texture(c, { repeat: false });
}

export function labelTexture(draw, w = 256, h = w) {
  const [c, ctx] = makeCanvas(w, h);
  draw(ctx, w, h);
  return texture(c, { repeat: false });
}

// ---------- cho'l teksturalari ----------
// Yorilgan loy: Voronoy hujayralari va qorong'u yoriqlar (choksiz)
function crackedClay(S, seed) {
  const r = mulberry32(seed), n = 56;
  const pts = Array.from({ length: n }, () => [r(), r()]);
  const tone = pts.map(() => 0.88 + r() * 0.24);
  const fine = tileFbm(seed + 3, 6, 4);
  const [c] = pixels(S, (u, v) => {
    let d1 = 9, d2 = 9, id = 0;
    for (let i = 0; i < n; i++) {
      let dx = Math.abs(u - pts[i][0]), dy = Math.abs(v - pts[i][1]);
      dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; id = i; } else if (d < d2) d2 = d;
    }
    const edge = d2 - d1;
    const crack = 1 - Math.min(1, Math.max(0, (edge - 0.004) / 0.012));
    const k = tone[id] * (0.92 + fine(u, v) * 0.16) * (1 - crack * 0.4) * (0.9 + Math.min(1, edge * 14) * 0.1);
    return [196 * k, 158 * k, 112 * k];
  });
  return c;
}

// Qumtosh qatlamlari: gorizontal rangli chiziqlar
function sandstoneStrata(S, seed) {
  const r = mulberry32(seed), n = tileFbm(seed + 1, 3, 4), g = tileFbm(seed + 2, 12, 3);
  const pal = [[184, 112, 64], [212, 158, 98], [140, 80, 44], [224, 188, 134], [168, 96, 54], [200, 138, 84]];
  const bands = Array.from({ length: 14 }, () => pal[(r() * pal.length) | 0]);
  const [c] = pixels(S, (u, v) => {
    const t = (v + (n(u, v) - 0.5) * 0.12) * bands.length;
    const i = Math.floor(t), f = t - i;
    const a = bands[((i % 14) + 14) % 14], b = bands[(((i + 1) % 14) + 14) % 14];
    const m = f > 0.82 ? (f - 0.82) / 0.18 : 0;
    const k = 0.9 + g(u, v) * 0.22 - (f < 0.06 ? 0.14 : 0);
    return [(a[0] + (b[0] - a[0]) * m) * k, (a[1] + (b[1] - a[1]) * m) * k, (a[2] + (b[2] - a[2]) * m) * k];
  });
  return c;
}

let desertCache = null;
export function desertTextures() {
  if (desertCache) return desertCache;
  const S = 512;
  const [sand, sg] = noiseColor(S, [0xd8b476, 0xeacd90, 0xc4964f], 11, { base: 6, grain: 14, contrast: 1.5 });
  strokes(sg, S, 2600, ['#f4dfaa44', '#b0834533', '#fff0c622'], 14, 1.2);
  const clay = crackedClay(256, 12);
  const [gravel, gg] = noiseColor(S, [0x9a8467, 0xb59b78, 0x7b6850], 13, { base: 6, grain: 30 });
  pebbles(gg, S, 1100, ['#c4ad88', '#8c7656', '#a9936c', '#6f5d44', '#d8c6a0'], 1, 4.2);
  const rock = sandstoneStrata(S, 14);
  const [flag, fg] = noiseColor(S, [0x9c8460, 0xb89c72], 15, { base: 4, grain: 16 });
  const step = S / 8;
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      const v = R(150, 205) | 0;
      const x = (i + (j % 2) * 0.5) * step + R(-2, 2), y = j * step + R(-2, 2);
      for (const ox of [0, -S]) {
        fg.fillStyle = `rgb(${v + 20},${v},${v - 38})`;
        fg.beginPath(); fg.roundRect(x + ox + 3, y + 3, step - 6, step - 6, 6); fg.fill();
        fg.strokeStyle = 'rgba(60,40,20,.35)'; fg.lineWidth = 2; fg.stroke();
      }
    }
  strokes(fg, S, 160, ['#3c281455', '#e8d2a044'], 30, 1.6);
  return desertCache = {
    sand: texture(sand), clay: texture(clay), gravel: texture(gravel), rock: texture(rock), flag: texture(flag),
    detailNormal: normalFromCanvas(sand, 2.4),
  };
}
