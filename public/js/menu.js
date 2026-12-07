// Bosh menyu: yorliqlar, garaj, sozlamalar, server holati va 3D aylanuvchi platforma
import * as THREE from 'three';
import { CLASSES, CLASS_KEYS, lerp, clamp } from '/shared/constants.js';
import { heightAt, MAP_LIST } from '/shared/map.js';
import { buildTank } from './tankModel.js';
import { makeCanvas, texture } from './textures.js';
import { settings, setSetting, resetSettings, onSetting, QUALITIES, isTouch } from './settings.js';

const $ = (id) => document.getElementById(id);
const STAGE = { x: -128, z: 5 };
const RING = { auto: 0xffcb52, 0: 0xff5a46, 1: 0x4aa8ff };
const QUALITY_LABEL = { low: 'Past', medium: "O'rta", high: 'Yuqori' };
const rand = (a, b) => a + Math.random() * (b - a);

// menyu uchun qo'shimcha ma'lumotlar (o'yin hisobiga ta'sir qilmaydi)
const INFO = {
  scout: {
    desc: "Tez va chaqqon: yon tomondan hujum qilib, markazni birinchi bo'lib egallaydi.",
    pros: ['Eng yuqori tezlik', "Tez o'qlaydi"], cons: ['Yupqa zirh', 'Zarbasi kuchsiz'], diff: 'Qiyin',
  },
  warrior: {
    desc: "Har qanday vaziyatda ishonchli tanlov: zirh, tezlik va zarba muvozanati.",
    pros: ['Muvozanatli', 'Mustahkam zirh'], cons: ['Hech bir jihatdan eng yaxshi emas'], diff: "O'rtacha",
  },
  destroyer: {
    desc: "Uzoqdan yakka zarba beruvchi ovchi: past siluet va pishiq old zirh, ammo minorasi sekin.",
    pros: ['Eng katta zarar', "Uzoq masofadan o'q"], cons: ['Minorasi sekin burilishi', "Yon va orqadan himoyasiz"], diff: 'Qiyin',
  },
  titan: {
    desc: "Sekin, ammo to'xtatib bo'lmas: bitta zarba bilan yengil tankni yo'q qiladi.",
    pros: ['Eng katta zarba', 'Eng baquvvat zirh'], cons: ['Sekin burilish', "Uzoq o'qlash"], diff: 'Oson',
  },
};
// bir daqiqada tinmay o't ochilganda yetkaziladigan zarar
const dpm = (c) => Math.round((c.damage * 60) / c.reload);
const STATS = [
  ['Zirh', (c) => c.hp / 1700, (c) => `${c.hp}`],
  ['Tezlik', (c) => c.maxSpeed / 17, (c) => `${Math.round(c.maxSpeed * 3.6)} km/s`],
  ['Zarba', (c) => c.damage / 640, (c) => `${c.damage}`],
  ["O'qlash", (c) => 2.2 / c.reload, (c) => `${c.reload.toFixed(1)} s`],
  ['Burilish', (c) => c.turn / 1.75, (c) => `${c.turn.toFixed(2)}`],
  ['Zarar/daq.', (c) => dpm(c) / 6500, (c) => `${dpm(c)}`],
];
const TOUCH_KEYS = [
  [['Chap barmoq'], 'harakat (joystick)'], [["O'ng barmoq"], 'nishonga olish'], [['Qisqa tegish'], "bitta o't"],
  [["O'T"], "o't ochish (ushlab turing)"], [['ZOOM'], "mo'ljal"], [['NITRO'], 'tezlashish'],
  [['Pastdagi tugmalar'], "snaryad, tutun, ta'mir, aviazarba"], [['☰'], 'jang jadvali'], [['❚❚'], 'pauza'],
];
const KEYS = [
  [['W', 'A', 'S', 'D'], 'harakat'], [['Sichqoncha'], 'nishon'], [['Chap tugma'], "o't ochish"],
  [["O'ng tugma"], "mo'ljal (zoom)"], [['G\'ildirak'], 'kamera masofasi'], [['Shift'], 'nitro'],
  [['Space'], 'tormoz'], [['1', '2'], 'snaryad turi'], [['E'], 'tutun pardasi'],
  [['R'], "ta'mirlash"], [['F'], 'aviazarba'], [['Tab'], 'jang jadvali'],
  [['Enter'], 'chat'], [['M'], "tovushni o'chirish"], [['Esc'], 'pauza'],
];

