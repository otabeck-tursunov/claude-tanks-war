// Server — yagona haqiqat manbai: butun o'yin shu yerda simulyatsiya qilinadi
import {
  CLASSES, CLASS_KEYS, AMMO, SPREAD, ABILITY, POWERUPS, TICK, TEAM_SIZE, SCORE_LIMIT, MATCH_TIME,
  RESPAWN_TIME, KILL_SCORE, CAP_SCORE_PER_SEC, CHARGE_DAMAGE, clamp, wrapAngle,
} from '../shared/constants.js';
import { createWorld, useMap, BASES, CAP, POWER_SPOTS, PROP_TYPES, heightAt } from '../shared/map.js';
import { stepTank, muzzlePoint, raycast, stepShell } from '../shared/physics.js';
import { createBrain, think } from './bots.js';

const BOT_NAMES = ['Botir', 'Shiddat', 'Temur', 'Bo‘ron', 'Qalqon', 'Sherzod', 'Chaqmoq', 'Lochin-7',
  'Jasur', 'Dovul', 'Polvon', 'Yashin', 'Burgut', 'Qoya', 'Sardor', 'Alanga'];
const IDLE_INPUT = { th: 0, st: 0, br: 0, bo: 0, fi: 0 };
const POWER_KEYS = Object.keys(POWERUPS);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

export class Game {
  constructor({ bots = true, rng = Math.random, map = "valley" } = {}) {
    this.rng = rng;
    this.useBots = bots;
    this.world = createWorld(map);
    this.mapId = this.world.mapId;
    this.tanks = new Map();
    this.events = [];
    this.nextId = 1;
    this.time = 0;
    this.resetMatch();
  }

  resetMatch() {
    this.world.destroyed.clear();
    this.propHp = new Map();
    this.shells = [];
    this.strikes = [];
    this.smokes = [];
    this.score = [0, 0];
    this.cap = { v: 0, owner: -1, contested: false };
    this.timeLeft = MATCH_TIME;
    this.state = 'play';
    this.endTimer = 0;
    this.winner = -1;
    this.powerups = POWER_SPOTS.map(([x, z], id) => ({
      id, x, z, type: POWER_KEYS[id % POWER_KEYS.length], active: true, timer: 0,
    }));
    for (const t of this.tanks.values()) {
      t.kills = t.deaths = t.damage = t.streak = t.charge = 0;
      this.spawn(t);
    }
    this.emit({ e: 'reset' });
  }

  emit(ev, to) {
    if (to !== undefined) ev.to = to;
    this.events.push(ev);
  }

  teamCount(team, humansOnly = false) {
    let n = 0;
    for (const t of this.tanks.values()) if (t.team === team && (!humansOnly || !t.bot)) n++;
    return n;
  }

  addPlayer(name, cls, bot = false, pref = null) {
    useMap(this.mapId);
    if (!bot && this.teamCount(0, true) + this.teamCount(1, true) === 0) this.resetMatch();
    const h0 = this.teamCount(0, true), h1 = this.teamCount(1, true);
    let team;
    if (bot) team = this.teamCount(0) <= this.teamCount(1) ? 0 : 1;
    else if ((pref === 0 || pref === 1) && (pref === 0 ? h0 <= h1 : h1 <= h0)) team = pref;
    else team = h0 < h1 ? 0 : h1 < h0 ? 1 : this.rng() < 0.5 ? 0 : 1;
    const t = {
      id: this.nextId++, name, team, bot,
      cls: CLASS_KEYS.includes(cls) ? cls : 'warrior',
      state: { x: 0, z: 0, yaw: 0, spd: 0, tyaw: 0, gp: 0, boost: 1 },
      spread: SPREAD.base * 2,
      kills: 0, deaths: 0, damage: 0, streak: 0, charge: 0,
      queue: [], budget: 0, seq: 0, idle: 0, ammo: 'ap',
      brain: bot ? createBrain(this.rng) : null,
    };
    t.nextCls = t.cls;
    this.tanks.set(t.id, t);
    this.spawn(t);
    this.emit({ e: 'join', name: t.name, team });
    this.rosterDirty = true;
    return t;
  }

