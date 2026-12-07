// Klient: tarmoq, bashorat, interpolatsiya, kamera va o'yin sikli
import * as THREE from 'three';
import { createWorld, useMap, heightAt, BASES, MAP_LIST } from '/shared/map.js';
import {
  CLASSES, CLASS_KEYS, TEAMS, AMMO, POWERUPS, ABILITY, TICK, WATER_LEVEL,
  clamp, lerp, lerpAngle, wrapAngle,
} from '/shared/constants.js';
import { stepTank, raycast, stepShell, muzzlePoint, ballisticPitch, aimDir, PITCH_MIN, PITCH_MAX } from '/shared/physics.js';
import { buildSky, applyStyle, STYLES, setShadowQuality, followSun, buildTerrain, buildWater, buildGrass, buildMountains, timeUniform } from './environment.js';
import { buildDesertTerrain, desertSplat } from './desertEnv.js';
import { buildDesertProps } from './desertProps.js';
import { buildProps, buildPowerups } from './props.js';
import { buildTank } from './tankModel.js';
import { Effects } from './effects.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { createRenderer } from './renderer.js';
import { settings, setSetting, onSetting, isTouch } from './settings.js';
import { createTouch } from './touch.js';
import { createMenu, buildSettingsPanel } from './menu.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => setTimeout(r, 30));

await nextFrame();

// ---------------- sahna ----------------
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1400);
const gfx = createRenderer($('view'), scene, camera);
const env = buildSky(scene, gfx.renderer);
const { sky, sun } = env;
const effects = new Effects(scene);
const sound = new Sound();
const hud = new Hud();
let powerups = null;
let spots = [];

// har bir xarita bir marta quriladi va keshda saqlanadi; faolidan boshqalari yashirin
const maps = new Map();
let world = null, grass = null, props = null, mapId = null, quality = null;

function buildMap(id) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const w = createWorld(id);
  if (id === 'desert') {
    buildDesertTerrain(group);
    buildWater(group, STYLES.desert.water);
    buildMountains(group, { rings: [[330, 58, 0xc4a47c, 3], [430, 104, 0xd8bd94, 9]], snow: false, mesa: true });
    return {
      group, world: w,
      grass: buildGrass(group, w, { low: 0x7e6e3c, high: 0xd4c27c, splat: desertSplat, perChunk: 360, keep: 0.4, tint: [0.88, 0.86, 0.8] }),
      props: buildDesertProps(group, w),
    };
  }
  buildTerrain(group);
  buildWater(group);
  buildMountains(group);
  return { group, world: w, grass: buildGrass(group, w), props: buildProps(group, w) };
}

function loadMap(id) {
  if (!MAP_LIST.some((m) => m.id === id)) id = MAP_LIST[0].id;
  if (id === mapId) return;
  useMap(id);
  applyStyle(env, id);
  if (!maps.has(id)) maps.set(id, buildMap(id));
  for (const [k, m] of maps) m.group.visible = k === id;
  ({ world, grass, props } = maps.get(id));
  mapId = id;
  hud.setMap(world, id);
  effects.setTone(id);
  if (quality) { grass.state.density = quality.grass; grass.state.range = quality.range; }
}
loadMap(settings.map);

