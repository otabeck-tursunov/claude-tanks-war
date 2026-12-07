// HTTP (statik fayllar) + WebSocket o'yin serveri
import http from 'node:http';
import os from 'node:os';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { WebSocketServer } from 'ws';
import { Game } from './game.js';
import { TICK, MAX_PLAYERS } from '../shared/constants.js';
import { MAP_LIST, isMap, useMap } from '../shared/map.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const MAX_SOCKETS = 64;
const JOIN_TIMEOUT = 15000;
const HEARTBEAT = 25000;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
};
const MOUNTS = [
  ['/shared/', path.join(root, 'shared')],
  ['/vendor/three/', path.join(root, 'node_modules/three/build')],
  ['/vendor/addons/', path.join(root, 'node_modules/three/examples/jsm')],
  ['/', path.join(root, 'public')],
];

const gzip = promisify(zlib.gzip);
const cache = new Map(); // fayl -> {etag, body, packed}

// siqilgan nusxa xotirada saqlanadi; fayl o'zgarsa ETag ham o'zgaradi
async function load(file) {
  const info = await stat(file);
  const etag = `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
  let entry = cache.get(file);
  if (entry?.etag !== etag) {
    const body = await readFile(file);
    entry = { etag, body, packed: await gzip(body) };
    cache.set(file, entry);
  }
  return entry;
}

const server = http.createServer(async (req, res) => {
  try {
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(status()));
    }
    if (url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, players: humanCount() }));
    }
    if (url === '/') url = '/index.html';
    const [prefix, dir] = MOUNTS.find(([p]) => url.startsWith(p));
    const file = path.join(dir, url.slice(prefix.length));
    if (!file.startsWith(dir + path.sep) || !MIME[path.extname(file)]) throw new Error('forbidden');
    const entry = await load(file);
    const headers = {
      'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache', ETag: entry.etag,
      Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    const packed = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (packed) headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    res.end(packed ? entry.packed : entry.body);
  } catch {
    res.writeHead(404);
    res.end('Topilmadi');
  }
});

// har bir xarita uchun alohida jang xonasi
const games = new Map(MAP_LIST.map((m) => [m.id, new Game({ bots: process.env.BOTS !== '0', map: m.id })]));
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
const clients = new Map(); // ws -> {id, tokens, chatAt, alive}

const humanCount = (game) => [...clients.values()].filter((c) => c.id && (!game || c.game === game)).length;
const roomStatus = (game) => ({
  players: humanCount(game), bots: [...game.tanks.values()].filter((t) => t.bot).length, max: MAX_PLAYERS,
  state: game.state, left: Math.max(0, Math.ceil(game.timeLeft)), endIn: Math.ceil(game.endTimer),
  score: game.score.map(Math.floor),
});
const status = () => ({ players: humanCount(), max: MAX_PLAYERS, maps: Object.fromEntries([...games].map(([id, g]) => [id, roomStatus(g)])) });
// faqat matn qabul qilinadi: begona obyekt serverni yiqitmasligi kerak
const clean = (s, n) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n) : '');
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function handle(ws, c, m) {
  if (m.t === 'ping') return send(ws, { t: 'pong', ts: Number(m.ts) || 0 });
  if (!c.id) {
    if (m.t !== 'join') return;
    const game = games.get(isMap(m.map) ? m.map : 'valley');
    if (humanCount(game) >= MAX_PLAYERS) return send(ws, { t: 'full' });
    c.game = game;
    const t = game.addPlayer(clean(m.name, 16) || 'Tankchi', m.cls, false, m.team === 0 || m.team === 1 ? m.team : null);
    c.id = t.id;
    game.balanceBots();
    send(ws, { t: 'welcome', map: game.mapId, id: t.id, destroyed: [...game.world.destroyed], roster: game.roster(), spots: game.powerSpots() });
    return;
  }
  const game = c.game;
  useMap(game.mapId);
  switch (m.t) {
    case 'in': game.pushInput(c.id, m); break;
    case 'ammo': game.setAmmo(c.id, m.a); break;
    case 'class': game.setClass(c.id, m.cls); break;
    case 'ability': game.ability(c.id, m.k, m.x, m.z); break;
    case 'chat': {
      const text = clean(m.text, 100);
      const t = game.tanks.get(c.id);
      if (text && t && Date.now() - c.chatAt > 700) {
        c.chatAt = Date.now();
        game.emit({ e: 'chat', name: t.name, team: t.team, text });
      }
      break;
    }
  }
}

wss.on('connection', (ws) => {
  ws.on('error', () => ws.terminate());
  if (clients.size >= MAX_SOCKETS) return ws.close(1013, 'band');
  const c = { id: 0, tokens: 120, chatAt: 0, alive: true };
  clients.set(ws, c);
  const joinTimer = setTimeout(() => { if (!c.id) ws.terminate(); }, JOIN_TIMEOUT);
  ws.on('pong', () => { c.alive = true; });
  ws.on('message', (raw) => {
    if (--c.tokens < 0) return;
    try {
      const m = JSON.parse(raw);
      if (m && typeof m === 'object') handle(ws, c, m);
    } catch { /* buzuq paket e'tiborsiz qoldiriladi */ }
  });
  ws.on('close', () => {
    clearTimeout(joinTimer);
    if (c.id) c.game.removePlayer(c.id);
    clients.delete(ws);
  });
});

setInterval(() => { for (const c of clients.values()) c.tokens = Math.min(180, c.tokens + 90); }, 1000);

// uzilib qolgan ulanishlarni tozalash va proksi ulanishni yopib qo'ymasligi uchun
setInterval(() => {
  for (const [ws, c] of clients) {
    if (!c.alive) { ws.terminate(); continue; }
    c.alive = false;
    ws.ping();
  }
}, HEARTBEAT);

let last = performance.now(), acc = 0, count = 0;
setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + (now - last) / 1000, 0.25);
  last = now;
  while (acc >= TICK) {
    acc -= TICK;
    count++;
    for (const game of games.values()) {
      useMap(game.mapId);
      game.tick(TICK);
      broadcast(game, count);
    }
  }
}, 8);

function broadcast(game, n) {
  const events = game.events;
  game.events = [];
  const snapDue = n % 2 === 0; // 15 Hz
  const snap = snapDue ? game.snapshot() : null;
  const roster = game.rosterDirty || n % 30 === 0 ? game.roster() : null;
  game.rosterDirty = false;
  for (const [ws, c] of clients) {
    if (!c.id || c.game !== game) continue;
    // sekin aloqada holat paketlari tashlab ketiladi, hodisalar esa yo'qolmaydi
    const congested = ws.bufferedAmount > 64 * 1024;
    if (ws.bufferedAmount > 1e6) { ws.terminate(); continue; }
    if (roster) send(ws, { t: 'roster', list: roster });
    const ev = events.filter((e) => e.to === undefined || e.to === c.id);
    if (ev.length) send(ws, { t: 'ev', list: ev });
    if (snap && !congested) send(ws, { ...snap, me: game.privateState(c.id) });
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const ws of clients.keys()) ws.close(1001, 'server to\'xtadi');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  });
}

server.listen(PORT, () => {
  console.log(`\n  TANKLAR JANGI serveri ishga tushdi`);
  console.log(`  Shu kompyuterda:  http://localhost:${PORT}`);
  if (!process.env.RENDER)
    for (const list of Object.values(os.networkInterfaces()))
      for (const i of list || [])
        if (i.family === 'IPv4' && !i.internal) console.log(`  Mahalliy tarmoqda: http://${i.address}:${PORT}`);
  console.log('');
});