  removePlayer(id) {
    const t = this.tanks.get(id);
    if (!t) return;
    this.tanks.delete(id);
    if (!t.bot) this.emit({ e: 'leave', name: t.name, team: t.team });
    this.rosterDirty = true;
  }

  balanceBots() {
    useMap(this.mapId);
    const humans = this.teamCount(0, true) + this.teamCount(1, true);
    for (const team of [0, 1]) {
      const want = this.useBots && humans > 0 ? TEAM_SIZE : 0;
      if (this.teamCount(team) > want) {
        const b = [...this.tanks.values()].find((t) => t.bot && t.team === team);
        if (b) this.removePlayer(b.id);
      }
    }
    if (!this.useBots || humans === 0) return;
    while (this.teamCount(0) < TEAM_SIZE || this.teamCount(1) < TEAM_SIZE) {
      const team = this.teamCount(0) < TEAM_SIZE ? 0 : 1;
      const used = new Set([...this.tanks.values()].map((t) => t.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) || `Bot-${this.nextId}`;
      const t = this.addPlayer(name, CLASS_KEYS[Math.floor(this.rng() * CLASS_KEYS.length)], true);
      if (t.team !== team) { t.team = team; this.spawn(t); }
    }
  }

  spawn(t) {
    const base = BASES[t.team];
    let x = base.x, z = base.z;
    for (let i = 0; i < 30; i++) {
      x = base.x + (this.rng() - 0.5) * 22;
      z = base.z + (this.rng() - 0.5) * 44;
      if ([...this.tanks.values()].every((o) => o === t || !o.alive || Math.hypot(o.state.x - x, o.state.z - z) > 9)) break;
    }
    const yaw = t.team === 0 ? Math.PI / 2 : -Math.PI / 2;
    t.cls = t.nextCls;
    Object.assign(t.state, { x, z, yaw, tyaw: yaw, gp: 0, spd: 0, boost: 1 });
    t.hp = CLASSES[t.cls].hp;
    t.alive = true;
    t.respawn = 0;
    t.reload = 0;
    t.cds = { smoke: 0, repair: 0 };
    t.repairT = 0;
    t.buffs = { rapid: 0, shield: 0 };
    t.protect = 3.5;
    t.queue.length = 0;
    t.aim = { ay: yaw, ap: 0 };
    t.hitBy = new Map();
    this.rosterDirty = true;
    this.emit({ e: 'spawn', id: t.id });
  }

  // klientdan kelgan boshqaruv paketi
  pushInput(id, m) {
    const t = this.tanks.get(id);
    if (!t) return;
    const num = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : 0);
    if (!Number.isSafeInteger(m.seq)) return;
    t.queue.push({
      seq: m.seq,
      th: Math.sign(num(m.th, -1, 1)),
      st: Math.sign(num(m.st, -1, 1)),
      br: m.br ? 1 : 0,
      bo: m.bo ? 1 : 0,
      fi: m.fi ? 1 : 0,
      ay: Number.isFinite(m.ay) ? wrapAngle(m.ay) : 0,
      ap: num(m.ap, -1, 1),
    });
    if (t.queue.length > 20) t.queue.splice(0, t.queue.length - 20);
  }

  setAmmo(id, a) {
    const t = this.tanks.get(id);
    if (!t || typeof a !== "string" || !Object.hasOwn(AMMO, a) || t.ammo === a) return;
    t.ammo = a;
    t.reload = Math.max(t.reload, this.reloadTime(t) * 0.7);
  }

  setClass(id, cls) {
    const t = this.tanks.get(id);
    if (t && CLASS_KEYS.includes(cls)) t.nextCls = cls;
  }

  reloadTime(t) {
    return CLASSES[t.cls].reload * (t.buffs.rapid > 0 ? 0.55 : 1);
  }