function applyQuality(name) {
  const q = quality = gfx.setQuality(name);
  setShadowQuality(sun, q.shadows, q.extent);
  grass.state.density = q.grass;
  grass.state.range = q.range;
  updatePointScale();
}
function updatePointScale() {
  effects.setPointScale((innerHeight * gfx.renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
}
addEventListener('resize', () => { gfx.resize(); updatePointScale(); });

// ---------------- holat ----------------
let ws = null, myId = 0, me = null, lastSnap = null;
const roster = new Map();
const tanks = new Map(); // id -> ko'rinish
const pred = { x: 0, z: 0, yaw: 0, spd: 0, tyaw: 0, gp: 0, boost: 1 };
const prevPred = { ...pred };
const offset = { x: 0, z: 0, yaw: 0, tyaw: 0 };
let pending = [], seq = 0, acc = 0, ping = 0, fps = 60;
let serverClock = null;
const buffer = [];
const predictedGone = new Map();

// ---------------- boshqaruv ----------------
const keys = new Set();
const mouse = { fire: false, zoom: false };
let camYaw = Math.PI / 2, camPitch = -0.16, camDist = 15, zoomK = 0;
let aimPoint = new THREE.Vector3(), aimInput = { ay: 0, ap: 0 };
const canvas = $('view');
const chatInput = $('chatInput');
const inGame = () => myId !== 0;
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const lock = () => {
  if (isTouch) return;
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* qo'llab-quvvatlanmaydi */ } };

canvas.addEventListener('mousedown', (e) => {
  if (!inGame() || isTouch) return;
  sound.start();
  if (document.pointerLockElement !== canvas) lock();
  if (e.button === 0) mouse.fire = true;
  if (e.button === 2) mouse.zoom = true;
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.fire = false;
  if (e.button === 2) mouse.zoom = false;
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (!inGame() || (document.pointerLockElement !== canvas && !(e.buttons && e.target === canvas))) return;
  const sens = 0.0023 * settings.sens * (1 - zoomK * 0.7);
  camYaw = wrapAngle(camYaw - e.movementX * sens);
  camPitch = clamp(camPitch - e.movementY * sens, -0.75, 0.45);
});
addEventListener('wheel', (e) => { if (inGame()) camDist = clamp(camDist + Math.sign(e.deltaY) * 1.5, 9, 28); }, { passive: true });
addEventListener('blur', () => { keys.clear(); mouse.fire = mouse.zoom = false; });

addEventListener('keydown', (e) => {
  if (!inGame() || paused) return;
  if (document.activeElement === chatInput) {
    if (e.key === 'Enter') {
      if (chatInput.value.trim()) send({ t: 'chat', text: chatInput.value });
      closeChat();
    } else if (e.key === 'Escape') closeChat();
    return;
  }
  if (e.code === 'Tab') e.preventDefault();
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Enter') {
    e.preventDefault();
    keys.clear();
    mouse.fire = false;
    chatInput.classList.remove('hidden');
    chatInput.focus();
  }
  const digit = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }[e.code];
  if (digit !== undefined) {
    if (me && !me.alive) chooseNext(CLASS_KEYS[digit]);
    else if (digit < 2) { send({ t: 'ammo', a: ['ap', 'he'][digit] }); sound.play('ui'); }
  }
  if (e.code === 'KeyE') send({ t: 'ability', k: 'smoke' });
  if (e.code === 'KeyR') send({ t: 'ability', k: 'repair' });
  if (e.code === 'KeyF') callStrike();
  if (e.code === 'KeyM') hud.announce(sound.toggle() ? "Tovush o'chirildi" : 'Tovush yoqildi', '#fff', 1.2);
});
addEventListener('keyup', (e) => keys.delete(e.code));
function closeChat() {
  chatInput.value = '';
  chatInput.classList.add('hidden');
  chatInput.blur();
}

function callStrike() {
  if (!me?.alive) return;
  if (me.charge < 100) return hud.announce('Aviazarba hali tayyor emas', '#ffb0a5', 1.2);
  if (Math.hypot(aimPoint.x - pred.x, aimPoint.z - pred.z) > ABILITY.airstrike.range) return hud.announce('Nishon juda uzoqda', '#ffb0a5', 1.2);
  const enemyBase = BASES[1 - me.team];
  if (Math.hypot(aimPoint.x - enemyBase.x, aimPoint.z - enemyBase.z) < ABILITY.airstrike.baseGuard) return hud.announce('Dushman bazasi himoyalangan', '#ffb0a5', 1.4);
  send({ t: 'ability', k: 'airstrike', x: aimPoint.x, z: aimPoint.z });
}

// ---------------- menyu ----------------
function card(key) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'card';
  b.dataset.cls = key;
  const name = document.createElement('b');
  name.textContent = CLASSES[key].name;
  b.append(name);
  return b;
}
for (const key of CLASS_KEYS) {
  const d = card(key);
  d.onclick = () => chooseNext(key);
  $('deathClasses').append(d);
}
const mark = (container, key) => { for (const b of $(container).children) b.classList.toggle('on', b.dataset.cls === key); };
function chooseNext(key) {
  send({ t: 'class', cls: key });
  setSetting('cls', key);
  mark('deathClasses', key);
  sound.play('ui');
}

const menu = createMenu({
  scene, camera, effects, sound, onFov: updatePointScale,
  onMap: loadMap,
  onPlay: ({ name, cls, team }) => {
    menu.setError('');
    menu.setBusy(true);
    sound.start();
    connect(name, cls, team);
    lock();
    if (isTouch) immersive();
  },
});

// telefon: to'liq ekran, yotiq holat, ekran o'chmasligi
function immersive() {
  try {
    Promise.resolve(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }))
      .then(() => screen.orientation?.lock?.('landscape'))
      .catch(() => {});
  } catch { /* qo'llab-quvvatlanmaydi */ }
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch { /* qo'llab-quvvatlanmaydi */ }
}

// ---------------- pauza ----------------
let paused = false;
function setPaused(on) {
  if (paused === on) return;
  paused = on;
  $('pause').classList.toggle('hidden', !on);
  if (on) {
    keys.clear();
    mouse.fire = mouse.zoom = false;
    buildSettingsPanel($('pauseSettings'));
  }
  touch?.setVisible(!on);
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) setPaused(false);
  else if (inGame() && me) setPaused(true);
});
$('resume').onclick = () => { setPaused(false); lock(); sound.play('ui'); if (isTouch) immersive(); };

// ---------------- sensorli boshqaruv ----------------
const touch = isTouch ? createTouch({
  keys, mouse, pause: () => setPaused(true),
  look(dx, dy) {
    if (!inGame() || paused) return;
    const k = 0.0042 * settings.sens * (1 - zoomK * 0.7);
    camYaw = wrapAngle(camYaw - dx * k);
    camPitch = clamp(camPitch - dy * k, -0.75, 0.45);
  },
}) : null;
if (isTouch) {
  document.body.classList.add('touch');
  $('death').querySelector('.hintkeys').textContent = 'tanlang';
  const tap = (id, fn) => $(id).addEventListener('pointerdown', (e) => { if (!inGame() || paused) return; e.preventDefault(); fn(); sound.play('ui'); });
  tap('ammo-ap', () => send({ t: 'ammo', a: 'ap' }));
  tap('ammo-he', () => send({ t: 'ammo', a: 'he' }));
  tap('ab-smoke', () => send({ t: 'ability', k: 'smoke' }));
  tap('ab-repair', () => send({ t: 'ability', k: 'repair' }));
  tap('ab-strike', () => callStrike());
}
$('leave').onclick = () => location.reload();

