// Everything you can unlock for your car. Pure data (no browser or 3D code), so the garage,
// the 3D car builder and the tests all read the same list. Prices here are for display:
// the database holds the real prices (supabase/migrations) and is what actually charges you.
// Everything is cosmetic. Every car drives and collides exactly the same.

export const KINDS = ['car', 'paint', 'flame', 'exhaust', 'spoiler', 'wheels', 'glow', 'smoke', 'flag'];
/** Everyone drives the same car now, so the garage has no Car tab. */
export const GARAGE_KINDS = KINDS.filter((k) => k !== 'car');

export const KIND_LABEL = {
  car: 'Car',
  paint: 'Paint',
  flame: 'Boost flames',
  exhaust: 'Exhaust',
  spoiler: 'Spoiler',
  wheels: 'Wheels',
  glow: 'Underglow',
  smoke: 'Tyre smoke',
  flag: 'Flag',
};

const item = (id, name, cost, extra = {}) => ({ id, name, cost, ...extra });
/** Drift Box exclusives: not sold in the shop. The database stores them with this price so nobody can buy or fit them without opening them. */
export const BOX_COST = 999999;
const boxItem = (id, name, rarity, extra = {}) => ({ id, name, cost: BOX_COST, box: true, rarity, ...extra });

export const CATALOG = {
  car: [
    item('car_hatch', 'Rally Hatch', 0, { blurb: 'Short, tough and tidy.' }),
    item('car_coupe', 'Street Coupe', 450, { blurb: 'Low and sleek.' }),
    item('car_muscle', 'Muscle 69', 700, { blurb: 'Big bonnet, big attitude.' }),
    item('car_pickup', 'Mini Pickup', 600, { blurb: 'Drift with a tray.' }),
    item('car_wedge', 'Wedge GT', 1000, { blurb: 'Wide, flat and fast looking.' }),
  ],
  paint: [
    item('paint_pink', 'Hot Pink', 0, { color: 0xff3d71, finish: 'gloss' }),
    item('paint_red', 'Racing Red', 0, { color: 0xd92b2b, finish: 'gloss' }),
    item('paint_orange', 'Sunset Orange', 0, { color: 0xff8a2b, finish: 'gloss' }),
    item('paint_yellow', 'Lemon', 0, { color: 0xffd23b, finish: 'gloss' }),
    item('paint_green', 'Lime', 0, { color: 0x4cd964, finish: 'gloss' }),
    item('paint_teal', 'Teal', 0, { color: 0x1fc8b4, finish: 'gloss' }),
    item('paint_blue', 'Royal Blue', 0, { color: 0x2f6bff, finish: 'gloss' }),
    item('paint_white', 'Snow', 0, { color: 0xf1f3f7, finish: 'gloss' }),
    item('paint_black', 'Coal', 0, { color: 0x1b1d23, finish: 'gloss' }),
    item('paint_violet', 'Violet', 0, { color: 0x7a4bff, finish: 'gloss' }),
    item('paint_sky', 'Sky Blue', 0, { color: 0x4fc3ff, finish: 'gloss' }),
    item('paint_maroon', 'Maroon', 0, { color: 0x7a1f2b, finish: 'gloss' }),
    item('paint_forest', 'Forest', 0, { color: 0x1f6b3a, finish: 'gloss' }),
    item('paint_lilac', 'Lilac', 0, { color: 0xc9a6ff, finish: 'gloss' }),
    item('paint_candy', 'Candy Purple', 200, { color: 0x8e3bff, finish: 'metal' }),
    item('paint_matte', 'Matte Black', 200, { color: 0x24262c, finish: 'matte' }),
    item('paint_mint', 'Matte Mint', 200, { color: 0x7fe0b8, finish: 'matte' }),
    item('paint_pearl', 'Pearl White', 250, { color: 0xfaf6ef, finish: 'metal' }),
    item('paint_gold', 'Gold Leaf', 250, { color: 0xe8b43a, finish: 'metal' }),
    item('paint_rose', 'Rose Gold', 200, { color: 0xe8a598, finish: 'metal' }),
    item('paint_gunmetal', 'Gunmetal', 200, { color: 0x4a5563, finish: 'metal' }),
    item('paint_navy', 'Matte Navy', 200, { color: 0x1d2b5e, finish: 'matte' }),
    item('paint_bronze', 'Bronze', 250, { color: 0xb8793a, finish: 'metal' }),
    item('paint_neon', 'Neon Lime', 250, { color: 0xc6ff2e, finish: 'gloss' }),
    item('paint_chrome', 'Chrome', 350, { color: 0xc9d1dc, finish: 'chrome' }),
    boxItem('paint_midnight', 'Midnight Metal', 'rare', { color: 0x16213f, finish: 'metal' }),
    boxItem('paint_emerald', 'Emerald', 'rare', { color: 0x14a05a, finish: 'metal' }),
    boxItem('paint_ruby', 'Ruby', 'rare', { color: 0xc4162f, finish: 'metal' }),
    boxItem('paint_sapphire', 'Sapphire', 'epic', { color: 0x1f4fd8, finish: 'chrome' }),
    boxItem('paint_lava', 'Lava Flow', 'rare', { color: 0xff5a1f, finish: 'gloss', anim: { a: 0xff2d12, b: 0xffb52e, speed: 0.7 } }),
    boxItem('paint_pulse', 'Neon Pulse', 'epic', { color: 0xff3d9a, finish: 'gloss', anim: { a: 0xff2d9a, b: 0x2de2ff, speed: 0.9 } }),
    boxItem('paint_aurora', 'Aurora', 'epic', { color: 0x3df5a0, finish: 'metal', anim: { hue: [0.33, 0.78], speed: 0.35 } }),
    boxItem('paint_prism', 'Prism', 'legendary', { color: 0xff3d71, finish: 'metal', anim: { cycle: true, speed: 0.3 } }),
  ],
  flame: [
    item('flame_orange', 'Classic Orange', 0, { outer: 0xff9f43, inner: 0xfff3b0 }),
    item('flame_blue', 'Blue Flame', 200, { outer: 0x2f7bff, inner: 0xbfe6ff }),
    item('flame_purple', 'Purple Flame', 250, { outer: 0xa24bff, inner: 0xf0d4ff }),
    item('flame_green', 'Toxic Green', 250, { outer: 0x38e07a, inner: 0xdfffe9 }),
    item('flame_pink', 'Hot Pink Flame', 250, { outer: 0xff4fa3, inner: 0xffd6ec }),
    item('flame_white', 'White Hot', 350, { outer: 0xcfe9ff, inner: 0xffffff }),
    item('flame_rainbow', 'Rainbow', 0, { outer: 0xff4fa3, inner: 0xffffff, rainbow: true, top3: true }),
  ],
  exhaust: [
    item('exh_stock', 'Stock Pipes', 0),
    item('exh_dual', 'Chrome Duals', 150),
    item('exh_quad', 'Quad Tips', 300),
    item('exh_mega', 'Megaphone', 250),
    item('exh_side', 'Side Pipes', 350),
    item('exh_stack', 'Smoke Stacks', 300),
  ],
  spoiler: [
    item('spo_stock', 'Stock Wing', 0),
    item('spo_none', 'No Spoiler', 0),
    item('spo_duck', 'Ducktail', 100),
    item('spo_tall', 'Tall Wing', 200),
    item('spo_carbon', 'Carbon GT Wing', 300),
    item('spo_double', 'Double Decker', 400),
  ],
  wheels: [
    item('whl_steel', 'Steelies', 0),
    item('whl_sport', 'Chrome Five-Spoke', 150),
    item('whl_gold', 'Gold Mesh', 250),
    item('whl_blue', 'Neon Blue', 300),
    item('whl_pink', 'Neon Pink', 300),
    boxItem('whl_lime', 'Neon Lime', 'rare'),
    boxItem('whl_flame', 'Hot Rims', 'epic'),
    boxItem('whl_ice', 'Ice Blades', 'epic'),
    boxItem('whl_rainbow', 'Spectrum', 'legendary'),
  ],
  glow: [
    item('glow_none', 'No Underglow', 0),
    item('glow_white', 'Ice White', 150),
    item('glow_blue', 'Blue Glow', 200),
    item('glow_pink', 'Pink Glow', 200),
    item('glow_purple', 'Purple Glow', 200),
    item('glow_green', 'Green Glow', 200),
    item('glow_red', 'Red Glow', 200),
    item('glow_rainbow', 'Rainbow Glow', 0, { top3: true }),
    boxItem('glow_orange', 'Ember Glow', 'rare'),
    boxItem('glow_cyan', 'Cyan Glow', 'rare'),
  ],
  smoke: [
    item('smoke_match', 'Match my flames', 0, { blurb: 'Smoke takes your flame colour.' }),
    item('smoke_dust', 'Plain dust', 0, { color: 0xe2d6c8 }),
    boxItem('smoke_white', 'Ghost White', 'common', { color: 0xffffff }),
    boxItem('smoke_pink', 'Bubblegum', 'common', { color: 0xff6fb5 }),
    boxItem('smoke_blue', 'Ice Blue', 'rare', { color: 0x4fb3ff }),
    boxItem('smoke_green', 'Toxic', 'rare', { color: 0x3dff7a }),
    boxItem('smoke_purple', 'Violet Haze', 'rare', { color: 0xa24bff }),
    boxItem('smoke_red', 'Red Mist', 'rare', { color: 0xff2d2d }),
    boxItem('smoke_gold', 'Gold Dust', 'epic', { color: 0xffc83a }),
    boxItem('smoke_fire', 'Ember', 'epic', { color: 0xff7a1f, anim: { hue: [0.0, 0.12], speed: 1.2 } }),
    boxItem('smoke_rainbow', 'Rainbow Smoke', 'legendary', { color: 0xff4fa3, rainbow: true }),
  ],
  flag: [
    item('flag_none', 'No flag', 0),
    boxItem('flag_jp', 'Japan', 'common'),
    boxItem('flag_fr', 'France', 'common'),
    boxItem('flag_it', 'Italy', 'common'),
    boxItem('flag_de', 'Germany', 'common'),
    boxItem('flag_nl', 'Netherlands', 'common'),
    boxItem('flag_ie', 'Ireland', 'common'),
    boxItem('flag_se', 'Sweden', 'common'),
    boxItem('flag_us', 'USA', 'rare'),
    boxItem('flag_uk', 'United Kingdom', 'rare'),
    boxItem('flag_check', 'Chequered', 'rare'),
  ],
};

