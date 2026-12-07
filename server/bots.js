// Bot "miyasi": inson o'yinchi bilan bir xil boshqaruv paketini qaytaradi
import { CLASSES, AMMO, ABILITY, CLASS_KEYS, clamp, wrapAngle } from '../shared/constants.js';
import { CAP, BASES, PROP_TYPES, heightAt, roadZ } from '../shared/map.js';
import { raycast, ballisticPitch } from '../shared/physics.js';

export function createBrain(rng) {
  return {
    target: 0, visible: false, scan: rng() * 0.3, goal: null, goalT: 0,
    stuck: 0, reverseT: 0, reverseDir: 1, errYaw: 0, errPitch: 0, errT: 0,
    reaction: 0, strafe: rng() < 0.5 ? 1 : -1, strafeT: 0, skill: 0.6 + rng() * 0.6,
    lastX: 0, lastZ: 0,
  };
}

function canSee(game, a, b) {
  const p0 = { x: a.state.x, y: heightAt(a.state.x, a.state.z) + CLASSES[a.cls].top, z: a.state.z };
  const p1 = { x: b.state.x, y: heightAt(b.state.x, b.state.z) + 1.6, z: b.state.z };
  for (const s of game.smokes) {
    const dx = p1.x - p0.x, dz = p1.z - p0.z;
    const u = clamp(((s.x - p0.x) * dx + (s.z - p0.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if (Math.hypot(p0.x + dx * u - s.x, p0.z + dz * u - s.z) < ABILITY.smoke.radius) return false;
  }
  return !raycast(p0, p1, game.world, null, { skipTrees: true });
}

function pickTarget(game, t) {
  let best = null, bestScore = Infinity;
  for (const o of game.tanks.values()) {
    if (!o.alive || o.team === t.team) continue;
    const d = Math.hypot(o.state.x - t.state.x, o.state.z - t.state.z);
    if (d > 125) continue;
    const score = d + (o.hp / CLASSES[o.cls].hp) * 30 - (o.id === t.brain.target ? 20 : 0);
    if (score < bestScore && canSee(game, t, o)) { best = o; bestScore = score; }
  }
  return best;
}

function pickGoal(game, t) {
  const rng = game.rng;
  const max = CLASSES[t.cls].hp;
  if (t.hp < max * 0.5) {
    const p = game.powerups.filter((p) => p.active && p.type === 'hp')
      .sort((a, b) => Math.hypot(a.x - t.state.x, a.z - t.state.z) - Math.hypot(b.x - t.state.x, b.z - t.state.z))[0];
    if (p) return { x: p.x, z: p.z };
    if (t.hp < max * 0.25) return { x: BASES[t.team].x, z: BASES[t.team].z };
  }
  const roll = rng();
  const jitter = (r) => (rng() - 0.5) * r;
  if (roll < (game.cap.owner === t.team ? 0.3 : 0.62)) return { x: CAP.x + jitter(26), z: CAP.z + jitter(26) };
  if (roll < 0.8) {
    const live = game.powerups.filter((p) => p.active);
    if (live.length) {
      const p = live[Math.floor(rng() * live.length)];
      return { x: p.x, z: p.z };
    }
  }
  const x = (t.team === 0 ? 1 : -1) * (20 + rng() * 80);
  return { x, z: roadZ(x) + jitter(90) };
}

// berilgan yo'nalishda o'tib bo'lmaydigan to'siqqacha masofa
function clearance(game, t, yaw, dist) {
  const spec = CLASSES[t.cls];
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const near = game.world.query(t.state.x - dist - 3, t.state.z - dist - 3, t.state.x + dist + 3, t.state.z + dist + 3);
  for (let d = spec.l / 2 + 0.5; d <= dist; d += 1.5) {
    const x = t.state.x + fx * d, z = t.state.z + fz * d;
    if (Math.abs(x) > 164 || Math.abs(z) > 164) return d;
    for (const o of near) {
      const type = PROP_TYPES[o.type];
      if (type.crush !== undefined && type.crush < 5) continue;
      if (Math.hypot(o.x - x, o.z - z) < (o.shape === 'circle' ? o.r : o.bound * 0.85) + spec.w * 0.55) return d;
    }
  }
  return dist + 1;
}

export function think(game, t, dt) {
  const b = t.brain, s = t.state, spec = CLASSES[t.cls], rng = game.rng;
  b.scan -= dt;
  if (b.scan <= 0) {
    b.scan = 0.25 + rng() * 0.15;
    const found = pickTarget(game, t);
    if (found) {
      if (found.id !== b.target) b.reaction = 0.8 / b.skill;
      b.target = found.id;
      b.visible = true;
    } else b.visible = false;
  }
  let enemy = game.tanks.get(b.target);
  if (!enemy || !enemy.alive || enemy.team === t.team) { enemy = null; b.target = 0; b.visible = false; }

  b.goalT -= dt;
  if (!b.goal || b.goalT <= 0 || Math.hypot(b.goal.x - s.x, b.goal.z - s.z) < 7) {
    b.goal = pickGoal(game, t);
    b.goalT = 12 + rng() * 14;
  }

  let moveYaw = Math.atan2(b.goal.x - s.x, b.goal.z - s.z);
  let throttle = 1;
  let ay = moveYaw, ap = 0, fire = 0;

  if (enemy) {
    const e = enemy.state;
    const dist = Math.hypot(e.x - s.x, e.z - s.z);
    const ammo = AMMO[t.ammo];
    const flight = dist / ammo.speed;
    const tx = e.x + Math.sin(e.yaw) * e.spd * flight * b.skill;
    const tz = e.z + Math.cos(e.yaw) * e.spd * flight * b.skill;
    b.errT -= dt;
    if (b.errT <= 0) {
      b.errT = 0.7 + rng() * 0.9;
      b.errYaw = (rng() - 0.5) * 0.075 / b.skill;
      b.errPitch = (rng() - 0.5) * 0.028 / b.skill;
    }
    const dy = heightAt(tx, tz) + 1.5 - (heightAt(s.x, s.z) + spec.turretY);
    ay = Math.atan2(tx - s.x, tz - s.z) + b.errYaw;
    ap = ballisticPitch(Math.max(1, dist - spec.barrel), dy, ammo.speed) + b.errPitch;
    if (b.visible) {
      b.reaction -= dt;
      if (b.reaction <= 0 && Math.abs(wrapAngle(ay - s.tyaw)) < 0.045 && Math.abs(ap - s.gp) < 0.035) fire = 1;
      // jang masofasida manyovr
      if (dist < 75) {
        b.strafeT -= dt;
        if (b.strafeT <= 0) { b.strafeT = 2 + rng() * 3; b.strafe = rng() < 0.5 ? 1 : -1; }
        const toEnemy = Math.atan2(e.x - s.x, e.z - s.z);
        moveYaw = toEnemy + b.strafe * (dist < 35 ? 1.25 : 0.7);
        throttle = dist < 16 ? -1 : 1;
        if (throttle < 0) moveYaw = toEnemy;
      }
    }
    if (t.charge >= 100 && dist > 25 && dist < 150 && rng() < dt * 0.4) game.ability(t.id, 'airstrike', e.x, e.z);
  }

  if (t.hp < spec.hp * 0.55 && rng() < dt * 0.5) game.ability(t.id, 'repair');
  if (t.hp < spec.hp * 0.35 && enemy && b.visible && rng() < dt) game.ability(t.id, 'smoke');
  if (rng() < dt * 0.002) t.nextCls = CLASS_KEYS[Math.floor(rng() * CLASS_KEYS.length)];

  // to'siqlardan aylanib o'tish
  if (throttle > 0) {
    const look = 9 + Math.abs(s.spd) * 0.5;
    if (clearance(game, t, moveYaw, look) <= look) {
      let best = moveYaw, bestScore = -1;
      for (const off of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3]) {
        const c = clearance(game, t, moveYaw + off * b.strafe, look);
        const score = Math.min(c, look + 1) - Math.abs(off) * 1.2;
        if (score > bestScore) { bestScore = score; best = moveYaw + off * b.strafe; }
      }
      moveYaw = best;
    }
  }

  let diff = wrapAngle(moveYaw - s.yaw);
  if (throttle < 0) diff = wrapAngle(moveYaw - s.yaw);
  let steer = Math.abs(diff) > 0.07 ? -Math.sign(diff) : 0;
  if (throttle > 0 && Math.abs(diff) > 1.7) throttle = 0;

  // tiqilib qolishni aniqlash
  b.stuck += dt;
  if (b.stuck > 1.5) {
    if (Math.hypot(s.x - b.lastX, s.z - b.lastZ) < 1.2 && b.reverseT <= 0) {
      b.reverseT = 1.4;
      b.reverseDir = rng() < 0.5 ? 1 : -1;
      b.goalT = Math.min(b.goalT, 3);
    }
    b.stuck = 0;
    b.lastX = s.x;
    b.lastZ = s.z;
  }
  if (b.reverseT > 0) {
    b.reverseT -= dt;
    throttle = -1;
    steer = b.reverseDir;
  }

  return {
    th: throttle, st: steer, br: 0,
    bo: !enemy && s.boost > 0.5 && Math.abs(diff) < 0.2 ? 1 : 0,
    fi: fire, ay: wrapAngle(ay), ap,
  };
}