// ---------------- tarmoq ----------------
let joinError = '';
function connect(name, cls, team) {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => send({ t: 'join', name, cls, team, map: mapId });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'welcome') welcome(m);
    else if (m.t === 'snap') snapshot(m);
    else if (m.t === 'ev') m.list.forEach(event);
    else if (m.t === 'roster') setRoster(m.list);
    else if (m.t === 'pong') ping = Math.round(performance.now() - m.ts);
    else if (m.t === 'full') joinError = "Server to'la. Birozdan so'ng urinib ko'ring.";
  };
  ws.onclose = () => {
    if (myId) { alert('Server bilan aloqa uzildi'); location.reload(); }
    else {
      menu.setError(joinError || "Serverga ulanib bo'lmadi");
      menu.setBusy(false);
      joinError = '';
    }
  };
}
setInterval(() => send({ t: 'ping', ts: performance.now() }), 2000);

function welcome(m) {
  if (m.map) loadMap(m.map);
  myId = m.id;
  spots = m.spots;
  powerups = buildPowerups(scene, spots);
  setRoster(m.roster);
  for (const id of m.destroyed) { world.destroyed.add(id); props.destroy(id, 1, 0, true); }
  menu.hide();
  hud.show();
  document.body.classList.add('playing');
  touch?.setVisible(true);
  mark('deathClasses', settings.cls);
}

function setRoster(list) {
  roster.clear();
  for (const r of list) roster.set(r.id, r);
}

function view(id, cls) {
  const info = roster.get(id);
  if (!info) return null;
  let v = tanks.get(id);
  if (v && (v.cls !== cls || v.team !== info.team)) { removeView(id); v = null; }
  if (!v) {
    const model = buildTank(cls, info.team, id * 37);
    scene.add(model.root);
    v = {
      id, cls, team: info.team, model, x: 0, z: 0, yaw: 0, spd: 0, tyaw: 0, gp: 0, hp: 1, flags: 0, alive: true, spotted: false,
      lastX: null, lastZ: 0, lastYaw: 0, markDist: 0, emit: 0, shield: null, bobP: 0, bobV: 0, lastSpd: 0,
    };
    tanks.set(id, v);
  }
  v.name = info.name;
  return v;
}

function removeView(id) {
  const v = tanks.get(id);
  if (!v) return;
  scene.remove(v.model.root);
  v.model.dispose();
  tanks.delete(id);
}

function snapshot(m) {
  lastSnap = m;
  const map = new Map(m.tanks.map((a) => [a[0], a]));
  buffer.push({ time: m.time, map });
  while (buffer.length > 30) buffer.shift();
  const now = performance.now() / 1000;
  const off = m.time - now;
  serverClock = serverClock === null || Math.abs(off - serverClock) > 0.5 ? off : lerp(serverClock, off, 0.05);

  for (const id of tanks.keys()) if (!map.has(id)) removeView(id);
  hud.setMatch(m);
  powerups?.set(m.pw);

  const prevMe = me;
  me = m.me;
  if (!me) return;
  me.team = roster.get(myId)?.team ?? 0;
  if (prevMe && prevMe.reload > 0.15 && me.reload <= 0.15 && me.alive) sound.play('ready');
  reconcile(!prevMe || !prevMe.alive || !me.alive);
  hud.setSelf(me);
  if (prevMe?.alive && !me.alive) { mark('deathClasses', me.next); mouse.fire = false; }
  if ((!prevMe || !prevMe.alive) && me.alive) {
    camYaw = me.s[2];
    camPitch = -0.16;
  }
}

function others() {
  const out = [];
  for (const v of tanks.values()) if (v.id !== myId && v.alive) out.push({ id: v.id, x: v.x, z: v.z, yaw: v.yaw, tyaw: v.tyaw, cls: v.cls, team: v.team });
  return out;
}

function crush(o) {
  if (world.destroyed.has(o.id)) return;
  world.destroyed.add(o.id);
  predictedGone.set(o.id, performance.now());
  destroyEffects(o, Math.sin(pred.yaw) * Math.sign(pred.spd || 1), Math.cos(pred.yaw) * Math.sign(pred.spd || 1));
}

// server holatini olib, hali tasdiqlanmagan buyruqlarni qayta ijro etamiz
function reconcile(hard) {
  const [x, z, yaw, spd, tyaw, gp, boost] = me.s;
  const before = { x: pred.x + offset.x, z: pred.z + offset.z, yaw: pred.yaw + offset.yaw, tyaw: pred.tyaw + offset.tyaw };
  const old = { ...pred };
  Object.assign(pred, { x, z, yaw, spd, tyaw, gp, boost });
  pending = pending.filter((p) => p.seq > me.seq);
  if (me.alive) {
    const o = others();
    for (const p of pending) stepTank(pred, p, me.cls, TICK, world, o, crush);
  }
  const dx = before.x - pred.x, dz = before.z - pred.z;
  if (hard || Math.hypot(dx, dz) > 7) {
    offset.x = offset.z = offset.yaw = offset.tyaw = 0;
    Object.assign(prevPred, pred);
  } else {
    prevPred.x += pred.x - old.x; prevPred.z += pred.z - old.z;
    prevPred.yaw += wrapAngle(pred.yaw - old.yaw); prevPred.tyaw += wrapAngle(pred.tyaw - old.tyaw);
    offset.x = dx; offset.z = dz;
    offset.yaw = wrapAngle(before.yaw - pred.yaw);
    offset.tyaw = wrapAngle(before.tyaw - pred.tyaw);
  }
}