let audio = null;

// ---------- umumiy boshqaruv elementlari ----------
function seg(options, current, onPick) {
  const el = document.createElement('div');
  el.className = 'seg';
  for (const [value, label, cls] of options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.classList.add(cls);
    b.classList.toggle('on', String(value) === String(current));
    b.onclick = () => {
      for (const x of el.children) x.classList.toggle('on', x === b);
      onPick(value);
    };
    el.append(b);
  }
  return el;
}

function setRow(label, control, note) {
  const row = document.createElement('div');
  row.className = 'set';
  const l = document.createElement('div');
  l.innerHTML = '<b></b><small></small>';
  l.firstChild.textContent = label;
  l.lastChild.textContent = note || '';
  row.append(l, control);
  return row;
}

function slider(key, min, max, step, format) {
  const wrap = document.createElement('div');
  wrap.className = 'slide';
  const input = document.createElement('input');
  input.type = 'range';
  Object.assign(input, { min, max, step, value: settings[key] });
  const out = document.createElement('output');
  const paint = () => {
    out.textContent = format(Number(input.value));
    input.style.setProperty('--p', `${((input.value - min) / (max - min)) * 100}%`);
  };
  input.oninput = () => { setSetting(key, Number(input.value)); paint(); };
  input.onchange = () => audio?.play('ui');
  paint();
  wrap.append(input, out);
  return wrap;
}

function toggle(key) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sw';
  b.setAttribute('role', 'switch');
  const paint = () => { b.classList.toggle('on', settings[key]); b.setAttribute('aria-checked', settings[key]); };
  b.onclick = () => { setSetting(key, !settings[key]); paint(); };
  b.innerHTML = '<i></i>';
  paint();
  return b;
}

