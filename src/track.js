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
export const SLIDE_CUTOVER = '2026-12-13';
export function slideFor(dayKey) {
  // mode: false (old handling), 'slide' (kinematic auto-slide) or 'rally' (tyre-model rally handling)
  let force = null;
  const norm = (v) => (v === 'rally' || v === 'tyre' ? v : v === true || v === '1' || v === 'slide' ? 'slide' : v === false || v === '0' ? false : null);
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('slide') : null;
    force = norm(q);
    if (force === null && typeof window !== 'undefined') force = norm(window.__SLIDE_FORCE); // set by the in-Claude test page
  } catch (_) { /* no address bar (tests, node) */ }
  const def = dayKey >= SLIDE_CUTOVER ? 'rally' : false;
  return { on: force === null ? def : force, forced: force !== null && force !== def };
}
export const STABLE_START_FROM = '2026-12-14'; // see buildTrack: engine-independent start line
const LEGACY_STABLE_DAY = '2026-12-13';
export const SLIDE_MIN_SIZE = 2.6; // slide days: always a big one-lap map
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
function relaxTightSpots(path, minRadius, maxIt = 900) {
  const n = path.xs.length;
  let xs = Float64Array.from(path.xs);
  let ys = Float64Array.from(path.ys);
  let nx = new Float64Array(n);
  let ny = new Float64Array(n);
  const lim = minRadius * 1.03;
  for (let it = 0; it < maxIt; it++) {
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

/** Closest approach between parts of the loop that are far apart along the road (same check the tests make). */
function loopGap(xs, ys, spacing, width) {
  const n = xs.length;
  const gapIdx = Math.ceil((width * 3) / spacing);
  let min = Infinity;
  for (let a = 0; a < n; a += 3) {
    for (let b = a + gapIdx; b < n; b += 3) {
      if (n - (b - a) < gapIdx) continue;
      const d = Math.hypot(xs[a] - xs[b], ys[a] - ys[b]);
      if (d < min) min = d;
    }
  }
  return min;
}

/** How many sharp U-turns (more than ~130 degrees within 600px) a path has. */
function countHairpins(xs, ys, spacing) {
  const n = xs.length;
  const k = Math.round(640 / spacing);
  const tang = (i) => Math.atan2(ys[(i + 1) % n] - ys[i], xs[(i + 1) % n] - xs[i]);
  let count = 0;
  let cool = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(wrapAngle(tang((i + k) % n) - tang(i)));
    if (cool > 0) cool--;
    else if (d > 2.3) {
      count++;
      cool = k;
    }
  }
  return count;
}

/**
 * Hairpins: "fingers". At a few nearly-straight bits of the ordinary smooth loop the road is sent out along a
 * narrow finger of land, turns right round at the tip (a hairpin) and comes back down the other side to rejoin
 * the loop exactly where the old road would have been. Nothing downstream moves, so the loop still joins up and
 * the rest of the map is untouched. Seeded tries; the first with wide-enough corners, clear gaps, enough
 * hairpins and a lap of the right length wins. Same day, same map, every time.
 */
/**
 * Where a finger meets the loop, the road's direction may differ a little from the finger's. Turn the finger's own
 * direction gently (over its first and last ~400px) so it leaves and rejoins the loop pointing exactly the way the
 * road does, then spread the small position error evenly along the finger. No kink, and the loop is not touched.
 */
function blendJoins(base, tang, f, n0) {
  const A = [base.xs[f.sIdx], base.ys[f.sIdx]];
  const B = [base.xs[f.eIdx], base.ys[f.eIdx]];
  const inner = f.pts.slice();
  while (inner.length && Math.hypot(inner[inner.length - 1][0] - B[0], inner[inner.length - 1][1] - B[1]) < 3) inner.pop(); // the finger already ends on the loop
  const P = [A, ...inner, B];
  const M = P.length - 1;
  const h = new Array(M);
  const L = new Array(M);
  for (let k = 0; k < M; k++) {
    h[k] = Math.atan2(P[k + 1][1] - P[k][1], P[k + 1][0] - P[k][0]);
    L[k] = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
  }
  const dS = wrapAngle(tang(f.sIdx) - h[0]);
  const dE = wrapAngle(tang((f.eIdx - 1 + n0) % n0) - h[M - 1]);
  const FADE = 20;
  const fade = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const out = [];
  let x = A[0], y = A[1];
  const pts = [];
  for (let k = 0; k < M; k++) {
    const hk = h[k] + dS * fade(1 - k / FADE) + dE * fade(1 - (M - 1 - k) / FADE);
    x += Math.cos(hk) * L[k];
    y += Math.sin(hk) * L[k];
    pts.push([x, y]);
  }
  const ex = B[0] - x, ey = B[1] - y; // where the road ended up versus where the loop actually resumes
  for (let k = 0; k < M - 1; k++) out.push([pts[k][0] + (ex * (k + 1)) / M, pts[k][1] + (ey * (k + 1)) / M]);
  return out;
}

const FINGER_W = 500; // distance between the two sides of a finger (px): the tip is a half circle of radius 250
function addFingers(base, rng, minRadius, roadWidth, lenLo, lenHi) {
  const n0 = base.xs.length;
  const sp = base.spacing;
  const Rt = FINGER_W / 2;
  const half = Math.ceil((Rt + minRadius + 90) / sp); // fillets (where a finger leaves and rejoins the loop) end up about minRadius + 28 wide // samples of the old road replaced on each side of the centre
  const tang = (k) => Math.atan2(base.ys[(k + 1) % n0] - base.ys[k], base.xs[(k + 1) % n0] - base.xs[k]);
  const need = roadWidth + 2 * 14 + 70 + 30;
  const arcPts = (cx, cy, r, a0, turn, out) => {
    const steps = Math.max(2, Math.round((Math.abs(turn) * r) / sp));
    for (let t = 1; t <= steps; t++) {
      const a = a0 + (turn * t) / steps;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  // a finger in a frame where the road runs along +x and the finger points to +y; side flips it to the other side
  const fingerShape = (H, a) => {
    const Rf = a - Rt; // the fillets fill whatever width the join leaves, so the legs meet them exactly
    const pts = [];
    const legTop = H - Rt;
    arcPts(-a, Rf, Rf, -Math.PI / 2, Math.PI / 2, pts); // fillet up onto the first leg
    const x1 = -Rt;
    for (let y = Rf + sp; y < legTop; y += sp) pts.push([x1, y]);
    arcPts(0, legTop, Rt, Math.PI, -Math.PI, pts); // the tip: a half circle turning right
    for (let y = legTop - sp; y > Rf; y -= sp) pts.push([Rt, y]);
    arcPts(a, Rf, Rf, Math.PI, Math.PI / 2, pts); // fillet back down onto the road
    return pts;
  };
  let fallback = null;
  for (let attempt = 0; attempt < 130; attempt++) {
    const count = 6 + (attempt % 3); // 6-8 hairpins
    const spots = [];
    let bad = false;
    const slot = n0 / count;
    const off = Math.floor(rng() * n0);
    for (let c = 0; c < count && !bad; c++) {
      const k0 = Math.floor(off + slot * (c + 0.15 + rng() * 0.3));
      // the straightest nearby place to splice in: base road direction matches at both ends of the finger
      let i = -1, bi = Infinity;
      for (let q = 0; q < slot * 0.5; q++) {
        const m = (k0 + q) % n0;
        const sIdx = (m - half + n0) % n0, eIdx = (m + half) % n0;
        const chord = Math.atan2(base.ys[eIdx] - base.ys[sIdx], base.xs[eIdx] - base.xs[sIdx]);
        const d = Math.max(Math.abs(wrapAngle(tang(sIdx) - chord)), Math.abs(wrapAngle(tang((eIdx - 1 + n0) % n0) - chord)));
        if (d < bi) { bi = d; i = m; }
      }
      if (i < 0 || bi > 0.4) { bad = true; break; }
      spots.push({ i, H: 950 + rng() * 800, side: rng() < 0.5 ? 1 : -1 });
    }
    if (bad) continue;
    spots.sort((p, q) => p.i - q.i);
    // build each finger's points in world coordinates, trying the other side if the first one hits other road
    const placed = [];
    const probesOf = (sp0, side) => {
      const sIdx = (sp0.i - half + n0) % n0, eIdx = (sp0.i + half) % n0;
      const A = [base.xs[sIdx], base.ys[sIdx]], B = [base.xs[eIdx], base.ys[eIdx]];
      const cx = (A[0] + B[0]) / 2, cy = (A[1] + B[1]) / 2;
      const ch = Math.atan2(B[1] - A[1], B[0] - A[0]);
      const a = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2;
      const local = fingerShape(sp0.H, a).map(([x, y]) => [x, y * side]);
      // mirror flips the turn direction, which is fine for the picture but the points stay in order
      const cs = Math.cos(ch), sn = Math.sin(ch);
      return { sIdx, eIdx, pts: local.map(([x, y]) => [cx + x * cs - y * sn, cy + x * sn + y * cs]) };
    };
    for (const sp0 of spots) {
      let ok = false;
      for (const side of [sp0.side, -sp0.side]) {
        const f = probesOf(sp0, side);
        let hit = false;
        for (let q = 0; q < f.pts.length && !hit; q += 2) {
          const [x, y] = f.pts[q];
          for (let m = 0; m < n0; m += 2) {
            const dm = Math.min(Math.abs(m - sp0.i), n0 - Math.abs(m - sp0.i));
            if (dm < half + 45) continue; // the stretch it replaces and its immediate neighbours
            if (Math.hypot(base.xs[m] - x, base.ys[m] - y) < need) { hit = true; break; }
          }
          if (hit) break;
          for (const o of placed) {
            for (let r = 0; r < o.pts.length; r += 2) if (Math.hypot(o.pts[r][0] - x, o.pts[r][1] - y) < need) { hit = true; break; }
            if (hit) break;
          }
        }
        if (!hit) { placed.push(f); ok = true; break; }
      }
      if (!ok) { bad = true; break; }
    }
    if (bad) continue;
    // splice them in
    const xs = [];
    const ys = [];
    let k = 0;
    placed.sort((p, q) => p.sIdx - q.sIdx);
    let wrapBad = false;
    for (const f of placed) {
      if (f.sIdx < k || f.eIdx < f.sIdx) { wrapBad = true; break; }
      for (; k < f.sIdx; k++) { xs.push(base.xs[k]); ys.push(base.ys[k]); }
      for (const [x, y] of blendJoins(base, tang, f, n0)) { xs.push(x); ys.push(y); }
      k = f.eIdx;
    }
    if (wrapBad) continue;
    for (; k < n0; k++) { xs.push(base.xs[k]); ys.push(base.ys[k]); }
    const path = resample(xs, ys, SPACING);
    if (minTurnRadius(path.xs, path.ys) < minRadius * 0.96) continue;
    if (loopGap(path.xs, path.ys, path.spacing, roadWidth) <= roadWidth + 2 * 14 + 70) continue;
    const hp = countHairpins(path.xs, path.ys, path.spacing);
    const len = path.spacing * path.xs.length;
    if (hp >= 5 && len >= lenLo && len <= lenHi) return path;
    const score = (hp >= 5 ? 0 : 1e5) + Math.abs(len - (lenLo + lenHi) / 2);
    if (hp >= 2 && (!fallback || score < fallback.score)) fallback = Object.assign(path, { score });
  }
  return fallback;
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
  let cfg = dayConfig(dayKey);
  const sl = slideFor(dayKey);
  const big = !!sl.on && cfg.v2;
  // slide days (and test builds): big one-lap maps with hairpins and hills; twisty, few straights
  if (big) cfg = { ...cfg, size: SLIDE_MIN_SIZE };
  const track = buildTrack(dayKey, cfg.v2 ? cfg : null, roadWidthFor(dayKey, cfg.v2, !!sl.on), big);
  // days before the cutover are untouched: forest, 3 laps, original generator
  track.v2 = cfg.v2;
  track.biome = cfg.biome;
  track.size = cfg.size;
  track.laps = big ? 1 : cfg.v2 ? lapsForTrack(track.n) : 3;
  track.slide = sl.on;
  track.slideTest = sl.forced;
  track.scenery = generateScenery(track);
  // hills: only new days on hilly biomes; everything else has no terrain and drives exactly as before
  const hills = hillsFor(dayKey, cfg.biome, cfg.v2, big);
  track.terrain = hills ? buildTerrain(track, hills) : null;
  return track;
}

function buildTrack(dayKey, cfg = null, roadWidth = TRACK_WIDTH, twisty = false, fit = 1, depth = 0, calm = false) {
  const minRadius = roadWidth > TRACK_WIDTH ? WIDE_MIN_RADIUS : MIN_RADIUS;
  const rng = mulberry32(hashString((cfg ? 'driftle2:' : 'driftle:') + dayKey));
  const dir = rng() < 0.5 ? 1 : -1;
  const size = cfg ? cfg.size : 1;
  const rx = (1750 + rng() * 300) * size * fit;
  const ry = (1150 + rng() * 250) * size * fit;
  const kmax = cfg ? 7 + Math.round((size - 1) * 3) : 7; // bigger maps get more corners, not just longer straights
  const harmonics = [];
  for (let k = 2; k <= kmax; k++) {
    harmonics.push({ k, amp: (0.45 / k) * (0.5 + rng()), phase: rng() * Math.PI * 2 });
  }
  // twisty days: extra small, fast wiggles that are NOT scaled back, so straights get bends in them
  const wig = [];
  if (twisty) for (let k = kmax + 2; k <= kmax + 9; k++) wig.push({ k, amp: (WIG / k) * (0.6 + 0.8 * rng()) * (calm ? 0.25 : 1), phase: rng() * Math.PI * 2 });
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
    if (twisty) best = relaxTightSpots(best, minRadius + 20);
    if (minTurnRadius(best.xs, best.ys) >= minRadius) break;
  }

  if (twisty) {
    // aim for a 1:00-1:10 lap (30-35k px of road); fingers add length, so the plain loop is redrawn smaller or bigger first
    const baseLen = best.spacing * best.xs.length;
    const want = 17500;
    if (depth < 2 && Math.abs(baseLen - want) > 1500) return buildTrack(dayKey, cfg, roadWidth, twisty, fit * (want / baseLen), depth + 1, calm);
    const withFingers = addFingers(best, rng, minRadius, roadWidth, 30000, 35500);
    // a base road too bendy to splice hairpins into: redraw it calmer (the hairpins will supply the corners)
    if (!withFingers && !calm) return buildTrack(dayKey, cfg, roadWidth, twisty, fit, 0, true);
    best = withFingers || best;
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
  const windowSum = (s0) => {
    let sum = 0;
    for (let k = 0; k < W; k++) sum += turn[(s0 + k) % n];
    return sum;
  };
  // Start/finish line: the straightest stretch. On a long straight the sums are all ~0, so which start comes out lowest
  // used to depend on the JavaScript engine's last-bit rounding (the server, which re-plays runs to check them, could end up
  // with a start line a few points away from the browsers'). So:
  //  - from STABLE_START_FROM: sums are rounded to 1e-9 and the LAST tied start wins (the same on every engine)
  //  - 2026-12-13 (already driven before this fix): the old pick, then walk to the end of its tied run (matches what browsers drove)
  //  - earlier days: the original rule, untouched
  const stable = dayKey >= STABLE_START_FROM;
  let bestStart = 0;
  let bestSum = Infinity;
  for (let s = 0; s < n; s++) {
    let sum = windowSum(s);
    if (stable) sum = Math.round(sum * 1e9);
    if (stable ? sum <= bestSum : sum < bestSum) {
      bestSum = sum;
      bestStart = s;
    }
  }
  if (dayKey === LEGACY_STABLE_DAY) {
    let guard = 0;
    while (guard++ < n && windowSum((bestStart + 1) % n) <= bestSum + 1e-9) bestStart = (bestStart + 1) % n;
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