function destroyEffects(o, dx, dz) {
  props.destroy(o.id, dx, dz);
  const p = { x: o.x, y: o.y + 0.6, z: o.z };
  if (o.type === 'tree') {
    effects.chunks(p, 10, 0x5a7a2c, 6, 0.7);
    effects.ground(p, 0.4);
    sound.play('crunch', p);
  } else if (o.type === 'cactus') {
    effects.chunks(p, 12, 0x5f8a42, 6, 0.7);
    effects.ground(p, 0.4);
    sound.play('crunch', p);
  } else if (o.type === 'tent') {
    effects.chunks(p, 18, 0xc9b28a, 7, 1);
    effects.ground(p, 0.7);
    sound.play('crunch', p);
  } else if (o.type === 'house') {
    const bits = mapId === 'desert' ? [0xcfae7e, 0x7a5a3a, 0xb98d60] : [0xb9a58a, 0x8a4632, 0x6e665a];
    for (let i = 0; i < 4; i++) {
      const q = { x: o.x + (Math.random() - 0.5) * o.hx * 2, y: o.y + 1 + Math.random() * 3, z: o.z + (Math.random() - 0.5) * o.hz * 2 };
      effects.ground({ ...q, y: Math.max(q.y, WATER_LEVEL + 1) }, 1.2);
      effects.chunks(q, 22, bits[i % 3], 10, 1.7);
    }
    sound.play('boom', p);
    effects.addShake(p, 0.8);
  } else if (o.type !== 'barrel') {
    const color = o.type === 'crate' ? 0x8c6a42 : o.type === 'sandbag' ? 0xa8946a : 0x8d877c;
    effects.chunks(p, 26, color, 8, 1.1);
    effects.ground(p, 0.6);
    sound.play('crunch', p);
  }
}

const vec = (a) => ({ x: a[0], y: a[1], z: a[2] });

function event(ev) {
  // yashirin oynada vizual effektlar to'planib qolmasin
  if (document.hidden && ['shot', 'impact', 'ricochet', 'boom', 'dmg', 'hurt', 'smoke', 'strike', 'pickup', 'repair'].includes(ev.e)) return;
  switch (ev.e) {
    case 'shot': {
      const v = tanks.get(ev.by);
      const p = vec(ev.p), dir = vec(ev.v);
      const l = Math.hypot(dir.x, dir.y, dir.z);
      effects.addShell(ev.id, p, dir, v?.team ?? 0, ev.a === 'he');
      effects.muzzle(p, { x: dir.x / l, y: dir.y / l, z: dir.z / l }, v ? { scout: 0.75, warrior: 1, titan: 1.35, destroyer: 1.5 }[v.cls] : 1);
      v?.model.kick();
      if (v) v.bobV += (Math.cos(v.tyaw - v.yaw) * -0.9);
      sound.play('shot', ev.by === myId ? null : p);
      break;
    }
    case 'ricochet': {
      const p = vec(ev.p), s = effects.shells.get(ev.id);
      if (s) { s.p = { ...p }; s.v = vec(ev.v); s.hidden = false; }
      effects.metalHit(p, { x: 0, y: 1, z: 0 });
      sound.play('ricochet', p);
      break;
    }
    case 'impact': {
      const p = vec(ev.p), n = vec(ev.n);
      effects.removeShell(ev.id);
      if (ev.a === 'he') { effects.explosion(p, 1.05); sound.play('boom', p); if (ev.k === 'ground') effects.ground(p, 1.2); }
      else if (ev.k === 'tank') { effects.metalHit(p, n); effects.explosion(p, 0.45); sound.play('metal', p); }
      else if (ev.k === 'ground') { effects.ground(p, 0.9); sound.play('thud', p); }
      else {
        effects.explosion(p, 0.45);
        effects.chunks(p, 10, 0x9a8f7c, 7, 0.7);
        sound.play('thud', p);
      }
      break;
    }
    case 'boom': {
      const p = vec(ev.p);
      effects.explosion(p, ev.bomb ? 1.5 : ev.size, !ev.bomb);
      if (ev.bomb) effects.ground(p, 1.3);
      else effects.decal(effects.scorches, p.x, p.z, 7, 0);
      sound.play('boom', p);
      break;
    }
    case 'destroy': {
      const o = world.obstacles[ev.id];
      predictedGone.delete(ev.id);
      if (!world.destroyed.has(ev.id)) { world.destroyed.add(ev.id); destroyEffects(o, ev.dx, ev.dz); }
      break;
    }
    case 'kill': {
      const p = vec(ev.p);
      effects.explosion(p, 2);
      effects.chunks(p, 40, 0x33302a, 14, 1.3);
      effects.decal(effects.scorches, p.x, p.z, 9, Math.random() * 6);
      sound.play('boom', p);
      const parts = [];
      if (ev.kname) parts.push(['b', `c${ev.kteam}`, ev.kname]);
      parts.push(['small', '', ev.weapon], ['b', `c${ev.vteam}`, ev.vname]);
      hud.feed(parts);
      if (ev.victim === myId) {
        $('deathBy').textContent = ev.killer && ev.killer !== myId ? `${ev.kname} · ${ev.weapon}` : ev.weapon;
      } else if (ev.killer === myId) {
        const titles = { 2: 'QO‘SHALOQ ZARBA!', 3: 'UCHLIK! Jangchi!', 4: 'TO‘XTATIB BO‘LMAYDI!', 5: 'AFSONA!' };
        hud.announce(titles[Math.min(ev.streak, 5)] || `${ev.vname} yo'q qilindi`, '#ffcb52');
        sound.play('kill');
      } else if (ev.streak === 5) hud.announce(`${ev.kname} — ketma-ket 5 ta g'alaba!`, TEAMS[ev.kteam].color);
      break;
    }
    case 'dmg': {
      const p = vec(ev.p);
      if (ev.part === 'ricochet') { hud.float(p, 'RIKOSHET', 'info'); break; }
      const rear = ev.part === 'rear';
      hud.float(p, `-${ev.amount}${rear ? ' ORQADAN!' : ''}`, rear ? 'crit' : '');
      hud.hitMarker(rear ? '#ff5a46' : '#fff');
      sound.play('hit');
      break;
    }
    case 'hurt':
      hud.damageFrom(ev.from[0], ev.from[1]);
      effects.shake = Math.min(1.4, effects.shake + 0.25 + ev.amount / 600);
      sound.play('metal');
      break;
    case 'assist': hud.announce(`Yordam: ${ev.name}`, '#cfe6ff', 1.4); break;
    case 'smoke': effects.smokeScreen(ev.x, ev.z, ev.dur); sound.play('smoke', { x: ev.x, z: ev.z }); break;
    case 'repair': {
      const v = tanks.get(ev.id);
      if (v) effects.pickup(v.x, v.z, '#5dff7a');
      break;
    }
    case 'strike': {
      effects.airstrike(ev.x, ev.z, ev.delay, ev.team);
      sound.play('siren');
      const mine = me && ev.team === me.team;
      hud.announce(mine ? 'Bizning aviatsiya yo‘lda!' : 'DIQQAT! Dushman aviazarbasi!', mine ? '#7dff8e' : '#ff5a46');
      break;
    }
    case 'pickup':
      effects.pickup(ev.p[0], ev.p[1], POWERUPS[ev.type].color);
      if (ev.id === myId) { hud.announce(POWERUPS[ev.type].name, POWERUPS[ev.type].color, 1.6); sound.play('pickup'); }
      break;
    case 'cap':
      if (ev.owner >= 0) { hud.announce(`${TEAMS[ev.owner].name} jamoa markazni egalladi!`, TEAMS[ev.owner].color); sound.play('cap'); }
      break;
    case 'join': hud.chat('', ev.team, `${ev.name} jangga qo'shildi`); break;
    case 'leave': hud.chat('', ev.team, `${ev.name} jangdan chiqdi`); break;
    case 'chat': hud.chat(ev.name, ev.team, ev.text); break;
    case 'end': {
      setRoster(ev.roster);
      ended = { winner: ev.winner, roster: ev.roster };
      sound.play('cap');
      break;
    }
    case 'reset':
      ended = null;
      world.destroyed.clear();
      predictedGone.clear();
      props.restoreAll();
      effects.clear();
      hud.clear();
      hud.announce('Yangi jang boshlandi!', '#ffcb52');
      break;
  }
}
let ended = null;

