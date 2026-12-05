// Tank harakati, to'qnashuvlar va ballistika (server + klient bashorati)
import { CLASSES, GRAVITY, MAP_HALF, WATER_LEVEL, clamp, wrapAngle } from './constants.js';
import { PROP_TYPES } from './map.js';

export const PITCH_MIN = -0.2;
export const PITCH_MAX = 0.45;

function approach(v, target, step) {
  return v < target ? Math.min(v + step, target) : Math.max(v - step, target);
}

export function collisionCircles(s, spec) {
  const r = spec.w * 0.5;
  const off = spec.l * 0.5 - r;
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  return [-off, 0, off].map((d) => ({ x: s.x + fx * d, z: s.z + fz * d, r }));
}

// doirani obyektdan itarib chiqarish vektori
function pushOut(c, o) {
  if (o.shape === 'circle') {
    const dx = c.x - o.x, dz = c.z - o.z;
    const d = Math.hypot(dx, dz), min = c.r + o.r;
    if (d >= min) return null;
    if (d < 1e-4) return { x: min, z: 0 };
    return { x: (dx / d) * (min - d), z: (dz / d) * (min - d) };
  }
  const dx = c.x - o.x, dz = c.z - o.z;
  const lx = dx * o.cos - dz * o.sin, lz = dx * o.sin + dz * o.cos;
  const cx = clamp(lx, -o.hx, o.hx), cz = clamp(lz, -o.hz, o.hz);
  let ex = lx - cx, ez = lz - cz;
  const d = Math.hypot(ex, ez);
  if (d >= c.r) return null;
  if (d < 1e-4) {
    // markaz quti ichida
    const px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz);
    if (px < pz) { ex = Math.sign(lx || 1) * (px + c.r); ez = 0; }
    else { ez = Math.sign(lz || 1) * (pz + c.r); ex = 0; }
  } else {
    ex *= (c.r - d) / d;
    ez *= (c.r - d) / d;
  }
  return { x: ex * o.cos + ez * o.sin, z: -ex * o.sin + ez * o.cos };
}

/**
 * Tank holatini bir qadam oldinga suradi.
 * s: {x,z,yaw,spd,tyaw,gp,boost}  inp: {th,st,br,bo,ay,ap}
 * others: [{x,z,yaw,cls}]  onCrush(obstacle)
 */
export function stepTank(s, inp, cls, dt, world, others, onCrush) {
  const spec = CLASSES[cls];
  const boosting = !!inp.bo && s.boost > 0.02 && inp.th > 0;
  s.boost = clamp(s.boost + (boosting ? -0.34 : 0.11) * dt, 0, 1);

  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const hf = world.heightAt(s.x + fx * 2, s.z + fz * 2);
  const hb = world.heightAt(s.x - fx * 2, s.z - fz * 2);
  const slope = (hf - hb) / 4;
  const wading = world.heightAt(s.x, s.z) < WATER_LEVEL - 0.25;

  let max = inp.th >= 0 ? spec.maxSpeed : spec.reverse;
  if (boosting) max *= 1.45;
  if (wading) max *= 0.55;
  max *= clamp(1 - slope * Math.sign(inp.th) * 0.9, 0.35, 1.2);

  const target = inp.br ? 0 : inp.th * max;
  const braking = inp.br || target * s.spd < 0 || Math.abs(target) < Math.abs(s.spd);
  const rate = spec.accel * (braking ? (inp.br ? 2.6 : 1.5) : boosting ? 1.7 : 1);
  s.spd = approach(s.spd, target, rate * dt);
  s.spd -= slope * 3.2 * dt * (inp.br ? 0 : inp.th === 0 ? 0.15 : 1);

  const turnFactor = 1 - 0.28 * clamp(Math.abs(s.spd) / spec.maxSpeed, 0, 1);
  const dyaw = -inp.st * spec.turn * turnFactor * (wading ? 0.75 : 1) * dt;
  s.yaw = wrapAngle(s.yaw + dyaw);
  // minora dunyo koordinatasida: korpus burilsa u ham ergashadi
  s.tyaw = wrapAngle(s.tyaw + dyaw);
  const diff = wrapAngle(inp.ay - s.tyaw);
  s.tyaw = wrapAngle(s.tyaw + clamp(diff, -spec.turret * dt, spec.turret * dt));
  s.gp = approach(s.gp, clamp(inp.ap, PITCH_MIN, PITCH_MAX), 0.75 * dt);

  s.x += Math.sin(s.yaw) * s.spd * dt;
  s.z += Math.cos(s.yaw) * s.spd * dt;

  resolveCollisions(s, cls, world, others, onCrush);
}

