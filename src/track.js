import { hashString, mulberry32 } from './rng.js';
import { generateScenery } from './scenery.js';
import { dayConfig, lapsForTrack, BIOMES } from './biomes.js';
import { hillsFor, buildTerrain } from './terrain.js';

export const TRACK_WIDTH = 160; // the original road width (days before WIDE_CUTOVER)
export const SLIDE_TRACK_WIDTH = 280; // slide days: a roomier road, with walls at the edge
export const WIDE_TRACK_WIDTH = 220; // wider road: easier to stay on, far fewer slow-downs on the grass
export const WIDE_CUTOVER = '2026-12-04';
export const SPACING = 20;
// Auto-slide handling (see SLIDE in sim.js). IMPORTANT: days before this keep the old handling so past
// leaderboards, ghosts and replays are unchanged. ?slide=1 / ?slide=0 in the address forces it on / off for
// testing; a forced run is never submitted (main.js), so test laps can't land on the real leaderboard.
export const SLIDE_CUTOVER = '2026-12-09';
export function slideFor(dayKey) {
  // mode: false (old handling), 'slide' (kinematic auto-slide) or 'rally' (tyre-model rally handling)
  let force = null;
  const norm = (v) => (v === 'rally' || v === 'tyre' ? v : v === true || v === '1' || v === 'slide' ? 'slide' : v === false || v === '0' ? false : null);
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('slide') : null;
    force = norm(q);
    if (force === null && typeof window !== 'undefined') force = norm(window.__SLIDE_FORCE); // set by the in-Claude test page
  } catch (_) { /* no address bar (tests, node) */ }
  const def = dayKey >= SLIDE_CUTOVER ? 'slide' : false;
  return { on: force === null ? def : force, forced: force !== null && force !== def };
}
const WIG = 0.7; // strength of the extra wiggles on twisty days
const MIN_RADIUS = 165; // tightest corner allowed (px): tight enough to reward drifting, wide enough to stay driveable
const WIDE_MIN_RADIUS = 195; // a wider road needs slightly wider corners so the inside edge never pinches

// IMPORTANT: days before WIDE_CUTOVER keep the original road width, so past leaderboards, ghosts and replays are unchanged.
// The preview build (VITE_PREVIEW=1, never the live game) widens every new-style day so it can be tested early.
const FORCE_WIDE = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_PREVIEW === '1';
export function roadWidthFor(dayKey, v2, slide = false) {
  if (v2 && slide) return SLIDE_TRACK_WIDTH;
  return v2 && (dayKey >= WIDE_CUTOVER || FORCE_WIDE) ? WIDE_TRACK_WIDTH : TRACK_WIDTH;
}

const ADJECTIVES = [
  'Neon', 'Rusty', 'Midnight', 'Golden', 'Frozen', 'Burning', 'Silent', 'Crimson',
  'Hollow', 'Electric', 'Dusty', 'Velvet', 'Savage', 'Lunar', 'Wicked', 'Sunset',
];
const NOUNS = [
  'Hairpin', 'Ridge', 'Circuit', 'Canyon', 'Harbour', 'Mesa', 'Loop', 'Speedway',
  'Pass', 'Basin', 'Run', 'Gorge', 'Flats', 'Bend', 'Raceway', 'Sweep',
];

/** The race day, in UTC, so every player in the world gets the same track and the same reset moment. */
export function dayKeyUTC(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export function msUntilReset(now = new Date()) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return next - now.getTime();
}

/** Smallest turning radius along a closed polyline (circumradius of nearby point triples). */
export function minTurnRadius(xs, ys) {
  const n = xs.length;
  const s = 2;
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    const a = (i - s + n) % n;
    const b = (i + s) % n;
    const ax = xs[a], ay = ys[a], bx = xs[i], by = ys[i], cx = xs[b], cy = ys[b];
    const ab = Math.hypot(bx - ax, by - ay);
    const bc = Math.hypot(cx - bx, cy - by);
    const ca = Math.hypot(ax - cx, ay - cy);
    const cross = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    if (cross < 1e-6) continue;
    const r = (ab * bc * ca) / (2 * cross);
    if (r < min) min = r;
  }
  return min;
}

