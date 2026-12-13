import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
const { LocalBackend } = await import('../src/backend.js');

test('a time set before signing in is offered for posting once, and again only if beaten', async () => {
  const b = new LocalBackend();
  const day = '2026-12-13';
  assert.equal(await b.pendingUpload(day, 'u1'), null);
  await b.submitRun({ day, name: 'x', timeMs: 80000, ghost: 'g', inputs: 'i', laps: [80000], boosts: 2 });
  const p = await b.pendingUpload(day, 'u1');
  assert.equal(p.timeMs, 80000);
  assert.deepEqual(p.laps, [80000]);
  assert.equal(p.boosts, 2);
  b.markUploaded(day, 'u1', 80000);
  assert.equal(await b.pendingUpload(day, 'u1'), null); // already posted: no repeat on the next sign-in
  assert.ok(await b.pendingUpload(day, 'u2')); // a different account on the same device is still pending
  await b.submitRun({ day, name: 'x', timeMs: 75000, ghost: 'g2', inputs: 'i2', laps: [75000], boosts: 0 });
  assert.equal((await b.pendingUpload(day, 'u1')).timeMs, 75000); // a faster time since then is posted
});