export function resolveCollisions(s, cls, world, others, onCrush) {
  const spec = CLASSES[cls];
  const reach = spec.l * 0.5 + 1;
  let hitX = 0, hitZ = 0;
  const near = world.query(s.x - reach, s.z - reach, s.x + reach, s.z + reach);
  const circles = collisionCircles(s, spec);
  const move = (px, pz) => {
    s.x += px; s.z += pz; hitX += px; hitZ += pz;
    for (const c of circles) { c.x += px; c.z += pz; }
  };
  for (const o of near) {
    const type = PROP_TYPES[o.type];
    for (const c of circles) {
      const p = pushOut(c, o);
      if (!p) continue;
      if (type.crush !== undefined && Math.abs(s.spd) >= type.crush && (!type.heavyOnly || cls !== 'scout')) {
        s.spd *= type.slow;
        if (onCrush) onCrush(o);
        break;
      }
      move(p.x, p.z);
    }
  }
  if (others) {
    for (const t of others) {
      if (Math.abs(t.x - s.x) > 10 || Math.abs(t.z - s.z) > 10) continue;
      for (const oc of collisionCircles(t, CLASSES[t.cls])) {
        for (const c of circles) {
          const p = pushOut(c, { shape: 'circle', x: oc.x, z: oc.z, r: oc.r });
          if (p) move(p.x * 0.5, p.z * 0.5);
        }
      }
    }
  }
  const lim = MAP_HALF - 2;
  if (Math.abs(s.x) > lim) { hitX += Math.sign(s.x) * lim - s.x; s.x = Math.sign(s.x) * lim; }
  if (Math.abs(s.z) > lim) { hitZ += Math.sign(s.z) * lim - s.z; s.z = Math.sign(s.z) * lim; }

  const h = Math.hypot(hitX, hitZ);
  if (h > 0.005) {
    const along = (Math.sin(s.yaw) * hitX + Math.cos(s.yaw) * hitZ) / h;
    if (along * Math.sign(s.spd) < 0) s.spd *= 1 - Math.min(0.85, Math.abs(along) * 0.6);
  }
}

export function aimDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: Math.sin(yaw) * c, y: Math.sin(pitch), z: Math.cos(yaw) * c };
}

export function muzzlePoint(s, cls, world) {
  const spec = CLASSES[cls];
  const d = aimDir(s.tyaw, s.gp);
  const y = world.heightAt(s.x, s.z) + spec.turretY;
  return { x: s.x + d.x * spec.barrel, y: y + d.y * spec.barrel, z: s.z + d.z * spec.barrel, dir: d };
}

// nishonga yetish uchun stvol burchagi (past traektoriya)
export function ballisticPitch(dist, dy, speed) {
  const v2 = speed * speed;
  const disc = v2 * v2 - GRAVITY * (GRAVITY * dist * dist + 2 * dy * v2);
  if (disc < 0 || dist < 0.1) return 0.45;
  return Math.atan((v2 - Math.sqrt(disc)) / (GRAVITY * dist));
}

// kesma va yo'naltirilgan quti kesishishi
function segBox(p0, p1, cx, cz, cos, sin, hx, hz, y0, y1) {
  const ax = p0.x - cx, az = p0.z - cz, bx = p1.x - cx, bz = p1.z - cz;
  const a = [ax * cos - az * sin, p0.y, ax * sin + az * cos];
  const b = [bx * cos - bz * sin, p1.y, bx * sin + bz * cos];
  const lo = [-hx, y0, -hz], hi = [hx, y1, hz];
  let t0 = 0, t1 = 1, axis = -1, sign = 0;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) {
      if (a[i] < lo[i] || a[i] > hi[i]) return null;
      continue;
    }
    let n = (lo[i] - a[i]) / d, f = (hi[i] - a[i]) / d, s = -1;
    if (n > f) { const t = n; n = f; f = t; s = 1; }
    if (n > t0) { t0 = n; axis = i; sign = s; }
    if (f < t1) t1 = f;
    if (t0 > t1) return null;
  }
  let nx = 0, ny = 0, nz = 0;
  if (axis === 0) nx = sign; else if (axis === 1) ny = sign; else if (axis === 2) nz = sign;
  return {
    t: t0, local: { x: nx, y: ny, z: nz },
    normal: { x: nx * cos + nz * sin, y: ny, z: -nx * sin + nz * cos },
  };
}