// Reward items: not for sale. Unlocked by finishing in the top 3 on a live daily board.
export const TOP3_HINT = 'Finish in the official top 3 when a day ends (midnight UTC) to unlock. Not for sale.';
/** True when everyone owns the item from the start. */
export const isFree = (it) => it.cost === 0 && !it.top3 && !it.box;

export const GLOW_COLORS = {
  glow_white: 0xdff3ff,
  glow_blue: 0x2f7bff,
  glow_pink: 0xff4fa3,
  glow_purple: 0xa24bff,
  glow_green: 0x38e07a,
  glow_red: 0xff3030,
  glow_orange: 0xff8a2b,
  glow_cyan: 0x2de2ff,
};

export const DEFAULT_LOADOUT = {
  car: 'car_hatch',
  paint: 'paint_pink',
  flame: 'flame_orange',
  exhaust: 'exh_stock',
  spoiler: 'spo_stock',
  wheels: 'whl_steel',
  glow: 'glow_none',
  smoke: 'smoke_match',
  flag: 'flag_none',
};

const BY_ID = new Map();
for (const kind of KINDS) for (const it of CATALOG[kind]) BY_ID.set(it.id, { ...it, kind });

export function itemById(id) {
  return BY_ID.get(id) || null;
}

export function allItems() {
  return [...BY_ID.values()];
}

