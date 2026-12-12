// Everything you can unlock for your car. Pure data (no browser or 3D code), so the garage,
// the 3D car builder and the tests all read the same list. Prices here are for display:
// the database holds the real prices (supabase/migrations) and is what actually charges you.
// Everything is cosmetic. Every car drives and collides exactly the same.

export const KINDS = ['car', 'paint', 'flame', 'exhaust', 'spoiler', 'wheels', 'glow', 'smoke', 'flag'];
/** Everyone drives the same car and the game has no boost flames, so the garage has no Car or Boost flames tab. */
export const GARAGE_KINDS = KINDS.filter((k) => k !== 'car' && k !== 'flame');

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
    // Hot Pink is the only free starter colour (every car needs one); everything else comes from Drift Boxes
    item('paint_pink', 'Hot Pink', 0, { color: 0xff3d71, finish: 'gloss' }),
    boxItem('paint_red', 'Racing Red', 'common', { color: 0xd92b2b, finish: 'gloss' }),
    boxItem('paint_orange', 'Sunset Orange', 'common', { color: 0xff8a2b, finish: 'gloss' }),
    boxItem('paint_yellow', 'Lemon', 'common', { color: 0xffd23b, finish: 'gloss' }),
    boxItem('paint_green', 'Lime', 'common', { color: 0x4cd964, finish: 'gloss' }),
    boxItem('paint_teal', 'Teal', 'common', { color: 0x1fc8b4, finish: 'gloss' }),
    boxItem('paint_blue', 'Royal Blue', 'common', { color: 0x2f6bff, finish: 'gloss' }),
    boxItem('paint_white', 'Snow', 'common', { color: 0xf1f3f7, finish: 'gloss' }),
    boxItem('paint_black', 'Coal', 'common', { color: 0x1b1d23, finish: 'gloss' }),
    boxItem('paint_violet', 'Violet', 'common', { color: 0x7a4bff, finish: 'gloss' }),
    boxItem('paint_sky', 'Sky Blue', 'common', { color: 0x4fc3ff, finish: 'gloss' }),
    boxItem('paint_maroon', 'Maroon', 'common', { color: 0x7a1f2b, finish: 'gloss' }),
    boxItem('paint_forest', 'Forest', 'common', { color: 0x1f6b3a, finish: 'gloss' }),
    boxItem('paint_lilac', 'Lilac', 'common', { color: 0xc9a6ff, finish: 'gloss' }),
    boxItem('paint_matte', 'Matte Black', 'common', { color: 0x24262c, finish: 'matte' }),
    boxItem('paint_mint', 'Matte Mint', 'common', { color: 0x7fe0b8, finish: 'matte' }),
    boxItem('paint_navy', 'Matte Navy', 'common', { color: 0x1d2b5e, finish: 'matte' }),
    boxItem('paint_sand', 'Desert Sand', 'common', { color: 0xd9c08c, finish: 'matte' }),
    boxItem('paint_rose', 'Rose Gold', 'common', { color: 0xe8a598, finish: 'metal' }),
    boxItem('paint_gunmetal', 'Gunmetal', 'common', { color: 0x4a5563, finish: 'metal' }),
    boxItem('paint_orchid', 'Orchid', 'common', { color: 0xc04bd6, finish: 'metal' }),
    boxItem('paint_ocean', 'Ocean Teal', 'common', { color: 0x0f8a9a, finish: 'metal' }),
    boxItem('paint_candy', 'Candy Purple', 'rare', { color: 0x8e3bff, finish: 'metal' }),
    boxItem('paint_pearl', 'Pearl White', 'rare', { color: 0xfaf6ef, finish: 'metal' }),
    boxItem('paint_gold', 'Gold Leaf', 'rare', { color: 0xe8b43a, finish: 'metal' }),
    boxItem('paint_bronze', 'Bronze', 'rare', { color: 0xb8793a, finish: 'metal' }),
    boxItem('paint_neon', 'Neon Lime', 'rare', { color: 0xc6ff2e, finish: 'gloss' }),
    boxItem('paint_burgundy', 'Burgundy Metal', 'rare', { color: 0x6e0f2a, finish: 'metal' }),
    boxItem('paint_sunburst', 'Sunburst', 'rare', { color: 0xffa31a, finish: 'metal' }),
    boxItem('paint_midnight', 'Midnight Metal', 'rare', { color: 0x16213f, finish: 'metal' }),
    boxItem('paint_emerald', 'Emerald', 'rare', { color: 0x14a05a, finish: 'metal' }),
    boxItem('paint_ruby', 'Ruby', 'rare', { color: 0xc4162f, finish: 'metal' }),
    boxItem('paint_lava', 'Lava Flow', 'rare', { color: 0xff5a1f, finish: 'gloss', anim: { a: 0xff2d12, b: 0xffb52e, speed: 0.7 } }),
    boxItem('paint_tide', 'Ocean Tide', 'rare', { color: 0x1fa8c8, finish: 'gloss', anim: { a: 0x0a6fd8, b: 0x2de2d0, speed: 0.6 } }),
    boxItem('paint_chrome', 'Chrome', 'epic', { color: 0xc9d1dc, finish: 'chrome' }),
    boxItem('paint_sapphire', 'Sapphire', 'epic', { color: 0x1f4fd8, finish: 'chrome' }),
    boxItem('paint_obsidian', 'Obsidian', 'epic', { color: 0x0b0c10, finish: 'chrome' }),
    boxItem('paint_rosechrome', 'Rose Chrome', 'epic', { color: 0xff9fc4, finish: 'chrome' }),
    boxItem('paint_pulse', 'Neon Pulse', 'epic', { color: 0xff3d9a, finish: 'gloss', anim: { a: 0xff2d9a, b: 0x2de2ff, speed: 0.9 } }),
    boxItem('paint_aurora', 'Aurora', 'epic', { color: 0x3df5a0, finish: 'metal', anim: { hue: [0.33, 0.78], speed: 0.35 } }),
    boxItem('paint_sunset', 'Sunset Fade', 'epic', { color: 0xff7a2d, finish: 'gloss', anim: { a: 0xff7a2d, b: 0x8a2dff, speed: 0.45 } }),
    boxItem('paint_toxicwave', 'Toxic Wave', 'epic', { color: 0x8aff2d, finish: 'gloss', anim: { a: 0x8aff2d, b: 0x14e0a0, speed: 0.8 } }),
    boxItem('paint_goldchrome', 'Gold Chrome', 'legendary', { color: 0xffc83a, finish: 'chrome' }),
    boxItem('paint_galaxy', 'Galaxy', 'legendary', { color: 0x3a1f8a, finish: 'metal', anim: { a: 0x1a0f5e, b: 0xd23dff, speed: 0.5 } }),
    boxItem('paint_prism', 'Prism', 'legendary', { color: 0xff3d71, finish: 'metal', anim: { cycle: true, speed: 0.3 } }),
  ],
  // Boost flames are not in the game, so they are not shown in the garage (kept only so saved cars stay valid).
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
    boxItem('exh_dual', 'Chrome Duals', 'common'),
    boxItem('exh_trio', 'Triple Pipes', 'common'),
    boxItem('exh_side', 'Side Pipes', 'common'),
    boxItem('exh_center', 'Centre Exit', 'common'),
    boxItem('exh_quad', 'Quad Tips', 'rare'),
    boxItem('exh_mega', 'Megaphone', 'rare'),
    boxItem('exh_gold', 'Gold Duals', 'rare'),
    boxItem('exh_neon', 'Neon Duals', 'rare'),
    boxItem('exh_stack', 'Smoke Stacks', 'epic'),
    boxItem('exh_titan', 'Burnt Titanium Quads', 'epic'),
    boxItem('exh_rocket', 'Rocket Nozzle', 'legendary'),
  ],
  spoiler: [
    item('spo_stock', 'Stock Wing', 0),
    item('spo_none', 'No Spoiler', 0),
    boxItem('spo_lip', 'Lip Spoiler', 'common'),
    boxItem('spo_duck', 'Ducktail', 'common'),
    boxItem('spo_tall', 'Tall Wing', 'common'),
    boxItem('spo_carbon', 'Carbon GT Wing', 'rare'),
    boxItem('spo_double', 'Double Decker', 'rare'),
    boxItem('spo_wide', 'Wide Boy', 'rare'),
    boxItem('spo_hoop', 'Big Hoop', 'rare'),
    boxItem('spo_swan', 'Swan Neck GT', 'epic'),
    boxItem('spo_triple', 'Triple Decker', 'epic'),
    boxItem('spo_neon', 'Neon Blade', 'epic'),
    boxItem('spo_gold', 'Gold Wing', 'epic'),
    boxItem('spo_rainbow', 'Spectrum Wing', 'legendary'),
  ],
  wheels: [
    item('whl_steel', 'Steelies', 0),
    boxItem('whl_black', 'Blackout', 'common'),
    boxItem('whl_white', 'White Dish', 'common'),
    boxItem('whl_sport', 'Chrome Five-Spoke', 'common'),
    boxItem('whl_red', 'Red Racers', 'common'),
    boxItem('whl_gold', 'Gold Mesh', 'rare'),
    boxItem('whl_blue', 'Neon Blue', 'rare'),
    boxItem('whl_pink', 'Neon Pink', 'rare'),
    boxItem('whl_lime', 'Neon Lime', 'rare'),
    boxItem('whl_purple', 'Neon Purple', 'rare'),
    boxItem('whl_bronze', 'Bronze Mesh', 'rare'),
    boxItem('whl_flame', 'Hot Rims', 'epic'),
    boxItem('whl_ice', 'Ice Blades', 'epic'),
    boxItem('whl_chrome', 'Mirror Chrome', 'epic'),
    boxItem('whl_star', 'Starburst', 'epic'),
    boxItem('whl_target', 'Bullseye', 'epic'),
    boxItem('whl_rainbow', 'Spectrum', 'legendary'),
  ],
  glow: [
    item('glow_none', 'No Underglow', 0),
    boxItem('glow_white', 'Ice White', 'common'),
    boxItem('glow_yellow', 'Lemon Glow', 'common'),
    boxItem('glow_lime', 'Lime Glow', 'common'),
    boxItem('glow_mint', 'Mint Glow', 'common'),
    boxItem('glow_blue', 'Blue Glow', 'common'),
    boxItem('glow_red', 'Red Glow', 'common'),
    boxItem('glow_pink', 'Pink Glow', 'rare'),
    boxItem('glow_purple', 'Purple Glow', 'rare'),
    boxItem('glow_green', 'Green Glow', 'rare'),
    boxItem('glow_orange', 'Ember Glow', 'rare'),
    boxItem('glow_cyan', 'Cyan Glow', 'rare'),
    boxItem('glow_gold', 'Gold Glow', 'rare'),
    boxItem('glow_sunset', 'Sunset Glow', 'epic', { anim: { a: 0xff8a2b, b: 0xff2d9a, speed: 0.5 } }),
    boxItem('glow_toxic', 'Toxic Pulse', 'epic', { anim: { a: 0x38e07a, b: 0x2de2ff, speed: 0.7 } }),
    boxItem('glow_police', 'Police Lights', 'legendary', { anim: { a: 0xff2020, b: 0x2060ff, flip: true, speed: 2.2 } }),
    item('glow_rainbow', 'Rainbow Glow', 0, { top3: true }),
  ],
  smoke: [
    item('smoke_dust', 'Plain dust', 0, { color: 0xe2d6c8 }),
    boxItem('smoke_white', 'Ghost White', 'common', { color: 0xffffff }),
    boxItem('smoke_black', 'Tar Black', 'common', { color: 0x2a2a30 }),
    boxItem('smoke_pink', 'Bubblegum', 'common', { color: 0xff6fb5 }),
    boxItem('smoke_orange', 'Tangerine', 'common', { color: 0xff8a2b }),
    boxItem('smoke_yellow', 'Lemon Haze', 'common', { color: 0xffe23b }),
    boxItem('smoke_cyan', 'Cyan Cloud', 'common', { color: 0x2de2ff }),
    boxItem('smoke_blood', 'Blood Red', 'common', { color: 0x9a1020 }),
    boxItem('smoke_blue', 'Ice Blue', 'rare', { color: 0x4fb3ff }),
    boxItem('smoke_green', 'Toxic', 'rare', { color: 0x3dff7a }),
    boxItem('smoke_purple', 'Violet Haze', 'rare', { color: 0xa24bff }),
    boxItem('smoke_red', 'Red Mist', 'rare', { color: 0xff2d2d }),
    boxItem('smoke_lime', 'Neon Lime', 'rare', { color: 0xc6ff2e }),
    boxItem('smoke_sakura', 'Sakura', 'rare', { color: 0xffb7d5 }),
    boxItem('smoke_gold', 'Gold Dust', 'epic', { color: 0xffc83a }),
    boxItem('smoke_fire', 'Ember', 'epic', { color: 0xff7a1f, anim: { hue: [0.0, 0.12], speed: 1.2 } }),
    boxItem('smoke_ocean', 'Deep Ocean', 'epic', { color: 0x1f8aff, anim: { hue: [0.5, 0.62], speed: 0.9 } }),
    boxItem('smoke_toxicwave', 'Acid Rain', 'epic', { color: 0x8aff2d, anim: { hue: [0.22, 0.45], speed: 1.0 } }),
    boxItem('smoke_galaxy', 'Nebula', 'epic', { color: 0xa24bff, anim: { hue: [0.72, 0.88], speed: 0.8 } }),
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
    boxItem('flag_no', 'Norway', 'common'),
    boxItem('flag_fi', 'Finland', 'common'),
    boxItem('flag_dk', 'Denmark', 'common'),
    boxItem('flag_ch', 'Switzerland', 'common'),
    boxItem('flag_at', 'Austria', 'common'),
    boxItem('flag_be', 'Belgium', 'common'),
    boxItem('flag_pl', 'Poland', 'common'),
    boxItem('flag_ua', 'Ukraine', 'common'),
    boxItem('flag_hu', 'Hungary', 'common'),
    boxItem('flag_ro', 'Romania', 'common'),
    boxItem('flag_es', 'Spain', 'common'),
    boxItem('flag_pt', 'Portugal', 'common'),
    boxItem('flag_gr', 'Greece', 'common'),
    boxItem('flag_tr', 'Turkey', 'common'),
    boxItem('flag_in', 'India', 'common'),
    boxItem('flag_mx', 'Mexico', 'common'),
    boxItem('flag_ar', 'Argentina', 'common'),
    boxItem('flag_ng', 'Nigeria', 'common'),
    boxItem('flag_us', 'USA', 'rare'),
    boxItem('flag_uk', 'United Kingdom', 'rare'),
    boxItem('flag_ca', 'Canada', 'rare'),
    boxItem('flag_au', 'Australia', 'rare'),
    boxItem('flag_nz', 'New Zealand', 'rare'),
    boxItem('flag_br', 'Brazil', 'rare'),
    boxItem('flag_za', 'South Africa', 'rare'),
    boxItem('flag_kr', 'South Korea', 'rare'),
    boxItem('flag_check', 'Chequered', 'rare'),
    boxItem('flag_pride', 'Rainbow Pride', 'rare'),
    boxItem('flag_checkred', 'Red Chequered', 'epic'),
    boxItem('flag_pirate', 'Jolly Roger', 'epic'),
    boxItem('flag_victory', 'Victory Lap', 'legendary'),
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
  glow_yellow: 0xffe23b,
  glow_lime: 0xc6ff2e,
  glow_mint: 0x7fffd0,
  glow_gold: 0xffc83a,
  glow_sunset: 0xff8a2b,
  glow_toxic: 0x38e07a,
  glow_police: 0xff2020,
};