function segCylinder(p0, p1, o) {
  const dx = p1.x - p0.x, dz = p1.z - p0.z;
  const fx = p0.x - o.x, fz = p0.z - o.z;
  // daraxt: tana va barglarning pastki qismi
  const r = o.type === 'tree' ? 0.9 : o.r;
  const a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r;
  let t = 0;
  if (c > 0) {
    const disc = b * b - 4 * a * c;
    if (disc < 0 || a < 1e-9) return null;
    t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t < 0 || t > 1) return null;
  }
  const y = p0.y + (p1.y - p0.y) * t;
  if (y > o.y + o.h || y < o.y - 1) return null;
  const nx = fx + dx * t, nz = fz + dz * t, l = Math.hypot(nx, nz) || 1;
  return { t, normal: { x: nx / l, y: 0, z: nz / l } };
}

/**
 * p0->p1 kesmasidagi eng yaqin to'siq: yer, obyekt yoki tank.
 * tanks: [{id,x,z,yaw,tyaw,cls}]
 */
export function raycast(p0, p1, world, tanks, opts = {}) {
  let best = null;
  const take = (h, kind, ref, extra) => {
    if (h && (!best || h.t < best.t)) best = { ...h, kind, ref, ...extra };
  };
  const len = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
  const steps = Math.max(1, Math.ceil(len / 1.5));
  let prev = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const y = p0.y + (p1.y - p0.y) * t;
    if (y <= world.heightAt(p0.x + (p1.x - p0.x) * t, p0.z + (p1.z - p0.z) * t)) {
      let a = prev, b = t;
      for (let k = 0; k < 6; k++) {
        const m = (a + b) / 2;
        if (p0.y + (p1.y - p0.y) * m <= world.heightAt(p0.x + (p1.x - p0.x) * m, p0.z + (p1.z - p0.z) * m)) b = m;
        else a = m;
      }
      take({ t: b, normal: { x: 0, y: 1, z: 0 } }, 'ground', null);
      break;
    }
    prev = t;
  }
  const near = world.query(
    Math.min(p0.x, p1.x) - 1, Math.min(p0.z, p1.z) - 1, Math.max(p0.x, p1.x) + 1, Math.max(p0.z, p1.z) + 1
  );
  for (const o of near) {
    if (opts.skipTrees && o.type === 'tree') continue;
    const h = o.shape === 'box'
      ? segBox(p0, p1, o.x, o.z, o.cos, o.sin, o.hx, o.hz, o.y - 1, o.y + o.h)
      : segCylinder(p0, p1, o);
    take(h, 'prop', o);
  }
  if (tanks) {
    for (const t of tanks) {
      const spec = CLASSES[t.cls];
      const gy = world.heightAt(t.x, t.z);
      const hull = segBox(p0, p1, t.x, t.z, Math.cos(t.yaw), Math.sin(t.yaw),
        spec.w / 2, spec.l / 2, gy + 0.2, gy + spec.hullTop);
      take(hull, 'tank', t, { part: 'hull' });
      const tw = spec.turretW / 2;
      const tur = segBox(p0, p1, t.x, t.z, Math.cos(t.tyaw), Math.sin(t.tyaw),
        tw, tw * 1.2, gy + spec.hullTop, gy + spec.top);
      take(tur, 'tank', t, { part: 'turret' });
    }
  }
  if (best) {
    best.point = {
      x: p0.x + (p1.x - p0.x) * best.t,
      y: p0.y + (p1.y - p0.y) * best.t,
      z: p0.z + (p1.z - p0.z) * best.t,
    };
  }
  return best;
}

export function stepShell(p, v, dt) {
  const next = { x: p.x + v.x * dt, y: p.y + v.y * dt - 0.5 * GRAVITY * dt * dt, z: p.z + v.z * dt };
  v.y -= GRAVITY * dt;
  return next;
}
