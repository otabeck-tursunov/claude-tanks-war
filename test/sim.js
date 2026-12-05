// Brauzersiz tekshiruv: botlar bir necha daqiqa jang qiladi
import assert from 'node:assert/strict';
import { Game } from '../server/game.js';
import { mulberry32 } from '../shared/map.js';
import { TICK, MAP_HALF } from '../shared/constants.js';

const game = new Game({ rng: mulberry32(7) });
const human = game.addPlayer('Sinov', 'warrior');
const stats = {};
let ends = 0;
const start = performance.now();
const ticks = Math.round(15 * 60 / TICK);
for (let i = 0; i < ticks; i++) {
  game.pushInput(human.id, { seq: i, th: 1, st: i % 200 < 40 ? 1 : 0, ay: 0, ap: 0, fi: 1 });
  game.tick(TICK);
  for (const e of game.events) {
    stats[e.e] = (stats[e.e] || 0) + 1;
    if (e.e === 'end') { ends++; console.log('o\'yin tugadi, hisob', game.score.map(Math.floor), 'vaqt qoldi', Math.round(game.timeLeft)); }
  }
  game.events.length = 0;
  for (const t of game.tanks.values()) {
    for (const v of Object.values(t.state)) assert.ok(Number.isFinite(v), 'holatda NaN');
    assert.ok(Math.abs(t.state.x) <= MAP_HALF && Math.abs(t.state.z) <= MAP_HALF);
  }
}
const ms = performance.now() - start;
console.log('hodisalar:', stats);
console.log(`tank soni: ${game.tanks.size}, o'rtacha tick: ${(ms / ticks).toFixed(3)} ms`);
console.log(game.roster().map((r) => `${r.name} ${r.cls} ${r.k}/${r.d} ${r.dmg}`).join('\n'));
assert.equal(game.tanks.size, 8);
assert.ok(stats.shot > 100 && stats.kill > 5 && stats.dmg > 20, 'botlar yetarli jang qilmadi');
assert.ok(ends >= 1);
console.log('OK');
