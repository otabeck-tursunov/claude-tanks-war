// Brauzersiz tekshiruv: ikkala xaritada botlar bir vaqtning o'zida bir necha daqiqa jang qiladi
import assert from 'node:assert/strict';
import { Game } from '../server/game.js';
import { mulberry32, useMap, MAP_LIST } from '../shared/map.js';
import { TICK, MAP_HALF } from '../shared/constants.js';

const rooms = MAP_LIST.map((m, i) => {
  const game = new Game({ rng: mulberry32(7 + i), map: m.id });
  return { id: m.id, game, human: game.addPlayer('Sinov', 'warrior'), stats: {}, ends: 0 };
});
const start = performance.now();
const ticks = Math.round(15 * 60 / TICK);
for (let i = 0; i < ticks; i++) {
  for (const r of rooms) {
    const { game, human, stats } = r;
    useMap(r.id);
    game.pushInput(human.id, { seq: i, th: 1, st: i % 200 < 40 ? 1 : 0, ay: 0, ap: 0, fi: 1 });
    game.tick(TICK);
    for (const e of game.events) {
      stats[e.e] = (stats[e.e] || 0) + 1;
      if (e.e === 'end') r.ends++;
    }
    game.events.length = 0;
    for (const t of game.tanks.values()) {
      for (const v of Object.values(t.state)) assert.ok(Number.isFinite(v), `${r.id}: holatda NaN`);
      assert.ok(Math.abs(t.state.x) <= MAP_HALF && Math.abs(t.state.z) <= MAP_HALF);
    }
  }
}
const ms = performance.now() - start;
for (const r of rooms) {
  console.log(`[${r.id}] hodisalar:`, r.stats, `tank: ${r.game.tanks.size}, jang tugadi: ${r.ends}`);
  console.log(r.game.roster().map((t) => `  ${t.name} ${t.cls} ${t.k}/${t.d} ${t.dmg}`).join('\n'));
  assert.equal(r.game.mapId, r.id);
  assert.equal(r.game.tanks.size, 8);
  assert.ok(r.stats.shot > 100 && r.stats.kill > 5 && r.stats.dmg > 20, `${r.id}: botlar yetarli jang qilmadi`);
  assert.ok(r.ends >= 1, `${r.id}: jang tugamadi`);
}
console.log(`o'rtacha tick (ikki xona): ${(ms / ticks).toFixed(3)} ms`);
console.log('OK');
