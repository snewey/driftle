import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KINDS, CATALOG, DEFAULT_LOADOUT, allItems, itemById, cleanLoadout, shopSeedSQL, isFree, BOXES, BOX_ORDER, RARITIES, BOX_COST, DUP_REFUND, boxItems, rollBox, DAILY_REWARDS, DAILY_CYCLE, DAILY_COINS, dailyState } from '../src/catalog.js';

test('item ids are unique and costs are whole numbers >= 0', () => {
  const ids = allItems().map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const i of allItems()) assert.ok(Number.isInteger(i.cost) && i.cost >= 0, i.id);
});

test('default loadout is made of free items of the right kind', () => {
  for (const k of KINDS) {
    const it = itemById(DEFAULT_LOADOUT[k]);
    assert.ok(it && it.kind === k && it.cost === 0, k);
  }
});

test('every kind has at least one free item', () => {
  for (const k of KINDS) assert.ok(CATALOG[k].some(isFree), k);
});

test('cleanLoadout falls back to defaults for junk', () => {
  assert.deepEqual(cleanLoadout(null), DEFAULT_LOADOUT);
  const c = cleanLoadout({ car: 'nope', paint: 'flame_blue', flame: 'flame_blue' });
  assert.equal(c.car, DEFAULT_LOADOUT.car);
  assert.equal(c.paint, DEFAULT_LOADOUT.paint); // wrong kind
  assert.equal(c.flame, DEFAULT_LOADOUT.flame); // the game has no boost flames
});

test('migration seed matches the catalog', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0004_garage_and_coins.sql', import.meta.url), 'utf8');
  const top3 = readFileSync(new URL('../supabase/migrations/0006_top3_rewards.sql', import.meta.url), 'utf8');
  const paints = readFileSync(new URL('../supabase/migrations/0009_more_paints.sql', import.meta.url), 'utf8');
  const boxes = readFileSync(new URL('../supabase/migrations/0012_drift_boxes.sql', import.meta.url), 'utf8');
  for (const i of allItems()) {
    if (i.box || i.kind === 'smoke' || i.kind === 'flag') {
      assert.ok(boxes.includes(`('${i.id}', '${i.kind}', '${i.name.replace(/'/g, "''")}', ${i.cost})`), i.id + ' must be seeded in 0012');
      if (i.box) assert.ok(boxes.includes(`('${i.id}', '${i.rarity}')`), i.id + ' rarity in 0012');
    } else if (i.top3) assert.ok(top3.includes(`'${i.id}'`), i.id + ' must be reward-only in 0006');
    else {
      const row = `('${i.id}', '${i.kind}', '${i.name.replace(/'/g, "''")}', ${i.cost})`;
      assert.ok(sql.includes(row) || paints.includes(row), i.id);
    }
  }
  assert.ok(shopSeedSQL().includes('on conflict'));
});

test('rainbow items are top-3 rewards, not for sale', () => {
  for (const id of ['flame_rainbow', 'glow_rainbow']) {
    const it = itemById(id);
    assert.ok(it.top3 && !isFree(it), id);
  }
  assert.ok(isFree(itemById('flame_orange')));
});

test('one car for everyone: the garage has no car tab and any loadout gets the same car', async () => {
  const { GARAGE_KINDS } = await import('../src/catalog.js');
  assert.ok(!GARAGE_KINDS.includes('car'));
  assert.equal(cleanLoadout({ car: 'car_muscle' }).car, 'car_hatch');
});

test('Drift Box items are never free or buyable, and every rarity has items', () => {
  for (const it of boxItems()) {
    assert.equal(it.cost, BOX_COST, it.id);
    assert.ok(!isFree(it), it.id);
    assert.ok(RARITIES.includes(it.rarity), it.id);
  }
  for (const r of RARITIES) assert.ok(boxItems().some((i) => i.rarity === r), r);
});

test('box odds add up to 100 and match the database function', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0012_drift_boxes.sql', import.meta.url), 'utf8');
  for (const id of BOX_ORDER) {
    const t = BOXES[id];
    assert.equal(Object.values(t.odds).reduce((a, b) => a + b, 0), 100, id);
    const o = t.odds;
    assert.ok(sql.includes(`when '${id}' then array[${o.common}, ${o.rare}, ${o.epic}, ${o.legendary}]::numeric[]`), id + ' odds');
    assert.ok(sql.includes(`when '${id}' then ${t.cost}`), id + ' price');
  }
  assert.ok(sql.includes(`array[${DUP_REFUND.common}, ${DUP_REFUND.rare}, ${DUP_REFUND.epic}, ${DUP_REFUND.legendary}]`));
});

