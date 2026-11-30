import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { generateTrack } from '../src/track.js';
import { dayConfig, CUTOVER_DAY, BIOME_IDS } from '../src/biomes.js';

const snap = JSON.parse(fs.readFileSync(new URL('./fixtures/past-days.json', import.meta.url)));
const r3 = (v) => +(+v).toFixed(3);
const hashOf = (t) =>
  createHash('sha1').update(JSON.stringify([t.name, t.dir, t.n, t.spacing, Array.from(t.xs, r3), Array.from(t.ys, r3),
    t.scenery.trees.map((s) => [s.x, s.z, s.s, s.kind].map(r3)), Array.from(t.scenery.solids.x, r3)])).digest('hex');

test('past days never change (forest, 3 laps, same road and trees)', () => {
  for (const [day, exp] of Object.entries(snap)) {
    const t = generateTrack(day);
    assert.equal(hashOf(t), exp.hash, day);
    assert.equal(t.laps, 3);
    assert.equal(t.biome, 'forest');
  }
});

test('new days: deterministic, 1-3 laps, every biome appears', () => {
  const seen = new Set();
  const laps = new Set();
  for (let i = 0; i < 60; i++) {
    const day = new Date(Date.parse(CUTOVER_DAY + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10);
    assert.deepEqual(dayConfig(day), dayConfig(day));
    const t = generateTrack(day);
    assert.ok(t.laps >= 1 && t.laps <= 3);
    assert.ok(t.scenery.solids.n > 0);
    seen.add(t.biome);
    laps.add(t.laps);
  }
  assert.equal(seen.size, BIOME_IDS.length);
  assert.deepEqual([...laps].sort(), [1, 2, 3]);
});
