import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyRun } from '../src/verify.js';
import { unpackSamples } from '../src/ghost.js';
import { generateTrack } from '../src/track.js';

const real = JSON.parse(readFileSync(new URL('./fixtures/real-runs-2026-12-13.json', import.meta.url), 'utf8'));
const forged = JSON.parse(readFileSync(new URL('./fixtures/forged-run-2026-12-13.json', import.meta.url), 'utf8'));

test('real runs from 13 Dec replay to exactly their recorded time', () => {
  for (const r of real) {
    const v = verifyRun('2026-12-13', r.inputs, r.timeMs);
    assert.equal(v.ok, true, v.reason);
    assert.equal(v.timeMs, r.timeMs);
    assert.equal(v.laps.length, 1);
    assert.equal(v.laps[0], r.timeMs);
  }
});

test('the ghost the server builds starts on the start line', () => {
  const v = verifyRun('2026-12-13', real[0].inputs, real[0].timeMs);
  const g = unpackSamples(v.ghost);
  const T = generateTrack('2026-12-13');
  assert.ok(Math.hypot(g[0] / 5 - T.xs[T.startIdx], g[1] / 5 - T.ys[T.startIdx]) < 0.5);
});

test('a forged run (the 13 Dec cheat) is rejected', () => {
  const v = verifyRun('2026-12-13', forged.inputs, forged.timeMs);
  assert.equal(v.ok, false);
});

test('a real run is rejected on a different day, and a wrong claimed time is rejected', () => {
  assert.equal(verifyRun('2026-12-14', real[0].inputs, real[0].timeMs).ok, false);
  assert.equal(verifyRun('2026-12-13', real[0].inputs, real[0].timeMs - 5000).ok, false);
});

test('garbage input is rejected', () => {
  assert.equal(verifyRun('2026-12-13', '', 50000).ok, false);
  assert.equal(verifyRun('not-a-day', real[0].inputs, 50000).ok, false);
  assert.equal(verifyRun('2026-12-13', 'AAAA', 50000).ok, false);
});

test('start lines are the same on every engine: tracks from 14 Dec use a rounded, tie-safe start', () => {
  // values recorded from Chromium; Node must agree (a mismatch here is what broke replay checking)
  const expect = { '2026-12-12': [1948.178, -813.485], '2026-12-13': [-327.713, 780.615] };
  for (const [d, [x, y]] of Object.entries(expect)) {
    const T = generateTrack(d);
    assert.ok(Math.hypot(T.xs[T.startIdx] - x, T.ys[T.startIdx] - y) < 0.01, d);
  }
});