// ---------------- bashorat qadami ----------------
function fixedStep() {
  if (!me) return;
  const typing = document.activeElement === chatInput;
  const k = (...c) => (!typing && c.some((x) => keys.has(x)) ? 1 : 0);
  const input = {
    t: 'in', seq: ++seq,
    th: k('KeyW') - k('KeyS'), st: k('KeyD') - k('KeyA'),
    br: k('Space'), bo: k('ShiftLeft', 'ShiftRight'),
    fi: mouse.fire || k('ControlLeft', 'KeyJ') ? 1 : 0,
    ay: aimInput.ay, ap: aimInput.ap,
  };
  send(input);
  Object.assign(prevPred, pred);
  if (me.alive && lastSnap?.state === 'play') {
    pending.push(input);
    if (pending.length > 90) pending.shift();
    stepTank(pred, input, me.cls, TICK, world, others(), crush);
  }
}

// ---------------- tanklarni yangilash ----------------
function sample(id, time) {
  let a = null, b = null;
  for (let i = buffer.length - 1; i >= 0; i--) {
    const s = buffer[i].map.get(id);
    if (!s) continue;
    if (buffer[i].time <= time) { a = [buffer[i].time, s]; break; }
    b = [buffer[i].time, s];
  }
  if (!a) return b?.[1];
  if (!b) return a[1];
  const k = (time - a[0]) / (b[0] - a[0]);
  const p = a[1], q = b[1];
  if (Math.hypot(q[1] - p[1], q[2] - p[2]) > 15) return q;
  return [id, lerp(p[1], q[1], k), lerp(p[2], q[2], k), lerpAngle(p[3], q[3], k), lerp(p[4], q[4], k),
    lerpAngle(p[5], q[5], k), lerp(p[6], q[6], k), q[7], q[8]];
}

const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const local = new THREE.Vector3();

