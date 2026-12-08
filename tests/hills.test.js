import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateTrack, SLIDE_CUTOVER } from '../src/track.js';
import { Sim, DT } from '../src/sim.js';
import { HILLS_CUTOVER, HILLY_BIOMES } from '../src/terrain.js';

const snap = JSON.parse(fs.readFileSync(new URL('./fixtures/past-days.json', import.meta.url)));
const dayAfter = (i) => new Date(Date.parse(HILLS_CUTOVER + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10);

test('no hills on any day before the cutover, or on flat biomes', () => {
  for (const day of Object.keys(snap)) assert.equal(generateTrack(day).terrain, null, day);
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) assert.equal(generateTrack(day).terrain, null, day);
  for (let i = 0; i < 40; i++) {
    const t = generateTrack(dayAfter(i));
    // slide days (big mountain maps) have hills on every biome; older new-style days only on the hilly ones
    assert.equal(!!t.terrain, t.dayKey >= SLIDE_CUTOVER || !!HILLY_BIOMES[t.biome], `${t.dayKey} ${t.biome}`);
  }
});

test('hills: closed loop, flat start, grade limit, deterministic, ground matches the road', () => {
  let hilly = 0;
  for (let i = 0; i < 40 && hilly < 8; i++) {
    const day = dayAfter(i);
    const t = generateTrack(day);
    if (!t.terrain) continue;
    hilly++;
    const a = generateTrack(day).terrain;
    assert.deepEqual(Array.from(a.elev), Array.from(t.terrain.elev));
    const { elev, grade, cfg } = t.terrain;
    for (let k = -14; k <= 14; k++) assert.ok(Math.abs(elev[(k + t.n) % t.n] - elev[0]) < 0.01, `${day} start area is level`);
    assert.ok(Math.min(...elev) >= 0 && Math.min(...elev) < 1e-3, 'road sits at or above the outer ground');
    let range = 0;
    for (let k = 0; k < t.n; k++) {
      assert.ok(Math.abs(grade[k]) <= cfg.grade + 1e-4, `${day} grade ${grade[k]}`);
      range = Math.max(range, Math.abs(elev[k]));
    }
    assert.ok(range > 8, `${day} has real hills (range ${range})`);
    // the 3D ground under the road is the road height (within a pixel or so)
    for (let k = 0; k < t.n; k += 23) {
      const h = t.terrain.heightAt(t.xs[k], t.ys[k]);
      assert.ok(Math.abs(h - elev[k]) < 2.5, `${day} ground ${h} vs road ${elev[k]} at ${k}`);
    }
    // land beyond the map is flat
    assert.equal(t.terrain.heightAt(1e6, 1e6), 0);
  }
  assert.ok(hilly >= 4);
});

function run(track, ticks) {
  const sim = new Sim(track, 3);
  for (let i = 0; i < ticks; i++) {
    sim.step({ throttle: true, brake: false, left: false, right: false, handbrake: false });
    sim.events.length = 0;
  }
  return sim;
}

test('slopes change the driving, deterministically, and only on hilly tracks', () => {
  let t = null;
  for (let i = 0; i < 40 && !t; i++) {
    const c = generateTrack(dayAfter(i));
    if (c.terrain) t = c;
  }
  const a = run(t, 900);
  const b = run(t, 900);
  assert.equal(a.car.x, b.car.x);
  assert.equal(a.car.vx, b.car.vx);
  const flat = { ...t, terrain: null };
  const f = run(flat, 900);
  assert.ok(Number.isFinite(a.car.x) && Number.isFinite(a.car.vx));
  assert.notEqual(a.car.x, f.car.x, 'hills must change the run');
  // a car sitting still on the (level) start grid does not creep
  const s = new Sim(t, 3);
  for (let i = 0; i < 240; i++) s.step({ throttle: false, brake: false, left: false, right: false, handbrake: false });
  assert.ok(Math.hypot(s.car.vx, s.car.vy) < 0.01);
});

test('downhill is faster than uphill', () => {
  // a straight, synthetic test: put a car on a steep stretch of a hilly track and coast
  let t = null;
  for (let i = 0; i < 60 && !t; i++) {
    const c = generateTrack(dayAfter(i));
    if (c.terrain) t = c;
  }
  const g = t.terrain.grade;
  let up = 0, down = 0;
  for (let k = 0; k < t.n; k++) { if (g[k] > g[up]) up = k; if (g[k] < g[down]) down = k; }
  const speedAfter = (k) => {
    const s = new Sim(t, 3);
    const c = s.car;
    c.x = t.xs[k]; c.y = t.ys[k]; c.a = t.ang[k]; c.vx = Math.cos(c.a) * 300; c.vy = Math.sin(c.a) * 300; s.idx = k; s.lastP = k; s.prog = k;
    for (let i = 0; i < 30; i++) s.step({ throttle: false, brake: false, left: false, right: false, handbrake: false });
    return Math.hypot(c.vx, c.vy);
  };
  assert.ok(speedAfter(down) > speedAfter(up) + 5, `down ${speedAfter(down)} up ${speedAfter(up)}`);
});