  ability(id, k, x, z) {
    useMap(this.mapId);
    const t = this.tanks.get(id);
    if (!t || !t.alive || this.state !== 'play') return false;
    if (k === 'smoke' && t.cds.smoke <= 0) {
      t.cds.smoke = ABILITY.smoke.cooldown;
      const s = { x: t.state.x, z: t.state.z, t: ABILITY.smoke.duration };
      this.smokes.push(s);
      this.emit({ e: 'smoke', x: r2(s.x), z: r2(s.z), dur: s.t });
      return true;
    }
    if (k === 'repair' && t.cds.repair <= 0 && t.hp < CLASSES[t.cls].hp) {
      t.cds.repair = ABILITY.repair.cooldown;
      t.repairT = ABILITY.repair.duration;
      this.emit({ e: 'repair', id: t.id });
      return true;
    }
    if (k === 'airstrike' && t.charge >= 100 && Number.isFinite(x) && Number.isFinite(z)) {
      if (Math.hypot(x - t.state.x, z - t.state.z) > ABILITY.airstrike.range) return false;
      // dushman bazasini bombalab bo'lmaydi
      const enemyBase = BASES[1 - t.team];
      if (Math.hypot(x - enemyBase.x, z - enemyBase.z) < ABILITY.airstrike.baseGuard) return false;
      t.charge = 0;
      this.strikes.push({ owner: t.id, team: t.team, x, z, wait: ABILITY.airstrike.delay, left: ABILITY.airstrike.bombs });
      this.emit({ e: 'strike', x: r2(x), z: r2(z), team: t.team, delay: ABILITY.airstrike.delay });
      return true;
    }
    return false;
  }

