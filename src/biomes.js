import { hashString, mulberry32 } from './rng.js';

// Per-day map settings. Pure data, no browser code, so tests and the server seeding script can use it.
//
// IMPORTANT: every day before CUTOVER_DAY is exactly what it always was (forest, 3 laps, the
// original track generator). Only days from CUTOVER_DAY on get a biome, a size and 1-3 laps.
// Never change the numbers below for days that have already been played.

export const CUTOVER_DAY = '2026-12-01';

export const BIOME_IDS = ['forest', 'neon', 'desert', 'snow', 'coast', 'docks'];

export const BIOMES = {
  forest: { label: 'Forest' },
  neon: {
    label: 'Neon City',
    adjectives: ['Neon', 'Midnight', 'Electric', 'Chrome', 'Velvet', 'Lunar', 'Wicked', 'Static'],
    nouns: ['Alley', 'Downtown', 'Overpass', 'Strip', 'Boulevard', 'Circuit', 'Skyline', 'Loop'],
  },
  desert: {
    label: 'Desert Canyon',
    adjectives: ['Dusty', 'Burning', 'Rusty', 'Crimson', 'Golden', 'Savage', 'Silent', 'Hollow'],
    nouns: ['Canyon', 'Mesa', 'Gorge', 'Flats', 'Wash', 'Run', 'Basin', 'Bend'],
  },
  snow: {
    label: 'Snow',
    adjectives: ['Frozen', 'Silent', 'Hollow', 'Lunar', 'Crystal', 'Pale', 'Icy', 'Winter'],
    nouns: ['Pass', 'Ridge', 'Summit', 'Run', 'Hairpin', 'Drift', 'Sweep', 'Basin'],
  },
  coast: {
    label: 'Coastal',
    adjectives: ['Sunset', 'Golden', 'Coral', 'Breezy', 'Azure', 'Sunny', 'Salty', 'Wild'],
    nouns: ['Bay', 'Cove', 'Promenade', 'Harbour', 'Point', 'Run', 'Sweep', 'Boardwalk'],
  },
  docks: {
    label: 'Docklands',
    adjectives: ['Rusty', 'Iron', 'Grey', 'Heavy', 'Salt', 'Foggy', 'Steel', 'Wicked'],
    nouns: ['Docks', 'Yard', 'Wharf', 'Quay', 'Terminal', 'Loop', 'Harbour', 'Speedway'],
  },
};

/** Which laps suit a track: long maps get fewer laps (1 to 3, never more than 3). */
export const LAP_TARGET_SAMPLES = 1700;
export function lapsForTrack(n) {
  return Math.min(3, Math.max(1, Math.round(LAP_TARGET_SAMPLES / n)));
}

/** Biome and size for a day. Old days are the original forest at normal size. */
export function dayConfig(dayKey) {
  if (dayKey < CUTOVER_DAY) return { v2: false, biome: 'forest', size: 1 };
  const r = mulberry32(hashString('daycfg:' + dayKey));
  const biome = BIOME_IDS[Math.floor(r() * BIOME_IDS.length)];
  const sr = r();
  const j = r();
  // normal size (3 laps), bigger (2 laps) or a big one (1 lap)
  const size = sr < 0.5 ? 1 + j * 0.1 : sr < 0.8 ? 1.5 + j * 0.3 : 2.2 + j * 0.6;
  return { v2: true, biome, size };
}