function resample(dx, dy, spacing) {
  const m = dx.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    cum[i + 1] = cum[i] + Math.hypot(dx[j] - dx[i], dy[j] - dy[i]);
  }
  const total = cum[m];
  const n = Math.round(total / spacing);
  const step = total / n;
  const xs = new Array(n);
  const ys = new Array(n);
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const target = k * step;
    while (cum[seg + 1] < target) seg++;
    const j = (seg + 1) % m;
    const len = cum[seg + 1] - cum[seg] || 1;
    const u = (target - cum[seg]) / len;
    xs[k] = dx[seg] + (dx[j] - dx[seg]) * u;
    ys[k] = dy[seg] + (dy[j] - dy[seg]) * u;
  }
  return { xs, ys, spacing: step };
}

/** Local smoothing: only the corners tighter than the limit are eased, so the rest of the wiggly road stays as drawn. */
function relaxTightSpots(path, minRadius) {
  const n = path.xs.length;
  let xs = Float64Array.from(path.xs);
  let ys = Float64Array.from(path.ys);
  let nx = new Float64Array(n);
  let ny = new Float64Array(n);
  const lim = minRadius * 1.03;
  for (let it = 0; it < 400; it++) {
    nx.set(xs);
    ny.set(ys);
    let bad = 0;
    for (let i = 0; i < n; i++) {
      const a = (i - 2 + n) % n, b = (i + 2) % n;
      const ab = Math.hypot(xs[i] - xs[a], ys[i] - ys[a]);
      const bc = Math.hypot(xs[b] - xs[i], ys[b] - ys[i]);
      const ca = Math.hypot(xs[a] - xs[b], ys[a] - ys[b]);
      const cross = Math.abs((xs[i] - xs[a]) * (ys[b] - ys[a]) - (ys[i] - ys[a]) * (xs[b] - xs[a]));
      if (cross > 1e-6 && (ab * bc * ca) / (2 * cross) >= lim) continue;
      bad++;
      for (let k = -6; k <= 6; k++) {
        const j = (i + k + n) % n;
        const l = (j - 3 + n) % n, m = (j + 3) % n;
        nx[j] = xs[j] * 0.5 + (xs[l] + xs[m]) * 0.25;
        ny[j] = ys[j] * 0.5 + (ys[l] + ys[m]) * 0.25;
      }
    }
    if (!bad) break;
    [xs, nx] = [nx, xs];
    [ys, ny] = [ny, ys];
  }
  return resample(Array.from(xs), Array.from(ys), SPACING);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Builds the track for a given day key (YYYY-MM-DD). Pure and deterministic.
 * The shape is a closed loop whose radius is a sum of a few random harmonics, so it
 * can never cross itself. It is smoothed until every corner is wide enough to drive.
 */
export function generateTrack(dayKey) {
  const cfg = dayConfig(dayKey);
  const sl = slideFor(dayKey);
  // slide-handling days (and test builds) also get twistier maps: fewer straights, more corners to drift
  const track = buildTrack(dayKey, cfg.v2 ? cfg : null, roadWidthFor(dayKey, cfg.v2, !!sl.on), !!sl.on && cfg.v2);
  // days before the cutover are untouched: forest, 3 laps, original generator
  track.v2 = cfg.v2;
  track.biome = cfg.biome;
  track.size = cfg.size;
  track.laps = cfg.v2 ? lapsForTrack(track.n) : 3;
  track.slide = sl.on;
  track.slideTest = sl.forced;
  track.scenery = generateScenery(track);
  // hills: only new days on hilly biomes; everything else has no terrain and drives exactly as before
  const hills = hillsFor(dayKey, cfg.biome, cfg.v2);
  track.terrain = hills ? buildTerrain(track, hills) : null;
  return track;
}

function buildTrack(dayKey, cfg = null, roadWidth = TRACK_WIDTH, twisty = false) {
  const minRadius = roadWidth > TRACK_WIDTH ? WIDE_MIN_RADIUS : MIN_RADIUS;
  const rng = mulberry32(hashString((cfg ? 'driftle2:' : 'driftle:') + dayKey));
  const dir = rng() < 0.5 ? 1 : -1;
  const size = cfg ? cfg.size : 1;
  const rx = (1750 + rng() * 300) * size;
  const ry = (1150 + rng() * 250) * size;
  const kmax = cfg ? 7 + Math.round((size - 1) * 3) : 7; // bigger maps get more corners, not just longer straights
  const harmonics = [];
  for (let k = 2; k <= kmax; k++) {
    harmonics.push({ k, amp: (0.45 / k) * (0.5 + rng()), phase: rng() * Math.PI * 2 });
  }
  // twisty days: extra small, fast wiggles that are NOT scaled back, so straights get bends in them
  const wig = [];
  if (twisty) for (let k = kmax + 2; k <= kmax + 9; k++) wig.push({ k, amp: (WIG / k) * (0.6 + 0.8 * rng()), phase: rng() * Math.PI * 2 });
  const adj = cfg && BIOMES[cfg.biome].adjectives ? BIOMES[cfg.biome].adjectives : ADJECTIVES;
  const nou = cfg && BIOMES[cfg.biome].nouns ? BIOMES[cfg.biome].nouns : NOUNS;
  const name = `${adj[Math.floor(rng() * adj.length)]} ${nou[Math.floor(rng() * nou.length)]}`;

  let best = null;
  const tries = [];
  if (twisty) tries.push([1, 1], [1, 0.65], [1, 0.4]);
  for (let sc = 1; sc >= 0.19; sc -= twisty ? 0.27 : 0.1) tries.push([sc, twisty ? 1 : 0]);
  if (twisty) for (let sc = 1; sc >= 0.19; sc -= 0.1) tries.push([sc, 0]); // last resort: the plain shape
  for (const [scale, wf] of tries) {
    const M = 2400;
    const dx = [];
    const dy = [];
    for (let i = 0; i < M; i++) {
      const th = (i / M) * Math.PI * 2;
      let r = 1;
      for (const h of harmonics) r += scale * h.amp * Math.sin(h.k * th + h.phase);
      for (const h of wig) r += wf * h.amp * Math.sin(h.k * th + h.phase);
      r = Math.min(1.35, Math.max(0.55, r));
      const ang = dir * th;
      dx.push(Math.cos(ang) * rx * r);
      dy.push(Math.sin(ang) * ry * r);
    }
    best = resample(dx, dy, SPACING);
    if (twisty) best = relaxTightSpots(best, minRadius);
    if (minTurnRadius(best.xs, best.ys) >= minRadius) break;
  }

  let { xs, ys } = best;
  const n = xs.length;

  // Put the start/finish line in the middle of the straightest stretch.
  const turn = new Float64Array(n);
  const tang = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tang[i] = Math.atan2(ys[j] - ys[i], xs[j] - xs[i]);
  }
  for (let i = 0; i < n; i++) turn[i] = Math.abs(wrapAngle(tang[i] - tang[(i - 1 + n) % n]));
  const W = 22;
  let bestStart = 0;
  let bestSum = Infinity;
  for (let s = 0; s < n; s++) {
    let sum = 0;
    for (let k = 0; k < W; k++) sum += turn[(s + k) % n];
    if (sum < bestSum) {
      bestSum = sum;
      bestStart = s;
    }
  }
  const shift = (bestStart + (W >> 1)) % n;
  xs = xs.slice(shift).concat(xs.slice(0, shift));
  ys = ys.slice(shift).concat(ys.slice(0, shift));

  const ang = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    ang[i] = Math.atan2(ys[b] - ys[a], xs[b] - xs[a]);
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    if (xs[i] < minX) minX = xs[i];
    if (xs[i] > maxX) maxX = xs[i];
    if (ys[i] < minY) minY = ys[i];
    if (ys[i] > maxY) maxY = ys[i];
  }
  const m = roadWidth;
  return {
    dayKey,
    name,
    dir,
    n,
    spacing: best.spacing,
    xs,
    ys,
    ang,
    width: roadWidth,
    halfWidth: roadWidth / 2,
    startIdx: n - 8, // the grid is 8 points (about 160px) behind the line
    length: n * best.spacing,
    bounds: { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m },
  };
}