function poseTank(v, dt) {
  const m = v.model, spec = CLASSES[v.cls];
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  const d = spec.l * 0.38, w = spec.w * 0.4;
  const hf = heightAt(v.x + fx * d, v.z + fz * d), hb = heightAt(v.x - fx * d, v.z - fz * d);
  const hl = heightAt(v.x + fz * w, v.z - fx * w), hr = heightAt(v.x - fz * w, v.z + fx * w);
  const pitch = (hf - hb) / (2 * d), roll = (hl - hr) / (2 * w);
  normal.set(-pitch * fx - roll * fz, 1, -pitch * fz + roll * fx).normalize();
  qa.setFromUnitVectors(up, normal);
  qb.setFromAxisAngle(up, v.yaw);
  qa.multiply(qb);
  if (v.lastX === null) m.root.quaternion.copy(qa);
  else m.root.quaternion.slerp(qa, Math.min(1, dt * 12));
  const y = Math.max(heightAt(v.x, v.z), (hf + hb + hl + hr) / 4 - 0.08);
  m.root.position.set(v.x, y, v.z);

  // minora va stvolni dunyo yo'nalishiga aniq moslash
  const dir = aimDir(v.tyaw, v.gp);
  local.set(dir.x, dir.y, dir.z).applyQuaternion(qb.copy(m.root.quaternion).invert());
  if (v.alive) {
    m.turret.rotation.y = Math.atan2(local.x, local.z);
    m.gun.rotation.x = -Math.atan2(local.y, Math.hypot(local.x, local.z));
  } else m.gun.rotation.x = 0.1;

  // zanjirlar, iz, chang, tutun
  if (v.lastX !== null && dt > 0) {
    const moved = (v.x - v.lastX) * fx + (v.z - v.lastZ) * fz;
    if (Math.abs(moved) < 4) {
      const turn = wrapAngle(v.yaw - v.lastYaw) * spec.w * 0.42;
      m.roll(moved - turn, moved + turn);
      v.markDist += Math.abs(moved) + Math.abs(turn) * 0.5;
      if (v.markDist > 1.05) {
        v.markDist = 0;
        for (const s of [-1, 1]) effects.trackMark(v.x + fz * s * (spec.w / 2 - 0.35) - fx * spec.l * 0.35, v.z - fx * s * (spec.w / 2 - 0.35) - fz * spec.l * 0.35, v.yaw);
      }
    }
  }
  v.lastX = v.x; v.lastZ = v.z; v.lastYaw = v.yaw;

  // amortizator tebranishi
  const accel = clamp((v.spd - v.lastSpd) / Math.max(dt, 0.001), -30, 30);
  v.lastSpd = v.spd;
  v.bobV += (-accel * 0.006 - v.bobP * 60 - v.bobV * 7) * dt;
  v.bobP = clamp(v.bobP + v.bobV * dt, -0.09, 0.09);
  m.body.rotation.x = v.bobP;
  m.body.position.y = v.alive ? Math.sin(timeUniform.value * 38 + v.id) * 0.006 + Math.abs(v.spd) * Math.sin(timeUniform.value * 17 + v.id) * 0.0012 : 0;
  m.antenna.rotation.set(v.bobP * 4 + v.spd * 0.012 + Math.sin(timeUniform.value * 5 + v.id) * 0.03, 0, Math.sin(timeUniform.value * 4.1 + v.id) * 0.03);
  m.setWrecked(!v.alive);
  m.update(dt);

  v.emit += dt;
  if (v.emit > 0.045) {
    v.emit = 0;
    const rear = (side) => ({ x: v.x - fx * (spec.l / 2 + 0.3) + fz * side, y: y + spec.hullTop - 0.4, z: v.z - fz * (spec.l / 2 + 0.3) - fx * side });
    if (!v.alive) effects.burn({ x: v.x, y: y + spec.hullTop, z: v.z }, 1);
    else {
      const speed = Math.abs(v.spd);
      if (speed > 2.5)
        for (const s of [-1, 1]) {
          const bx = v.x - fx * spec.l * 0.46 * Math.sign(v.spd) + fz * s * spec.w * 0.38;
          const bz = v.z - fz * spec.l * 0.46 * Math.sign(v.spd) - fx * s * spec.w * 0.38;
          if (Math.random() < speed / 18) effects.dust(bx, heightAt(bx, bz), bz, -fx * v.spd * 0.12, -fz * v.spd * 0.12, Math.min(1, speed / 10));
        }
      if (Math.random() < 0.25 + speed / 30) effects.exhaust(rear(spec.w * 0.14), v.flags & 2 ? 1 : speed / 30);
      if (v.flags & 2) for (const s of [-0.55, 0.55]) effects.boostFlame(rear(s));
      const frac = v.hp / spec.hp;
      if (frac < 0.35) effects.burn({ x: v.x - fx * 1.5, y: y + spec.hullTop, z: v.z - fz * 1.5 }, 0.55);
      if (v.flags & 16 && Math.random() < 0.5) effects.fire.add({ x: v.x + (Math.random() - 0.5) * 4, y: y + 1, z: v.z + (Math.random() - 0.5) * 4, vy: 3, life: 0.8, s0: 0.45, s1: 0.1, c0: [0.3, 1, 0.45] });
    }
  }

  // himoya qalqoni
  const shielded = v.alive && v.flags & (4 | 32);
  if (shielded && !v.shield) {
    v.shield = new THREE.Mesh(shieldGeo, shieldMat);
    v.shield.scale.set(spec.w * 0.95, spec.top, spec.l * 0.75);
    v.shield.position.y = 1;
    m.root.add(v.shield);
  } else if (!shielded && v.shield) {
    m.root.remove(v.shield);
    v.shield = null;
  }
}
const shieldGeo = new THREE.IcosahedronGeometry(1, 3);
const shieldMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { time: timeUniform },
  vertexShader: `varying vec3 vN, vV, vP; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = -mv.xyz; vP = position; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform float time; varying vec3 vN, vV, vP; void main(){ float f = pow(1.0-abs(dot(normalize(vN),normalize(vV))), 2.4);
    float band = 0.7+0.3*sin(vP.y*22.0-time*7.0); gl_FragColor = vec4(vec3(0.3,0.75,1.0), f*band*0.75); }`,
});

