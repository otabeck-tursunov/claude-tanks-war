// Foydalanuvchi sozlamalari: brauzerda saqlanadi, o'zgarganda obunachilarga xabar beradi
import { CLASSES } from '/shared/constants.js';
import { isMap } from '/shared/map.js';

const KEY = 'tanklar-jangi:settings:v1';
export const QUALITIES = ['low', 'medium', 'high'];
// telefon va planshet: asosiy ko'rsatkich barmoq
export const isTouch = location.search.includes('touch') || matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && !matchMedia('(pointer: fine)').matches);
export const DEFAULTS = {
  name: '', cls: 'warrior', team: 'auto', map: 'valley', quality: isTouch ? 'low' : 'high', volume: 0.8, sens: 1, shake: true, fps: true,
};

const storage = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* saqlash imkoni yo'q */ } },
};

function sanitize(s) {
  const num = (v, a, b, d) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
  return {
    name: typeof s.name === 'string' ? s.name.replace(/[<>\u0000-\u001f]/g, '').slice(0, 16) : '',
    cls: Object.hasOwn(CLASSES, s.cls) ? s.cls : DEFAULTS.cls,
    map: isMap(s.map) ? s.map : DEFAULTS.map,
    team: ['auto', '0', '1'].includes(String(s.team)) ? String(s.team) : 'auto',
    quality: QUALITIES.includes(s.quality) ? s.quality : DEFAULTS.quality,
    volume: num(s.volume, 0, 1, DEFAULTS.volume),
    sens: num(s.sens, 0.3, 2.5, 1),
    shake: s.shake !== false,
    fps: s.fps !== false,
  };
}

function load() {
  let saved = {};
  try { saved = JSON.parse(storage.get(KEY) || '{}') || {}; } catch { /* buzilgan yozuv */ }
  // eski versiyadagi alohida kalitlar
  const legacy = { name: storage.get('name'), cls: storage.get('cls'), quality: storage.get('quality') };
  for (const [k, v] of Object.entries(legacy)) if (v && saved[k] === undefined) saved[k] = v;
  return sanitize({ ...DEFAULTS, ...saved });
}

export const settings = load();
const listeners = new Set();

export function setSetting(key, value) {
  Object.assign(settings, sanitize({ ...settings, [key]: value }));
  storage.set(KEY, JSON.stringify(settings));
  for (const fn of listeners) fn(key, settings[key]);
}

export function resetSettings() {
  for (const k of ['quality', 'volume', 'sens', 'shake', 'fps']) setSetting(k, DEFAULTS[k]);
}

export function onSetting(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