export const DEFAULT_LOADOUT = {
  car: 'car_hatch',
  paint: 'paint_pink',
  flame: 'flame_orange',
  exhaust: 'exh_stock',
  spoiler: 'spo_stock',
  wheels: 'whl_steel',
  glow: 'glow_none',
  smoke: 'smoke_dust',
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
  out.flame = DEFAULT_LOADOUT.flame; // no boost flames in the game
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

// ---- Daily reward streak ---------------------------------------------------------------------
// Sign in and claim once per day (UTC day, the same clock as the daily stage). Day 1 a free Dust Box, days 2-6 coins, day 7 a free Heat Box,
// then it starts again. Miss a day and the streak starts over at day 1. The server decides everything (claim_daily in migration 0012).

export const DAILY_COINS = 100;
export const DAILY_CYCLE = 7;
export const DAILY_REWARDS = [
  { day: 1, box: 'dust' },
  { day: 2, coins: DAILY_COINS },
  { day: 3, coins: DAILY_COINS },
  { day: 4, coins: DAILY_COINS },
  { day: 5, coins: DAILY_COINS },
  { day: 6, coins: DAILY_COINS },
  { day: 7, box: 'heat' },
];

/** What day of the cycle you would claim next, and whether you can claim today. last = { lastDay: 'YYYY-MM-DD'|null, streak: number } */
export function dailyState(last, today) {
  const t = Date.parse(today + 'T00:00:00Z');
  if (!last || !last.lastDay) return { next: 1, canClaim: true };
  const gap = Math.round((t - Date.parse(last.lastDay + 'T00:00:00Z')) / 86400000);
  if (gap <= 0) return { next: (last.streak % DAILY_CYCLE) + 1, canClaim: false };
  if (gap === 1) return { next: (last.streak % DAILY_CYCLE) + 1, canClaim: true };
  return { next: 1, canClaim: true };
}