  fire(t) {
    if (!t.alive || t.reload > 0 || this.state !== 'play') return;
    const ammo = AMMO[t.ammo];
    const m = muzzlePoint(t.state, t.cls, this.world);
    // normal taqsimot: ko'p o'q markazga yaqin tushadi, kamdan-kam chetga chiqadi
    const gauss = () => Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(this.rng() || 1e-9)) * Math.cos(Math.PI * 2 * this.rng())));
    const jitter = () => gauss() * (t.spread / 2);
    const v = {
      x: (m.dir.x + jitter()) * ammo.speed,
      y: (m.dir.y + jitter()) * ammo.speed,
      z: (m.dir.z + jitter()) * ammo.speed,
    };
    const spec = CLASSES[t.cls];
    // stvol devor ichida bo'lsa ham o'q minoradan boshlab tekshiriladi
    const pivot = { x: t.state.x, y: heightAt(t.state.x, t.state.z) + spec.turretY, z: t.state.z };
    const shell = { id: this.nextId++, owner: t.id, team: t.team, cls: t.cls, ammo: t.ammo, p: pivot, first: m, v, life: 6, bounced: false };
    this.shells.push(shell);
    t.reload = this.reloadTime(t);
    t.protect = 0;
    this.emit({ e: 'shot', id: shell.id, by: t.id, a: t.ammo, p: [r2(m.x), r2(m.y), r2(m.z)], v: [r2(v.x), r2(v.y), r2(v.z)] });
  }

  enemyHitboxes(team) {
    const out = [];
    for (const t of this.tanks.values()) {
      if (t.alive && t.team !== team) out.push({ id: t.id, cls: t.cls, ...t.state, tank: t });
    }
    return out;
  }

  updateShells(dt) {
    const keep = [];
    for (const s of this.shells) {
      s.life -= dt;
      let done = s.life <= 0;
      const SUB = 2;
      for (let i = 0; i < SUB && !done; i++) {
        let next;
        if (s.first) {
          next = s.first;
          s.first = null;
          i--;
        } else next = stepShell(s.p, s.v, dt / SUB);
        const hit = raycast(s.p, next, this.world, this.enemyHitboxes(s.team));
        if (hit) done = this.shellHit(s, hit);
        else s.p = { x: next.x, y: next.y, z: next.z };
      }
      if (!done) keep.push(s);
    }
    this.shells = keep;
  }

  // true qaytarsa o'q yo'q bo'ladi
  shellHit(s, hit) {
    const ammo = AMMO[s.ammo];
    const spec = CLASSES[s.cls];
    const p = hit.point;
    const owner = this.tanks.get(s.owner);
    const speed = Math.hypot(s.v.x, s.v.y, s.v.z) || 1;
    const dir = { x: s.v.x / speed, y: s.v.y / speed, z: s.v.z / speed };
    let direct = null;

    if (hit.kind === 'tank') {
      const victim = hit.ref.tank;
      direct = victim.id;
      const cos = -(dir.x * hit.normal.x + dir.y * hit.normal.y + dir.z * hit.normal.z);
      if (ammo.ricochet && !s.bounced && cos < 0.34) {
        const dot = dir.x * hit.normal.x + dir.y * hit.normal.y + dir.z * hit.normal.z;
        s.v = {
          x: (dir.x - 2 * dot * hit.normal.x) * speed * 0.55,
          y: (dir.y - 2 * dot * hit.normal.y) * speed * 0.55 + 4,
          z: (dir.z - 2 * dot * hit.normal.z) * speed * 0.55,
        };
        s.p = { x: p.x + hit.normal.x * 0.15, y: p.y + hit.normal.y * 0.15, z: p.z + hit.normal.z * 0.15 };
        s.bounced = true;
        s.life = Math.min(s.life, 1.2);
        this.emit({ e: 'ricochet', id: s.id, p: [r2(p.x), r2(p.y), r2(p.z)], v: [r2(s.v.x), r2(s.v.y), r2(s.v.z)] });
        if (owner) this.emit({ e: 'dmg', amount: 0, part: 'ricochet', p: [r2(p.x), r2(p.y), r2(p.z)] }, owner.id);
        return false;
      }
      const side = hit.local.z > 0 ? 'front' : hit.local.z < 0 ? 'rear' : 'side';
      const armor = CLASSES[victim.cls].armor[side];
      const mul = s.ammo === 'he' ? Math.sqrt(armor) : armor;
      const amount = spec.damage * ammo.dmg * mul * (0.9 + this.rng() * 0.2) * (s.bounced ? 0.5 : 1);
      this.damageTank(victim, amount, owner, s.ammo === 'he' ? 'Fugas' : 'Zirhteshar', side, p, s.p);
    } else if (hit.kind === 'prop') {
      this.damageProp(hit.ref, spec.damage * (s.ammo === 'he' ? 1.4 : 1), owner, dir);
    }

    if (ammo.splash > 0) {
      this.splash(p, ammo.splash, spec.damage * ammo.splashDmg, owner, s.team, 'Fugas', direct);
    }
    this.emit({
      e: 'impact', id: s.id, a: s.ammo, k: hit.kind, p: [r2(p.x), r2(p.y), r2(p.z)],
      n: [r2(hit.normal.x), r2(hit.normal.y), r2(hit.normal.z)],
    });
    return true;
  }

  splash(p, radius, damage, owner, team, weapon, exclude) {
    for (const t of this.tanks.values()) {
      if (!t.alive || t.id === exclude) continue;
      if (t.team === team && t !== owner) continue;
      const y = heightAt(t.state.x, t.state.z) + 1.2;
      const d = Math.max(0, Math.hypot(t.state.x - p.x, y - p.y, t.state.z - p.z) - CLASSES[t.cls].w / 2);
      if (d < radius) {
        const amount = damage * (1 - (d / radius) * 0.75) * (t === owner ? 0.5 : 1);
        this.damageTank(t, amount, owner, weapon, 'splash', { x: t.state.x, y, z: t.state.z }, p);
      }
    }
    for (const o of this.world.query(p.x - radius, p.z - radius, p.x + radius, p.z + radius)) {
      const d = Math.max(0, Math.hypot(o.x - p.x, o.z - p.z) - o.bound * 0.6);
      if (d < radius) this.damageProp(o, damage * 1.2 * (1 - d / radius), owner, { x: o.x - p.x, y: 0, z: o.z - p.z });
    }
  }

  damageProp(o, amount, owner, dir) {
    if (!PROP_TYPES[o.type].destructible || this.world.destroyed.has(o.id)) return;
    const hp = (this.propHp.get(o.id) ?? o.hp) - amount;
    if (hp > 0) this.propHp.set(o.id, hp);
    else this.destroyProp(o, owner, dir);
  }

  destroyProp(o, owner, dir = { x: 0, z: 1 }) {
    if (this.world.destroyed.has(o.id)) return;
    this.world.destroyed.add(o.id);
    const l = Math.hypot(dir.x, dir.z) || 1;
    this.emit({ e: 'destroy', id: o.id, dx: r2(dir.x / l), dz: r2(dir.z / l) });
    if (PROP_TYPES[o.type].explodes) {
      const p = { x: o.x, y: o.y + 1, z: o.z };
      this.emit({ e: 'boom', p: [r2(p.x), r2(p.y), r2(p.z)], size: 1.6 });
      this.splash(p, 8, 280, owner, owner ? owner.team : -1, 'Bochka portlashi');
    }
  }

  damageTank(t, amount, owner, weapon, side, point, from) {
    if (!t.alive || t.protect > 0 || this.state !== 'play') return;
    if (t.buffs.shield > 0) amount *= 0.5;
    amount = Math.round(Math.min(amount, t.hp));
    if (amount <= 0) return;
    t.hp -= amount;
    if (owner && owner !== t) {
      owner.damage += amount;
      owner.charge = Math.min(100, owner.charge + (amount / CHARGE_DAMAGE) * 100);
      t.hitBy.set(owner.id, this.time);
      this.emit({ e: 'dmg', amount, part: side, p: [r2(point.x), r2(point.y), r2(point.z)] }, owner.id);
    }
    this.emit({ e: 'hurt', amount, from: [r2(from.x), r2(from.z)] }, t.id);
    if (t.hp <= 0) this.kill(t, owner, weapon);
  }

  kill(t, owner, weapon) {
    t.alive = false;
    t.hp = 0;
    t.deaths++;
    t.streak = 0;
    t.respawn = RESPAWN_TIME;
    t.state.spd = 0;
    let streak = 0;
    if (owner && owner.team !== t.team) {
      owner.kills++;
      streak = ++owner.streak;
      owner.charge = Math.min(100, owner.charge + 10);
      this.score[owner.team] += KILL_SCORE;
    }
    for (const [id, when] of t.hitBy) {
      const a = this.tanks.get(id);
      if (a && a !== owner && this.time - when < 12) {
        a.charge = Math.min(100, a.charge + 10);
        this.emit({ e: 'assist', name: t.name }, a.id);
      }
    }
    this.emit({
      e: 'kill', victim: t.id, vname: t.name, vteam: t.team,
      killer: owner ? owner.id : 0, kname: owner ? owner.name : '', kteam: owner ? owner.team : -1,
      weapon, streak, p: [r2(t.state.x), r2(heightAt(t.state.x, t.state.z) + 1.2), r2(t.state.z)],
    });
    this.rosterDirty = true;
  }

  moveTank(t, inp, dt) {
    const pt = t.state.tyaw, py = t.state.yaw;
    const others = [];
    for (const o of this.tanks.values()) {
      if (o !== t && o.alive) others.push({ x: o.state.x, z: o.state.z, yaw: o.state.yaw, cls: o.cls });
    }
    stepTank(t.state, inp, t.cls, dt, this.world, others, (o) => this.destroyProp(o, t, {
      x: Math.sin(t.state.yaw) * Math.sign(t.state.spd || 1),
      z: Math.cos(t.state.yaw) * Math.sign(t.state.spd || 1),
    }));
    t.aim.ay = inp.ay;
    t.aim.ap = inp.ap;
    // sochilish: harakat va minora aylanishi aniqlikni buzadi, to'xtagach asta-sekin tiklanadi
    const rate = Math.abs(wrapAngle(t.state.tyaw - pt)) / dt, hull = Math.abs(wrapAngle(t.state.yaw - py)) / dt;
    const target = SPREAD.base + Math.abs(t.state.spd) * SPREAD.move + rate * SPREAD.turret + hull * SPREAD.hull;
    t.spread += (target - t.spread) * Math.min(1, dt * (target > t.spread ? SPREAD.grow : SPREAD.settle));
  }

  updateTank(t, dt) {
    if (!t.alive) {
      t.queue.length = 0;
      t.respawn -= dt;
      if (t.respawn <= 0 && this.state === 'play') this.spawn(t);
      return;
    }
    t.reload = Math.max(0, t.reload - dt);
    t.protect = Math.max(0, t.protect - dt);
    t.cds.smoke = Math.max(0, t.cds.smoke - dt);
    t.cds.repair = Math.max(0, t.cds.repair - dt);
    t.buffs.rapid = Math.max(0, t.buffs.rapid - dt);
    t.buffs.shield = Math.max(0, t.buffs.shield - dt);
    if (t.repairT > 0) {
      t.repairT -= dt;
      const max = CLASSES[t.cls].hp;
      t.hp = Math.min(max, t.hp + (max * ABILITY.repair.amount * dt) / ABILITY.repair.duration);
    }
    // o'z bazasida sekin ta'mirlanish
    const b = BASES[t.team];
    if (Math.hypot(t.state.x - b.x, t.state.z - b.z) < 28) {
      t.hp = Math.min(CLASSES[t.cls].hp, t.hp + CLASSES[t.cls].hp * 0.06 * dt);
    }

    if (t.bot) {
      const inp = think(this, t, dt);
      this.moveTank(t, inp, dt);
      if (inp.fi) this.fire(t);
      return;
    }
    // inson o'yinchi: tezlik budjeti paketlarni to'plab yuborishdan himoya qiladi
    t.budget = Math.min(8, t.budget + dt / TICK);
    let used = false;
    while (t.queue.length && t.budget >= 1) {
      const inp = t.queue.shift();
      t.budget -= 1;
      t.seq = inp.seq;
      this.moveTank(t, inp, TICK);
      if (inp.fi) this.fire(t);
      used = true;
    }
    t.idle = used ? 0 : t.idle + dt;
    if (t.idle > 0.3) this.moveTank(t, { ...IDLE_INPUT, ...t.aim }, dt);
  }

  updateStrikes(dt) {
    const A = ABILITY.airstrike;
    for (const s of this.strikes) {
      s.wait -= dt;
      while (s.wait <= 0 && s.left > 0) {
        s.left--;
        s.wait += 0.17;
        const a = this.rng() * Math.PI * 2, r = Math.sqrt(this.rng()) * A.spread;
        const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
        const p = { x, y: heightAt(x, z) + 0.5, z };
        this.emit({ e: 'boom', p: [r2(p.x), r2(p.y), r2(p.z)], size: 2, bomb: 1 });
        const owner = this.tanks.get(s.owner);
        this.splash(p, A.radius, A.damage, owner, s.team, 'Aviazarba');
      }
    }
    this.strikes = this.strikes.filter((s) => s.left > 0);
    for (const s of this.smokes) s.t -= dt;
    this.smokes = this.smokes.filter((s) => s.t > 0);
  }

  updatePowerups(dt) {
    for (const p of this.powerups) {
      if (!p.active) {
        p.timer -= dt;
        if (p.timer <= 0) {
          p.active = true;
          p.type = POWER_KEYS[Math.floor(this.rng() * POWER_KEYS.length)];
        }
        continue;
      }
      for (const t of this.tanks.values()) {
        if (!t.alive || Math.hypot(t.state.x - p.x, t.state.z - p.z) > 4) continue;
        const max = CLASSES[t.cls].hp;
        if (p.type === 'hp') {
          if (t.hp >= max) continue;
          t.hp = Math.min(max, t.hp + max * 0.45);
        } else if (p.type === 'rapid') t.buffs.rapid = 14;
        else if (p.type === 'shield') t.buffs.shield = 14;
        else t.charge = Math.min(100, t.charge + 40);
        p.active = false;
        p.timer = 25;
        this.emit({ e: 'pickup', id: t.id, type: p.type, p: [p.x, p.z] });
        break;
      }
    }
  }

  updateCapture(dt) {
    const n = [0, 0];
    for (const t of this.tanks.values()) {
      if (t.alive && Math.hypot(t.state.x - CAP.x, t.state.z - CAP.z) < CAP.r) n[t.team]++;
    }
    const c = this.cap;
    c.contested = n[0] > 0 && n[1] > 0;
    if (!c.contested && n[0] + n[1] > 0) {
      const team = n[0] ? 0 : 1;
      const prevOwner = c.owner;
      c.v = clamp(c.v + (team === 0 ? -1 : 1) * 11 * Math.min(3, n[team]) * dt, -100, 100);
      if (c.v <= -100) c.owner = 0;
      else if (c.v >= 100) c.owner = 1;
      else if ((c.owner === 0 && c.v >= 0) || (c.owner === 1 && c.v <= 0)) c.owner = -1;
      if (c.owner !== prevOwner) this.emit({ e: 'cap', owner: c.owner });
    }
    if (c.owner >= 0) this.score[c.owner] += CAP_SCORE_PER_SEC * dt;
  }

  tick(dt = TICK) {
    useMap(this.mapId);
    this.time += dt;
    this.balanceBots();
    if (this.state === 'end') {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.resetMatch();
      return;
    }
    for (const t of this.tanks.values()) this.updateTank(t, dt);
    this.updateShells(dt);
    this.updateStrikes(dt);
    this.updatePowerups(dt);
    this.updateCapture(dt);
    this.timeLeft -= dt;
    if (this.score[0] >= SCORE_LIMIT || this.score[1] >= SCORE_LIMIT || this.timeLeft <= 0) {
      this.state = 'end';
      this.endTimer = 12;
      const [a, b] = this.score.map(Math.floor);
      this.winner = a > b ? 0 : b > a ? 1 : -1;
      this.shells = [];
      this.emit({ e: 'end', winner: this.winner, roster: this.roster() });
    }
  }

  roster() {
    return [...this.tanks.values()].map((t) => ({
      id: t.id, name: t.name, team: t.team, cls: t.cls, bot: t.bot ? 1 : 0,
      k: t.kills, d: t.deaths, dmg: t.damage,
    }));
  }

  snapshot() {
    const tanks = [];
    for (const t of this.tanks.values()) {
      const s = t.state;
      const flags = (t.alive ? 1 : 0) | (s.boost < 0.98 && Math.abs(s.spd) > CLASSES[t.cls].maxSpeed * 1.05 ? 2 : 0) |
        (t.buffs.shield > 0 ? 4 : 0) | (t.buffs.rapid > 0 ? 8 : 0) | (t.repairT > 0 ? 16 : 0) | (t.protect > 0 ? 32 : 0);
      tanks.push([t.id, r2(s.x), r2(s.z), r3(s.yaw), r2(s.spd), r3(s.tyaw), r3(s.gp), Math.ceil(t.hp), flags]);
    }
    return {
      t: 'snap', time: r3(this.time), tanks,
      score: this.score.map(Math.floor), left: Math.ceil(this.timeLeft), state: this.state,
      endIn: Math.ceil(this.endTimer),
      cap: [Math.round(this.cap.v), this.cap.owner, this.cap.contested ? 1 : 0],
      pw: this.powerups.map((p) => (p.active ? p.type : 0)),
    };
  }

  privateState(id) {
    const t = this.tanks.get(id);
    if (!t) return null;
    const s = t.state;
    return {
      seq: t.seq, s: [s.x, s.z, s.yaw, s.spd, s.tyaw, s.gp, s.boost], cls: t.cls, next: t.nextCls,
      hp: Math.ceil(t.hp), alive: t.alive, reload: r2(t.reload), reloadMax: r2(this.reloadTime(t)),
      ammo: t.ammo, smoke: r2(t.cds.smoke), repair: r2(t.cds.repair), charge: Math.floor(t.charge),
      sp: Math.round(t.spread * 1e5) / 1e5, respawn: r2(t.respawn), rapid: r2(t.buffs.rapid), shield: r2(t.buffs.shield), protect: r2(t.protect),
    };
  }

  powerSpots() {
    return POWER_SPOTS;
  }
}
