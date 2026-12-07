import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTrack, minTurnRadius, roadWidthFor, SLIDE_CUTOVER, SLIDE_TRACK_WIDTH, TRACK_WIDTH, WIDE_TRACK_WIDTH, WIDE_CUTOVER } from '../src/track.js';

const day = (i) => new Date(Date.UTC(2026, 11, 4 + i)).toISOString().slice(0, 10);

test('days before the cutover keep the original width', () => {
  for (const d of ['2026-11-20', '2026-12-01', '2026-12-02', '2026-12-03']) {
    assert.equal(generateTrack(d).width, TRACK_WIDTH, d);
  }
  assert.equal(roadWidthFor('2026-12-03', true), TRACK_WIDTH);
});

test('days from the cutover are wider', () => {
  assert.equal(WIDE_CUTOVER, '2026-12-04');
  for (let i = 0; i < 30; i++) {
    const t = generateTrack(day(i));
    const w = day(i) >= SLIDE_CUTOVER ? SLIDE_TRACK_WIDTH : WIDE_TRACK_WIDTH;
    assert.equal(t.width, w);
    assert.equal(t.halfWidth, w / 2);
  }
});

test('wide tracks never pinch or run into themselves', () => {
  for (let i = 0; i < 120; i++) {
    const t = generateTrack(day(i));
    // corners wide enough that the inside edge of the road does not fold over
    assert.ok(minTurnRadius(t.xs, t.ys) >= t.halfWidth + 40, `${day(i)} corner radius ${minTurnRadius(t.xs, t.ys).toFixed(0)}`);
    // far-apart parts of the loop keep a clear gap between their road edges
    let min = Infinity;
    const gapIdx = Math.ceil((t.width * 3) / t.spacing);
    for (let a = 0; a < t.n; a += 3) {
      for (let b = a + gapIdx; b < t.n; b += 3) {
        if (t.n - (b - a) < gapIdx) continue;
        min = Math.min(min, Math.hypot(t.xs[a] - t.xs[b], t.ys[a] - t.ys[b]));
      }
    }
    assert.ok(min > t.width + 2 * 14 + 60, `${day(i)} loop gap ${min.toFixed(0)}`);
  }
});