/** Makes any loadout safe: unknown or missing ids fall back to the free defaults. */
export function cleanLoadout(l) {
  const out = {};
  for (const k of KINDS) {
    const it = l && itemById(l[k]);
    out[k] = it && it.kind === k ? it.id : DEFAULT_LOADOUT[k];
  }
  out.car = DEFAULT_LOADOUT.car; // one car for every player
  return out;
}

/** SQL for the shop_items table, so the database prices always come from this one list. */
export function shopSeedSQL() {
  const rows = allItems().map((i) => `  ('${i.id}', '${i.kind}', '${i.name.replace(/'/g, "''")}', ${i.cost})`);
  return `insert into public.shop_items (id, kind, name, cost) values\n${rows.join(',\n')}\non conflict (id) do update set kind = excluded.kind, name = excluded.name, cost = excluded.cost;\n-- reward-only items:\nupdate public.shop_items set top3_only = true where id in (${allItems().filter((i) => i.top3).map((i) => `'${i.id}'`).join(', ')});`;
}

// ---- Drift Boxes -----------------------------------------------------------------------------
// Each box gives BOX_ITEMS items. The odds below are what the server really uses (supabase/migrations/0012), and
// they are shown to players in the garage. Items you already own are swapped for Drift Coins instead.

export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const RARITY_LABEL = { common: 'COMMON', rare: 'RARE', epic: 'EPIC', legendary: 'LEGENDARY' };
export const RARITY_COLOR = { common: '#9aa3b2', rare: '#3b82f6', epic: '#a855f7', legendary: '#f5b301' };
export const BOX_ITEMS = 2;
/** Coins you get back when a box gives you something you already own. */
export const DUP_REFUND = { common: 60, rare: 180, epic: 600, legendary: 2500 };