test('rollBox gives 2 box items of allowed rarities and refunds duplicates', () => {
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (let n = 0; n < 4000; n++) {
    const items = rollBox('dust', [], rng);
    assert.equal(items.length, 2);
    for (const it of items) {
      assert.ok(itemById(it.id).box);
      counts[it.rarity]++;
    }
  }
  const total = 8000;
  assert.ok(Math.abs(counts.common / total - 0.7) < 0.03, 'common ~70%');
  assert.ok(Math.abs(counts.rare / total - 0.25) < 0.03, 'rare ~25%');
  for (const it of rollBox('inferno', [], rng)) assert.ok(it.rarity === 'epic' || it.rarity === 'legendary');
  const all = new Set(boxItems().map((i) => i.id));
  const dup = rollBox('dust', all, rng);
  for (const it of dup) assert.ok(it.duplicate && it.refund > 0);
});

test('daily reward: day 1 Dust Box, days 2-6 coins, day 7 Heat Box, and the database matches', () => {
  assert.equal(DAILY_REWARDS.length, DAILY_CYCLE);
  assert.equal(DAILY_REWARDS[0].box, 'dust');
  assert.equal(DAILY_REWARDS[6].box, 'heat');
  for (const r of DAILY_REWARDS.slice(1, 6)) assert.equal(r.coins, DAILY_COINS);
  const sql = readFileSync(new URL('../supabase/migrations/0012_drift_boxes.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes(`when 1 then 'dust' when ${DAILY_CYCLE} then 'heat'`));
  assert.ok(sql.includes(`set coins = coins + ${DAILY_COINS} where user_id = uid`));
  assert.ok(sql.includes('create or replace function public.claim_daily()'));
  // leaderboard rows carry smoke and flag so rivals' cars show them
  assert.ok(/get_leaderboard[\s\S]*l\.smoke, l\.flag/.test(sql));
});

test('dailyState: claim once a day, a missed day starts over, day 7 wraps to day 1', () => {
  assert.deepEqual(dailyState(null, '2026-12-12'), { next: 1, canClaim: true });
  assert.deepEqual(dailyState({ lastDay: '2026-12-12', streak: 1 }, '2026-12-12'), { next: 2, canClaim: false });
  assert.deepEqual(dailyState({ lastDay: '2026-12-11', streak: 3 }, '2026-12-12'), { next: 4, canClaim: true });
  assert.deepEqual(dailyState({ lastDay: '2026-12-11', streak: 7 }, '2026-12-12'), { next: 1, canClaim: true });
  assert.deepEqual(dailyState({ lastDay: '2026-12-09', streak: 5 }, '2026-12-12'), { next: 1, canClaim: true });
});

test('Hot Pink is the only free paint; every other paint is a Drift Box prize', () => {
  const free = CATALOG.paint.filter(isFree).map((p) => p.id);
  assert.deepEqual(free, ['paint_pink']);
  for (const p of CATALOG.paint.filter((x) => x.id !== 'paint_pink')) assert.ok(p.box && p.rarity, p.id);
});

test('database: daily reward needs a race first, guests cannot post, and non-signed-in times only get a would-be rank', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0012_drift_boxes.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes("raise exception 'finish a race today first'"));
  assert.ok(sql.includes('create or replace function public.rank_for_time'));
  assert.ok(sql.includes('daily_bests_no_guests'));
  assert.ok(/get_leaderboard[\s\S]*not coalesce\(au\.is_anonymous, false\)/.test(sql));
});

test('0013 fresh start is guarded so it only runs once', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../supabase/migrations/0013_fresh_start.sql', import.meta.url), 'utf8');
  assert.match(sql, /app_resets/);
  assert.match(sql, /if not exists \(select 1 from public\.app_resets/);
  assert.doesNotMatch(sql, /delete from public\.(daily_bests|daily_runs|profiles)/);
});