function updateTanks(dt, alpha) {
  if (!lastSnap) return;
  const renderTime = performance.now() / 1000 + serverClock - 0.12;
  for (const raw of lastSnap.tanks) {
    const id = raw[0];
    const s = id === myId ? raw : sample(id, renderTime) || raw;
    const cls = id === myId ? me.cls : roster.get(id)?.cls;
    const v = cls && view(id, cls);
    if (!v) continue;
    v.isMe = id === myId;
    v.hp = s[7];
    v.flags = s[8];
    v.alive = !!(s[8] & 1);
    if (v.isMe && v.alive) {
      const decay = Math.exp(-dt * 9);
      offset.x *= decay; offset.z *= decay; offset.yaw *= decay; offset.tyaw *= decay;
      v.x = lerp(prevPred.x, pred.x, alpha) + offset.x;
      v.z = lerp(prevPred.z, pred.z, alpha) + offset.z;
      v.yaw = lerpAngle(prevPred.yaw, pred.yaw, alpha) + offset.yaw;
      v.tyaw = lerpAngle(prevPred.tyaw, pred.tyaw, alpha) + offset.tyaw;
      v.gp = lerp(prevPred.gp, pred.gp, alpha);
      v.spd = pred.spd;
    } else [, v.x, v.z, v.yaw, v.spd, v.tyaw, v.gp] = s;
    poseTank(v, dt);
  }
}

// dushman faqat ko'rinib turganda xarita va yorliqda chiqadi
let spotT = 0;
function updateSpotting(dt) {
  spotT -= dt;
  if (spotT > 0) return;
  spotT = 0.25;
  const allies = [...tanks.values()].filter((v) => me && v.team === me.team && v.alive);
  for (const v of tanks.values()) {
    if (!me || v.team === me.team) continue;
    v.spotted = allies.some((a) => {
      const d = Math.hypot(a.x - v.x, a.z - v.z);
      if (d > 140) return false;
      if (d < 22) return true;
      return !raycast(
        { x: a.x, y: heightAt(a.x, a.z) + CLASSES[a.cls].top + 0.2, z: a.z },
        { x: v.x, y: heightAt(v.x, v.z) + 1.8, z: v.z }, world, null, { skipTrees: true });
    });
  }
}

// ---------------- kamera va nishon ----------------
const focus = new THREE.Vector3();
const tmpDir = new THREE.Vector3();

function updateCamera(dt) {
  const v = tanks.get(myId);
  if (!v) return;
  const spec = CLASSES[v.cls];
  const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
  const tilt = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  camYaw = wrapAngle(camYaw + turn * 1.6 * dt * (1 - zoomK * 0.7));
  camPitch = clamp(camPitch + tilt * 0.8 * dt, -0.75, 0.45);
  zoomK = lerp(zoomK, mouse.zoom && me.alive ? 1 : 0, Math.min(1, dt * 12));
  const fov = lerp(62 + (v.flags & 2 ? 9 : 0), 22, zoomK);
  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov = lerp(camera.fov, fov, Math.min(1, dt * 10));
    camera.updateProjectionMatrix();
    updatePointScale();
  }
  const base = heightAt(v.x, v.z);
  const dir = aimDir(camYaw, camPitch);
  tmpDir.set(dir.x, dir.y, dir.z);
  focus.set(v.x, base + spec.top + 2.7, v.z);
  let dist = me.alive ? camDist : 24;
  const back = { x: focus.x - dir.x * dist, y: focus.y - dir.y * dist, z: focus.z - dir.z * dist };
  const block = raycast(focus, back, world, null, { skipTrees: true });
  if (block && block.kind === 'prop') dist = Math.max(4, dist * block.t - 0.6);
  const third = focus.clone().addScaledVector(tmpDir, -dist);
  third.y = Math.max(third.y, heightAt(third.x, third.z) + 1.1, WATER_LEVEL + 0.8);
  const sniper = new THREE.Vector3(v.x + Math.sin(camYaw) * 0.4, base + spec.top + 0.75, v.z + Math.cos(camYaw) * 0.4);
  camera.position.lerpVectors(third, sniper, zoomK);
  camera.lookAt(camera.position.x + dir.x, camera.position.y + dir.y, camera.position.z + dir.z);
  v.model.root.visible = zoomK < 0.7;
  $('scope').style.opacity = zoomK;

  // ekran markazi qaragan nuqta
  const skip = sniper.distanceTo(camera.position) < 1 ? spec.l : dist * 0.8;
  const start = camera.position.clone().addScaledVector(tmpDir, skip);
  const end = camera.position.clone().addScaledVector(tmpDir, 320);
  const enemies = others().filter((t) => t.team !== me.team);
  const hit = raycast(start, end, world, enemies);
  if (hit) aimPoint.set(hit.point.x, hit.point.y, hit.point.z);
  else aimPoint.copy(end);
  $('cross').classList.toggle('enemy', hit?.kind === 'tank');

  const dx = aimPoint.x - v.x, dz = aimPoint.z - v.z, flat = Math.hypot(dx, dz);
  const pivotY = base + spec.turretY;
  aimInput = {
    ay: Math.atan2(dx, dz),
    ap: clamp(ballisticPitch(Math.max(2, flat - spec.barrel), aimPoint.y - pivotY, AMMO[me.ammo].speed), PITCH_MIN, PITCH_MAX),
  };

  if (settings.shake && effects.shake > 0.01) {
    const s = effects.shake * effects.shake * 0.35 * (1 - zoomK * 0.6);
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
    camera.position.z += (Math.random() - 0.5) * s;
    camera.rotation.z += (Math.random() - 0.5) * s * 0.04;
  }
}

// stvol hozir qayerga tegishini ko'rsatadi
// o'qlar sochilishi doirasi: ekrandagi burchak kattaligi
let spreadPx = 8;
function updateSpread(dt) {
  const target = Math.max(8, 2 * Math.tan(me.sp || 0.003) * (innerHeight / 2) / Math.tan((camera.fov * Math.PI) / 360));
  spreadPx = lerp(spreadPx, target, Math.min(1, dt * 14));
  const el = $('spread');
  el.style.width = el.style.height = `${spreadPx.toFixed(1)}px`;
  el.classList.toggle('tight', (me.sp || 1) < 0.0026);
}

