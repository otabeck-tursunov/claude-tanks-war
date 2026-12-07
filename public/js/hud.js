// Ekran interfeysi: hisob, holat, xarita, yorliqlar, xabarlar
import * as THREE from 'three';
import { heightAt, BASES, CAP, GRID_HALF } from '/shared/map.js';
import { CLASSES, TEAMS, POWERUPS, ABILITY, SCORE_LIMIT, MAP_HALF, WATER_LEVEL } from '/shared/constants.js';
import { splatAt } from './environment.js';
import { desertSplat } from './desertEnv.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class Hud {
  constructor() {
    this.world = null;
    this.maps = new Map();
    this.labels = new Map();
    this.floats = [];
    this.dirs = [];
    this.hurtT = 0;
    this.hitT = 0;
    this.annT = 0;
    this.v = new THREE.Vector3();
    this.mapBase = null;
    this.mapCtx = $('minimap').getContext('2d');
  }

  show() { $('hud').classList.remove('hidden'); }

  // xarita almashganda: dunyo va tayyor (keshlangan) kichik xarita rasmi
  setMap(world, id) {
    this.world = world;
    if (!this.maps.has(id)) this.maps.set(id, this.renderMap(id));
    this.mapBase = this.maps.get(id);
  }

  renderMap(id) {
    const desert = id === 'desert';
    const S = 240, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(S, S);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const x = (i / S) * MAP_HALF * 2 - MAP_HALF, z = (j / S) * MAP_HALF * 2 - MAP_HALF;
        const h = heightAt(x, z), slope = heightAt(x - 2, z - 2) - heightAt(x + 2, z + 2);
        let col, water;
        if (desert) {
          const [clay, rock, flag] = desertSplat(x, z, Math.min(1, Math.abs(slope) * 0.25));
          col = [214, 178, 116];
          if (clay > 0.45) col = [180, 144, 98];
          if (flag > 0.5) col = [165, 140, 104];
          if (rock > 0.5) col = [150, 108, 74];
          water = [56, 134, 128];
        } else {
          const [dirt, rock, cobble] = splatAt(x, z, 0);
          col = [76, 98, 46];
          if (dirt > 0.4) col = [133, 111, 76];
          if (cobble > 0.5 || rock > 0.5) col = [118, 112, 100];
          water = [48, 90, 112];
        }
        if (h < WATER_LEVEL) col = water;
        const k = 1 + Math.max(-0.3, Math.min(0.3, slope * 0.13));
        img.data.set([col[0] * k, col[1] * k, col[2] * k, 255], (j * S + i) * 4);
      }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // xarita o'yinchi jamoasiga qarab aylanadi: o'z bazasi doim pastda
  drawMap(me, tanks, powerups, cap, strikes) {
    const ctx = this.mapCtx, S = 240, k = S / (MAP_HALF * 2);
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(me && me.team === 1 ? Math.PI / 2 : -Math.PI / 2);
    ctx.drawImage(this.mapBase, -S / 2, -S / 2);
    for (const o of this.world.obstacles) {
      if (o.type !== 'house' && o.type !== 'rock' && o.type !== 'tree' && o.type !== 'wall') continue;
      const gone = this.world.destroyed.has(o.id);
      if (gone && o.type !== 'house') continue;
      ctx.fillStyle = o.type === 'tree' ? '#2c4a22' : o.type === 'rock' ? '#8b867c' : gone ? '#5b4d41' : '#d0b79a';
      if (o.shape === 'box') {
        ctx.save();
        ctx.translate(o.x * k, o.z * k);
        ctx.rotate(-o.rot);
        ctx.fillRect(-o.hx * k, -o.hz * k - 0.3, o.hx * 2 * k, o.hz * 2 * k + 0.6);
        ctx.restore();
      } else ctx.fillRect(o.x * k - 1.2, o.z * k - 1.2, o.type === 'tree' ? 2 : o.r * 2 * k, o.type === 'tree' ? 2 : o.r * 2 * k);
    }
    BASES.forEach((b, i) => {
      ctx.strokeStyle = TEAMS[i].color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x * k, b.z * k, 26 * k, 0, 7); ctx.stroke();
    });
    ctx.strokeStyle = cap >= 0 ? TEAMS[cap].color : '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(CAP.x * k, CAP.z * k, CAP.r * k, 0, 7); ctx.stroke();
    for (const p of powerups) if (p.type) { ctx.fillStyle = POWERUPS[p.type].color; ctx.fillRect(p.x * k - 2.5, p.z * k - 2.5, 5, 5); }
    for (const s of strikes) { ctx.strokeStyle = '#ff9d00'; ctx.beginPath(); ctx.arc(s.x * k, s.z * k, ABILITY.airstrike.spread * k, 0, 7); ctx.stroke(); }
    for (const t of tanks) {
      if (!t.alive || (me && t.team !== me.team && !t.spotted)) continue;
      ctx.save();
      ctx.translate(t.x * k, t.z * k);
      ctx.rotate(-t.yaw);
      ctx.fillStyle = t.isMe ? '#ffe36b' : TEAMS[t.team].color;
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(4.5, -4.5); ctx.lineTo(-4.5, -4.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (t.isMe) {
        ctx.rotate(-(t.camYaw - t.yaw));
        ctx.strokeStyle = 'rgba(255,230,110,.7)';
        ctx.beginPath(); ctx.moveTo(-13, 30); ctx.lineTo(0, 0); ctx.lineTo(13, 30); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  project(p, camera) {
    this.v.set(p.x, p.y, p.z).project(camera);
    if (this.v.z > 1 || Math.abs(this.v.x) > 1.2 || Math.abs(this.v.y) > 1.2) return null;
    return { x: (this.v.x + 1) * 0.5 * innerWidth, y: (1 - this.v.y) * 0.5 * innerHeight };
  }

  updateLabels(tanks, me, camera) {
    const seen = new Set();
    for (const t of tanks) {
      if (t.isMe || !t.alive || !me) continue;
      const ally = t.team === me.team;
      if (!ally && !t.spotted) continue;
      const y = heightAt(t.x, t.z) + CLASSES[t.cls].top + 1.5;
      const s = this.project({ x: t.x, y, z: t.z }, camera);
      if (!s) continue;
      seen.add(t.id);
      let l = this.labels.get(t.id);
      if (!l) {
        l = el('div', 'label');
        l.name = el('span');
        const bar = el('i');
        l.fill = el('u');
        bar.append(l.fill);
        l.append(l.name, bar);
        $('labels').append(l);
        this.labels.set(t.id, l);
      }
      l.className = `label t${t.team}`;
      l.name.textContent = t.name;
      l.fill.style.width = `${(100 * t.hp) / CLASSES[t.cls].hp}%`;
      l.style.left = `${s.x}px`;
      l.style.top = `${s.y}px`;
    }
    for (const [id, l] of this.labels) if (!seen.has(id)) { l.remove(); this.labels.delete(id); }
  }

  float(point, text, cls) {
    const e = el('div', `float ${cls || ''}`, text);
    $('floats').append(e);
    this.floats.push({ e, p: { ...point }, t: 0 });
  }

  hitMarker(color = '#fff') {
    this.hitT = 0.25;
    $('hitMarker').style.color = color;
  }

  damageFrom(x, z, me) {
    this.hurtT = Math.min(1, this.hurtT + 0.55);
    const e = el('div', 'dir');
    $('dirs').append(e);
    this.dirs.push({ e, x, z, t: 0 });
    if (me) this.me = me;
  }

  announce(text, color = '#fff', dur = 2.6) {
    const a = $('announce');
    a.textContent = text;
    a.style.color = color;
    a.classList.add('show');
    this.annT = dur;
  }

  feed(parts) {
    const row = el('div');
    for (const [tag, cls, text] of parts) row.append(el(tag, cls, text));
    $('feed').append(row);
    while ($('feed').children.length > 6) $('feed').firstChild.remove();
    setTimeout(() => row.remove(), 6500);
  }

  chat(name, team, text) {
    const row = el('div');
    if (name) row.append(el('b', `c${team}`, `${name}: `));
    row.append(el('span', '', text));
    $('chatLog').append(row);
    while ($('chatLog').children.length > 7) $('chatLog').firstChild.remove();
    setTimeout(() => row.remove(), 14000);
  }

  setMatch(snap) {
    snap.score.forEach((s, i) => {
      $(`score${i}`).textContent = s;
      $(`bar${i}`).style.width = `${Math.min(100, (s / SCORE_LIMIT) * 100)}%`;
    });
    $('timer').textContent = `${Math.floor(snap.left / 60)}:${String(snap.left % 60).padStart(2, '0')}`;
    const [v, owner, contested] = snap.cap, f = $('capFill');
    f.style.background = TEAMS[v < 0 ? 0 : 1].color;
    f.style.width = `${Math.abs(v) / 2}%`;
    f.style.left = v < 0 ? `${50 - Math.abs(v) / 2}%` : '50%';
    $('capText').textContent = contested ? 'Markaz uchun jang!' : owner >= 0 ? `${TEAMS[owner].name} jamoa egallagan` : "Markazni egallang";
  }

  setSelf(m) {
    const spec = CLASSES[m.cls];
    $('clsName').textContent = `${spec.name} · ${spec.role}`;
    $('hpFill').style.width = `${(100 * m.hp) / spec.hp}%`;
    $('hpFill').style.filter = m.hp < spec.hp * 0.3 ? 'hue-rotate(-100deg)' : m.hp < spec.hp * 0.6 ? 'hue-rotate(-60deg)' : '';
    $('hpText').textContent = `${m.hp} / ${spec.hp}`;
    $('ammo-ap').classList.toggle('on', m.ammo === 'ap');
    $('ammo-he').classList.toggle('on', m.ammo === 'he');
    const ab = (id, left, total) => {
      const e = $(id);
      e.classList.toggle('wait', left > 0);
      e.querySelector('span').textContent = left > 0 ? Math.ceil(left) : '';
      e.querySelector('u').style.width = `${100 * (1 - left / total)}%`;
    };
    ab('ab-smoke', m.smoke, ABILITY.smoke.cooldown);
    ab('ab-repair', m.repair, ABILITY.repair.cooldown);
    const s = $('ab-strike');
    s.classList.toggle('wait', m.charge < 100);
    s.classList.toggle('full', m.charge >= 100);
    s.querySelector('span').textContent = m.charge >= 100 ? 'TAYYOR' : `${m.charge}%`;
    s.querySelector('u').style.width = `${m.charge}%`;
    const buffs = [];
    if (m.protect > 0) buffs.push('🛡 Himoya');
    if (m.shield > 0) buffs.push(`🔷 Qalqon ${Math.ceil(m.shield)}`);
    if (m.rapid > 0) buffs.push(`⚡ Tez o'q ${Math.ceil(m.rapid)}`);
    $('buffs').textContent = buffs.join('   ');
  }

  setReload(left, max) {
    const k = max > 0 ? 1 - Math.min(1, left / max) : 1;
    $('reloadRing').style.strokeDashoffset = 194.8 * (1 - k);
    $('cross').classList.toggle('ready', left <= 0);
    $('reloadText').textContent = left > 0.05 ? `${left.toFixed(1)}s` : '';
  }

  board(roster, myId, title, note) {
    $('boardTitle').textContent = title;
    $('boardNote').textContent = note;
    const body = $('boardBody');
    body.replaceChildren(...[0, 1].map((team) => {
      const table = el('table');
      table.append(el('caption', `c${team}`, `${TEAMS[team].name.toUpperCase()} JAMOA`));
      const head = el('tr');
      for (const h of ['Tankchi', 'Urdi', "O'ldi", 'Zarar']) head.append(el('th', '', h));
      table.append(head);
      for (const r of roster.filter((r) => r.team === team).sort((a, b) => b.dmg - a.dmg)) {
        const tr = el('tr', r.id === myId ? 'me' : '');
        tr.append(el('td', '', `${r.bot ? '🤖 ' : ''}${r.name} · ${CLASSES[r.cls].name}`), el('td', '', r.k), el('td', '', r.d), el('td', '', r.dmg));
        table.append(tr);
      }
      return table;
    }));
  }

  update(dt, camera, camYaw, myPos) {
    for (const f of this.floats) {
      f.t += dt;
      const s = this.project({ x: f.p.x, y: f.p.y + 1 + f.t * 2.2, z: f.p.z }, camera);
      f.e.style.display = s ? '' : 'none';
      if (s) { f.e.style.left = `${s.x}px`; f.e.style.top = `${s.y}px`; }
      f.e.style.opacity = Math.min(1, (1.4 - f.t) * 2.5);
      if (f.t > 1.4) f.e.remove();
    }
    this.floats = this.floats.filter((f) => f.t <= 1.4);
    for (const d of this.dirs) {
      d.t += dt;
      const rel = Math.atan2(d.x - myPos.x, d.z - myPos.z) - camYaw;
      d.e.style.transform = `rotate(${-rel}rad)`;
      d.e.style.opacity = Math.max(0, 1 - d.t / 1.6);
      if (d.t > 1.6) d.e.remove();
    }
    this.dirs = this.dirs.filter((d) => d.t <= 1.6);
    this.hurtT = Math.max(0, this.hurtT - dt * 1.4);
    $('hurt').style.opacity = this.hurtT;
    this.hitT = Math.max(0, this.hitT - dt);
    $('hitMarker').style.opacity = this.hitT * 4;
    if (this.annT > 0 && (this.annT -= dt) <= 0) $('announce').classList.remove('show');
  }

  clear() {
    $('feed').replaceChildren();
  }
}
