// Sensorli boshqaruv: chap barmoq - harakat, o'ng barmoq - nishon, tugmalar - o't, zoom, nitro
const $ = (id) => document.getElementById(id);
const STICK_R = 54;
const DEAD = 0.34;
const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* ko'rsatkich allaqachon tugagan */ } };

export function createTouch({ keys, mouse, look, pause }) {
  const root = $('touch');
  const zone = $('stickZone'), stick = $('stick'), knob = stick.firstElementChild;
  const lookZone = $('look');
  let stickId = null, origin = { x: 0, y: 0 };
  const fireHolds = new Set();

  const setKey = (code, on) => { if (on) keys.add(code); else keys.delete(code); };
  const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* qo'llab-quvvatlanmaydi */ } };

  // ---- harakat joystigi (tegilgan joyda paydo bo'ladi) ----
  function homeStick() {
    const r = zone.getBoundingClientRect();
    origin = { x: r.left + Math.min(110, r.width * 0.45), y: r.bottom - Math.min(100, r.height * 0.4) };
    place(origin.x, origin.y);
    knob.style.transform = '';
  }
  function place(x, y) { stick.style.transform = `translate(${x - STICK_R * 1.35}px, ${y - STICK_R * 1.35}px)`; }
  function setDir(x, y) {
    setKey('KeyW', y < -DEAD);
    setKey('KeyS', y > DEAD);
    setKey('KeyA', x < -DEAD);
    setKey('KeyD', x > DEAD);
  }
  function moveStick(e) {
    let dx = e.clientX - origin.x, dy = e.clientY - origin.y;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    setDir(dx / STICK_R, dy / STICK_R);
  }
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    e.preventDefault();
    stickId = e.pointerId;
    capture(zone, e);
    origin = { x: e.clientX, y: e.clientY };
    place(origin.x, origin.y);
    stick.classList.add('on');
    moveStick(e);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    setDir(0, 0);
    stick.classList.remove('on');
    homeStick();
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, endStick);

  // ---- nishonga olish: ekranni sudrash; qisqa tegish - bitta o'q ----
  let lookId = null, last = null, moved = 0, t0 = 0;
  lookZone.addEventListener('pointerdown', (e) => {
    if (lookId !== null) return;
    e.preventDefault();
    lookId = e.pointerId;
    capture(lookZone, e);
    last = { x: e.clientX, y: e.clientY };
    moved = 0;
    t0 = e.timeStamp;
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    moved += Math.abs(dx) + Math.abs(dy);
    look(dx, dy);
  });
  const endLook = (e) => {
    if (e.pointerId !== lookId) return;
    lookId = null;
    if (e.type === 'pointerup' && moved < 10 && e.timeStamp - t0 < 260) {
      fireHolds.add('tap');
      mouse.fire = true;
      buzz(10);
      setTimeout(() => { fireHolds.delete('tap'); mouse.fire = fireHolds.size > 0; }, 140);
    }
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) lookZone.addEventListener(ev, endLook);

  // ---- tugmalar ----
  function hold(el, down, up) {
    let active = null;
    el.addEventListener('pointerdown', (e) => {
      if (active !== null) return;
      e.preventDefault();
      active = e.pointerId;
      capture(el, e);
      el.classList.add('down');
      down();
    });
    const end = (e) => {
      if (e.pointerId !== active) return;
      active = null;
      el.classList.remove('down');
      up();
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, end);
  }
  for (const id of ['tFire', 'tFireL']) {
    hold($(id), () => { fireHolds.add(id); mouse.fire = true; buzz(12); }, () => { fireHolds.delete(id); mouse.fire = fireHolds.size > 0; });
  }
  hold($('tNitro'), () => keys.add('ShiftLeft'), () => keys.delete('ShiftLeft'));
  hold($('tZoom'), () => { mouse.zoom = !mouse.zoom; $('tZoom').classList.toggle('on', mouse.zoom); }, () => {});
  hold($('tBoard'), () => { setKey('Tab', !keys.has('Tab')); $('tBoard').classList.toggle('on', keys.has('Tab')); }, () => {});
  hold($('tPause'), () => pause(), () => {});

  homeStick();
  addEventListener('resize', () => { if (stickId === null) homeStick(); });

  return {
    setVisible(on) {
      root.classList.toggle('hidden', !on);
      if (!on) {
        stickId = lookId = null;
        setDir(0, 0);
        stick.classList.remove('on');
        fireHolds.clear();
        mouse.fire = mouse.zoom = false;
        keys.delete('Tab');
        keys.delete('ShiftLeft');
        for (const id of ['tZoom', 'tBoard']) $(id).classList.remove('on');
      } else homeStick();
    },
  };
}