function updateGunMark() {
  const mk = $('gunMark');
  const v = tanks.get(myId);
  if (!v || !me.alive) return void (mk.style.left = '-100px');
  const m = muzzlePoint(v, v.cls, world);
  const speed = AMMO[me.ammo].speed;
  let p = { x: m.x, y: m.y, z: m.z };
  const vel = { x: m.dir.x * speed, y: m.dir.y * speed, z: m.dir.z * speed };
  const enemies = others().filter((t) => t.team !== me.team);
  for (let i = 0; i < 120; i++) {
    const n = stepShell(p, vel, 0.025);
    const hit = raycast(p, n, world, enemies);
    if (hit) { p = hit.point; break; }
    p = n;
  }
  const s = hud.project(p, camera);
  mk.style.left = s ? `${s.x}px` : '-100px';
  if (s) {
    mk.style.top = `${s.y}px`;
    mk.classList.toggle('on', Math.hypot(s.x - innerWidth / 2, s.y - innerHeight / 2) < 16);
  }
}

function shellVisual(s, dt) {
  const next = stepShell(s.p, s.v, dt);
  if (s.age > 0.05) {
    const hit = raycast(s.p, next, world, null);
    if (hit) { s.hidden = true; return; }
  }
  s.p = next;
}

// ---------------- asosiy sikl ----------------
let last = performance.now(), uiT = 0;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  acc = Math.min(acc + (now - last) / 1000, 0.2);
  last = now;
  fps = lerp(fps, 1 / Math.max(dt, 0.001), 0.04);
  timeUniform.value += dt;
  const time = timeUniform.value;

  if (inGame()) {
    while (acc >= TICK) { acc -= TICK; fixedStep(); }
    updateTanks(dt, acc / TICK);
    if (me) {
      updateCamera(dt);
      camera.updateMatrixWorld();
      updateGunMark();
      updateSpread(dt);
      updateSpotting(dt);
    }
    for (const [id, when] of predictedGone) if (now - when > 2000) { predictedGone.delete(id); world.destroyed.delete(id); props.restore(id); }
  } else {
    acc = 0;
    menu.update(dt, time);
  }

  const v = tanks.get(myId);
  effects.listener.copy(v ? v.model.root.position : camera.position);
  Object.assign(sound.listener, { x: effects.listener.x, z: effects.listener.z, yaw: inGame() ? camYaw : 0 });
  sound.engine(v?.spd || 0, keys.has('KeyW') || keys.has('KeyS'), !!(me?.alive));
  effects.update(dt, shellVisual);
  props.update(dt, time);
  if (lastSnap) props.setCapture(lastSnap.cap[1], lastSnap.cap[0]);
  else props.setCapture(-1, 0);
  powerups?.update(time);
  grass.update(camera.position);
  sky.position.copy(camera.position);
  followSun(sun, v ? v.model.root.position : inGame() ? camera.position : menu.pos);

  if (inGame() && me) {
    hud.update(dt, camera, camYaw, v || pred);
    hud.setReload(Math.max(0, me.reload), me.reloadMax);
    me.reload = Math.max(0, me.reload - dt * 0.5);
    const list = [...tanks.values()];
    hud.updateLabels(list, me, camera);
    uiT -= dt;
    if (uiT <= 0) {
      uiT = 0.1;
      if (v) v.camYaw = camYaw;
      const pw = spots.map(([x, z], i) => ({ x, z, type: lastSnap.pw[i] }));
      hud.drawMap(v, list, pw, lastSnap.cap[1], effects.strikes);
      $('net').textContent = `${Math.round(fps)} FPS · ${ping} ms${isTouch ? "" : " · M tovush"}`;
      $('lockHint').classList.toggle('hidden', paused || !!document.pointerLockElement || !me.alive || lastSnap.state !== 'play');
      const dead = !me.alive && lastSnap.state === 'play';
      $('death').classList.toggle('hidden', !dead);
      for (const id of ['cross', 'gunMark', 'reloadText', 'spread']) $(id).style.visibility = me.alive ? '' : 'hidden';
      if (dead) $('deathTime').textContent = Math.max(0, Math.ceil(me.respawn));
      const over = lastSnap.state === 'end';
      const showBoard = over || keys.has('Tab');
      $('board').classList.toggle('hidden', !showBoard);
      if (showBoard) {
        const w = ended?.winner ?? -1;
        const title = !over ? 'Jang jadvali' : w < 0 ? 'DURANG!' : w === me.team ? "G'ALABA!" : "MAG'LUBIYAT";
        const note = over ? `Yangi jang ${lastSnap.endIn} soniyadan so'ng` : "Kill: +25 · Markazni ushlab turish: +2.5/s · 1000 ochko g'alaba";
        hud.board(ended?.roster || [...roster.values()], myId, title, note);
      }
    }
  }
  gfx.render(time, hud.hurtT);
}

applyQuality(settings.quality);
sound.setVolume(settings.volume);
$('net').classList.toggle('hidden', !settings.fps);
onSetting((key, value) => {
  if (key === 'quality') applyQuality(value);
  else if (key === 'volume') sound.setVolume(value);
  else if (key === 'fps') $('net').classList.toggle('hidden', !value);
});
menu.show();
$('loading').classList.add('out');
setTimeout(() => $('loading').remove(), 600);
gfx.renderer.setAnimationLoop(frame);

// tekshiruv uchun
window.__game = { scene, camera, world, tanks, renderer: gfx.renderer, get me() { return me; } };