// menyuda ham, jang paytidagi pauzada ham ishlatiladi
export function buildSettingsPanel(box) {
  box.textContent = '';
  box.append(
    setRow('Grafika sifati', seg(QUALITIES.map((q) => [q, QUALITY_LABEL[q]]), settings.quality, (v) => setSetting('quality', v)), 'Past qurilmalarda tezlikni oshiradi'),
    setRow('Umumiy ovoz', slider('volume', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`)),
    setRow('Sichqoncha sezgirligi', slider('sens', 0.3, 2.5, 0.1, (v) => `${v.toFixed(1)}×`)),
    setRow('Kamera tebranishi', toggle('shake'), "Portlash va o'q otishdagi silkinish"),
    setRow('FPS va ping', toggle('fps'), "Jang paytida o'ng pastda ko'rsatiladi"),
  );
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'ghost';
  reset.textContent = 'Standart holatga qaytarish';
  reset.onclick = () => { resetSettings(); buildSettingsPanel(box); audio?.play('ui'); };
  box.append(reset);
}

// ---------- menyu ----------
export function createMenu({ scene, camera, effects, sound, onPlay, onFov, onMap }) {
  audio = sound;
  const root = $('menu');
  let visible = false, busy = false, tab = 'play';
  let tank = null, spawnT = 1, rot = -0.75, vel = 0, idle = 0, dragging = false, lastMove = 0, lastX = 0;
  const par = { x: 0, y: 0, tx: 0, ty: 0 };

  // --- 3D sahna: aylanuvchi platforma ---
  let y0 = heightAt(STAGE.x, STAGE.z);
  const stage = new THREE.Group();
  stage.position.set(STAGE.x, y0, STAGE.z);
  const R = 6.4;
  const [dc, g] = makeCanvas(512);
  g.fillStyle = '#1b232a';
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  g.strokeStyle = '#33404a';
  g.lineWidth = 2;
  for (const r of [196, 150, 104, 58]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
  for (let i = 0; i < 72; i++) {
    g.rotate(Math.PI / 36);
    g.fillStyle = i % 6 === 0 ? '#caa24a' : '#5a666e';
    g.fillRect(-1.5, -238, 3, i % 6 === 0 ? 24 : 11);
  }
  const top = new THREE.MeshStandardMaterial({ map: texture(dc, { repeat: false }), metalness: 0.55, roughness: 0.5 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b343b, metalness: 0.85, roughness: 0.4 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 0.4, 0.5, 72), [metal, top, metal]);
  plate.position.y = 0.25;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 1.4, R + 1.9, 0.35, 72), new THREE.MeshStandardMaterial({ color: 0x181e23, metalness: 0.5, roughness: 0.7 }));
  base.position.y = 0.05;
  const ringMat = new THREE.MeshBasicMaterial({ color: RING.auto });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R - 0.3, 0.07, 8, 120), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.52;
  const light = new THREE.PointLight(RING.auto, 90, 0, 2);
  light.position.set(5, 3.6, 2);
  stage.add(plate, base, ring, light);

  const teamOf = () => (settings.team === '1' ? 1 : 0);
  function paintTeam() {
    const col = RING[settings.team] ?? RING.auto;
    ringMat.color.setHex(col).multiplyScalar(2.4);
    light.color.setHex(col);
  }
  function buildShowTank(animate) {
    if (tank) { stage.remove(tank.root); tank.dispose(); }
    tank = buildTank(settings.cls, teamOf(), 7);
    tank.root.position.y = 0.5;
    stage.add(tank.root);
    if (animate) spawnT = 0;
  }

  // sudrab aylantirish
  const canvas = $('view');
  canvas.addEventListener('pointerdown', (e) => {
    if (!visible) return;
    dragging = true;
    idle = 0;
    lastMove = e.timeStamp;
    lastX = e.clientX;
    canvas.setPointerCapture?.(e.pointerId);
    root.classList.add('grab');
  });
  addEventListener('pointermove', (e) => {
    par.tx = (e.clientX / innerWidth - 0.5) * 2;
    par.ty = (e.clientY / innerHeight - 0.5) * 2;
    if (!dragging) return;
    const d = (e.clientX - lastX) * 0.009;
    lastX = e.clientX;
    rot += d;
    vel = clamp(d / Math.max(0.008, (e.timeStamp - lastMove) / 1000), -9, 9);
    lastMove = e.timeStamp;
    idle = 0;
  });
  const release = () => { dragging = false; root.classList.remove('grab'); };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);

  // --- yorliqlar ---
  function setTab(name) {
    tab = name;
    for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === name);
    for (const p of root.querySelectorAll('.page')) p.classList.toggle('on', p.dataset.page === name);
  }
  for (const b of $('tabs').children) b.onclick = () => { setTab(b.dataset.tab); sound.play('ui'); };

  // --- jang tabi ---
  const teamSeg = seg([['auto', 'Avto'], ['0', 'Qizil', 't0'], ['1', "Ko'k", 't1']], settings.team, (v) => {
    setSetting('team', v);
    paintTeam();
    buildShowTank(false);
  });
  $('teamBox').append(teamSeg);
  // --- xarita tanlash ---
  const nameOf = (id) => MAP_LIST.find((m) => m.id === id)?.name ?? '';
  const paintMap = () => {
    $('mapDesc').textContent = MAP_LIST.find((m) => m.id === settings.map)?.desc ?? '';
    $('brandMap').textContent = nameOf(settings.map);
  };
  const mapSeg = seg(MAP_LIST.map((m) => [m.id, m.name, `m-${m.id}`]), settings.map, async (id) => {
    if (id === settings.map) return;
    setSetting('map', id);
    $('mapDesc').textContent = 'Xarita yuklanmoqda…';
    sound.play('ui');
    await new Promise((r) => setTimeout(r, 40));
    onMap(id);
    y0 = heightAt(STAGE.x, STAGE.z);
    stage.position.y = y0;
    paintMap();
    paintStatus();
  });
  $('mapPick').append(mapSeg);
  paintMap();
  $('name').value = settings.name;
  $('name').oninput = (e) => setSetting('name', e.target.value.trim());

  function renderPick() {
    const c = CLASSES[settings.cls];
    $('pick').innerHTML = `
      <button type="button" class="arr" data-d="-1" aria-label="Oldingi tank">‹</button>
      <div class="pickBody"><b>${c.name}</b><small>${c.role}</small>
        <div class="chips">${STATS.slice(0, 4).map(([n, , f]) => `<span>${n} <em>${f(c)}</em></span>`).join('')}</div>
      </div>
      <button type="button" class="arr" data-d="1" aria-label="Keyingi tank">›</button>`;
    for (const a of $('pick').querySelectorAll('.arr')) a.onclick = () => cycle(Number(a.dataset.d));
  }
  const cycle = (d) => select(CLASS_KEYS[(CLASS_KEYS.indexOf(settings.cls) + d + CLASS_KEYS.length) % CLASS_KEYS.length]);

  // --- garaj ---
  function renderGarage() {
    const c = CLASSES[settings.cls], info = INFO[settings.cls];
    $('garList').innerHTML = CLASS_KEYS.map((k) => `
      <button type="button" class="gar${k === settings.cls ? ' on' : ''}" data-k="${k}"><b>${CLASSES[k].name}</b><small>${CLASSES[k].role}</small></button>`).join('');
    for (const b of $('garList').children) b.onclick = () => select(b.dataset.k);
    $('garInfo').innerHTML = `
      <p class="desc">${info.desc}</p>
      <div class="stats">${STATS.map(([n, ratio, f]) => `
        <div class="st"><span>${n}</span><i><u style="width:${Math.round(clamp(ratio(c), 0.05, 1) * 100)}%"></u></i><em>${f(c)}</em></div>`).join('')}
      </div>
      <div class="chips big"><span>Sekundiga zarar <em>${Math.round(c.damage / c.reload)}</em></span><span>Murakkablik <em>${info.diff}</em></span></div>
      <div class="pc"><ul class="pro">${info.pros.map((t) => `<li>${t}</li>`).join('')}</ul><ul class="con">${info.cons.map((t) => `<li>${t}</li>`).join('')}</ul></div>`;
  }

  function select(key, silent) {
    if (key === settings.cls && tank) return;
    setSetting('cls', key);
    renderPick();
    renderGarage();
    buildShowTank(true);
    if (!silent) sound.play('clank');
  }

  // --- boshqaruv va sozlamalar ---
  $('keysBox').innerHTML = (isTouch ? TOUCH_KEYS : KEYS).map(([k, d]) => `<div>${k.map((x) => `<kbd>${x}</kbd>`).join('')}<span>${d}</span></div>`).join('');
  buildSettingsPanel($('settingsBox'));

  // --- kirish ---
  $('joinForm').onsubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    const name = $('name').value.trim() || 'Tankchi';
    setSetting('name', name);
    sound.play('deploy');
    onPlay({ name, cls: settings.cls, team: settings.team === 'auto' ? null : Number(settings.team) });
  };

  addEventListener('keydown', (e) => {
    if (!visible || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches?.('input, select')) return;
    if (e.code === 'ArrowLeft') cycle(-1);
    else if (e.code === 'ArrowRight') cycle(1);
    else if (e.code.startsWith('Digit') && CLASS_KEYS[Number(e.code[5]) - 1]) select(CLASS_KEYS[Number(e.code[5]) - 1]);
    else if (e.code === 'Enter' && tab === 'play' && !(e.target instanceof HTMLButtonElement)) $('joinForm').requestSubmit();
  });

  // tovush brauzerda faqat foydalanuvchi harakatidan keyin yoqiladi
  const wake = () => { sound.start(); sound.ambient(0.05); };
  addEventListener('pointerdown', wake, { once: true });
  addEventListener('keydown', wake, { once: true });
  root.addEventListener('mouseover', (e) => {
    const b = e.target.closest?.('button');
    if (b && !b.contains(e.relatedTarget) && sound.ctx) sound.play('hover');
  });

  // --- server holati ---
  const pill = $('srv');
  const setPill = (kind, text) => { pill.className = `pill ${kind}`; pill.lastChild.textContent = text; };
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  let status = null;
  function paintStatus() {
    if (!status) return;
    const s = status.maps?.[settings.map];
    if (!s) return;
    const left = s.state === 'end' ? `Yangi jang ${s.endIn} s dan so'ng` : `Jang davom etmoqda · ${mmss(s.left)}`;
    $('match').innerHTML = `
      <div class="mTitle">Hozirgi jang · ${nameOf(settings.map)}</div>
      <div class="mScore"><b class="c0">${s.score[0]}</b><span>${left}</span><b class="c1">${s.score[1]}</b></div>
      <div class="mInfo"><span>${s.players} / ${s.max} o'yinchi</span><span>${s.bots} bot</span></div>`;
    [...mapSeg.children].forEach((b, i) => {
      const n = status.maps[MAP_LIST[i].id]?.players ?? 0;
      b.dataset.n = n ? `${n}` : '';
    });
  }
  async function poll() {
    if (!visible) return;
    const t0 = performance.now();
    const wait = setTimeout(() => setPill('wait', "Server uyg'onmoqda…"), 1500);
    const abort = new AbortController();
    const kill = setTimeout(() => abort.abort(), 20000);
    try {
      const s = await (await fetch('/api/status', { cache: 'no-store', signal: abort.signal })).json();
      status = s;
      setPill('ok', `Onlayn · ${s.players} o'yinchi · ${Math.round(performance.now() - t0)} ms`);
      paintStatus();
    } catch {
      setPill('off', 'Serverga ulanib bo‘lmadi');
    } finally {
      clearTimeout(wait);
      clearTimeout(kill);
    }
  }
  setInterval(poll, 5000);

  // --- tashqi interfeys ---
  onSetting((k, v) => { if (k === 'cls' && v !== settings.cls) renderPick(); });

  function show() {
    visible = true;
    root.classList.remove('hidden');
    scene.add(stage);
    paintTeam();
    renderPick();
    renderGarage();
    buildShowTank(true);
    camera.fov = 38;
    camera.updateProjectionMatrix();
    onFov();
    poll();
  }
  function hide() {
    visible = false;
    root.classList.add('hidden');
    scene.remove(stage);
    if (tank) { tank.dispose(); tank = null; }
    camera.clearViewOffset();
    camera.fov = 62;
    camera.updateProjectionMatrix();
    onFov();
    sound.ambient(0.015);
  }

  function update(dt, time) {
    if (!visible || !tank) return;
    // aylanish: sudrash, inersiya, so'ng sekin o'zi aylanadi
    if (!dragging) {
      idle += dt;
      rot += (vel + (idle > 2 ? 0.3 * Math.min(1, idle - 2) : 0)) * dt;
      vel *= Math.exp(-3 * dt);
    }
    spawnT = Math.min(1, spawnT + dt / 0.9);
    const e = 1 - (1 - spawnT) ** 3;
    tank.root.rotation.y = rot + (1 - e) ** 2 * 2.6;
    tank.root.scale.setScalar(0.88 + 0.12 * e);
    tank.root.position.y = 0.5 + (1 - e) * 0.5;
    tank.turret.rotation.y = -0.35 + Math.sin(time * 0.4) * 0.5;
    tank.update(dt);
    light.intensity = 90 + Math.sin(time * 1.6) * 8;

    par.x = lerp(par.x, par.tx, Math.min(1, dt * 2.5));
    par.y = lerp(par.y, par.ty, Math.min(1, dt * 2.5));
    const narrow = innerWidth < innerHeight * 1.15;
    const dist = (15 + CLASSES[settings.cls].l * 0.7) * (narrow ? Math.min(2.4, 0.95 / (innerWidth / innerHeight)) : 1);
    const a = -1.75 + par.x * 0.09;
    camera.position.set(STAGE.x + Math.sin(a) * dist, y0 + 3.5 - par.y * 0.5, STAGE.z + Math.cos(a) * dist);
    camera.lookAt(STAGE.x, y0 + 1.7, STAGE.z);
    camera.setViewOffset(innerWidth, innerHeight, narrow ? 0 : -innerWidth * 0.2, narrow ? innerHeight * 0.2 : 0, innerWidth, innerHeight);

    // havoda suzib yuruvchi uchqunlar
    if (Math.random() < dt * 16) {
      effects.fire.add({
        x: STAGE.x + rand(-7, 7), y: y0 + rand(0.8, 3), z: STAGE.z + rand(-7, 7), vy: rand(0.3, 0.9),
        life: rand(2, 3.5), s0: rand(0.12, 0.28), s1: 0.04, a: 0.55, c0: [1, 0.8, 0.45], drag: 0.3, fadeIn: 0.5,
      });
    }
  }

  return {
    pos: STAGE,
    show, hide, update,
    setBusy(b) {
      busy = b;
      const btn = $('playBtn');
      btn.disabled = b;
      btn.firstChild.textContent = b ? 'ULANMOQDA…' : 'JANGGA KIRISH';
    },
    setError(msg) { $('menuError').textContent = msg; },
  };
}