export const BOXES = {
  dust: { id: 'dust', name: 'DUST BOX', cost: 500, blurb: 'Everyday finds', color: '#c98f5a', odds: { common: 70, rare: 25, epic: 4.5, legendary: 0.5 } },
  heat: { id: 'heat', name: 'HEAT BOX', cost: 2500, blurb: 'Rare or better', color: '#ff7a1f', odds: { common: 0, rare: 70, epic: 27, legendary: 3 } },
  inferno: { id: 'inferno', name: 'INFERNO BOX', cost: 10000, blurb: 'Epic or better', color: '#e5352b', odds: { common: 0, rare: 0, epic: 85, legendary: 15 } },
};
export const BOX_ORDER = ['dust', 'heat', 'inferno'];

export function boxItems() {
  return allItems().filter((i) => i.box);
}

/**
 * Opens one box. rng() must return a number in [0,1). owned = Set of item ids the player has.
 * Returns [{ id, rarity, duplicate, refund }]. Prefers items you do not own yet. Used by the offline test garage;
 * the real thing happens on the server (open_box in the database) with the same odds.
 */
export function rollBox(tierId, owned, rng = Math.random) {
  const tier = BOXES[tierId];
  if (!tier) throw new Error('unknown box');
  const have = new Set(owned);
  const out = [];
  for (let n = 0; n < BOX_ITEMS; n++) {
    let r = rng() * 100;
    let rarity = 'common';
    for (const k of RARITIES) {
      if (tier.odds[k] > 0 && r < tier.odds[k]) { rarity = k; break; }
      r -= tier.odds[k];
      rarity = k;
    }
    const pool = boxItems().filter((i) => i.rarity === rarity);
    const fresh = pool.filter((i) => !have.has(i.id) && !out.some((o) => o.id === i.id));
    const pick = (fresh.length ? fresh : pool)[Math.floor(rng() * (fresh.length ? fresh.length : pool.length))];
    const duplicate = have.has(pick.id) || out.some((o) => o.id === pick.id);
    out.push({ id: pick.id, rarity, duplicate, refund: duplicate ? DUP_REFUND[rarity] : 0 });
    have.add(pick.id);
  }
  return out;
}
