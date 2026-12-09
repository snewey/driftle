import { hashString, mulberry32 } from './rng.js';
import { KERB_W } from './scenery.js';

// Hills. A height field over the whole map: the road follows an elevation profile along its
// centreline (no banking, so the road is always flat side to side), and the land around it blends
// out from the road height into rolling hills.
//
// Gameplay: the sim reads `terrain.grade` (rise per unit of road) and slopes push the car, so
// downhills are faster and uphills slower. Everything else (the 3D ground, trees, cars, camera)
// reads `heightAt`, so what you see matches what you drive on.
//
// IMPORTANT: days before HILLS_CUTOVER, and the flat biomes, have no terrain at all (track.terrain is
// null) and behave exactly as they always did. Never move HILLS_CUTOVER earlier than a day that has
// already been played.

export const HILLS_CUTOVER = '2026-12-04';
export const GRAVITY = 650; // how hard a slope pulls the car (px/s^2 per unit of grade)

// amp: biggest rise/fall of the road (px). grade: steepest road slope allowed. land: height of the hills around it.
export const HILLY_BIOMES = {
  forest: { amp: 150, grade: 0.09, land: 260 },
  desert: { amp: 190, grade: 0.1, land: 380 },
  snow: { amp: 260, grade: 0.12, land: 560 },
};

// The preview build (never the live game) turns hills on for every new-style day so they can be tested early.
const FORCE = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_PREVIEW === '1';

// Slide days: big mountain roads, whatever the biome. Steep long climbs and drops, tall land around.
// terrace: the land steps up in cliffs and benches, like canyon rock; fall: how quickly the land rises beside the road
export const BIG_HILLS = { amp: 520, grade: 0.15, land: 980, terrace: 6, fall: 380 };

export function hillsFor(dayKey, biome, v2, big = false) {
  if (big && v2) return BIG_HILLS;
  if (!v2 || !HILLY_BIOMES[biome]) return null;
  if (dayKey < HILLS_CUTOVER && !FORCE) return null;
  return HILLY_BIOMES[biome];
}

const smooth = (x) => {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
};

// ---- cheap seeded 2D value noise ---------------------------------------------
function makeNoise(seed) {
  const rng = mulberry32(hashString(seed));
  const S = 256;
  const tab = new Float32Array(S * S);
  for (let i = 0; i < tab.length; i++) tab[i] = rng() * 2 - 1;
  const at = (ix, iy) => tab[((iy & 255) << 8) | (ix & 255)];
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** Builds the terrain for a track. Cheap part (elev, grade) now, the big height grid on first use. */
export function buildTerrain(T, cfg) {
  const n = T.n;
  const rng = mulberry32(hashString('hills:' + T.dayKey));
  const harm = [];
  for (let k = 2; k <= 9; k++) harm.push({ k, a: (1 / Math.pow(k, 2.0)) * (0.4 + rng()), p: rng() * Math.PI * 2 });

  // road elevation along the centreline; flat around the start/finish so the gantry and stand sit level
  const raw = new Float64Array(n);
  const ramp = Math.max(800, n * T.spacing * 0.08); // longer maps ease in over a longer distance, so the start never needs a steep ramp
  let maxAbs = 1e-9;
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (const h of harm) e += h.a * Math.sin((2 * Math.PI * h.k * i) / n + h.p);
    const s = Math.min(i, n - i) * T.spacing;
    e *= smooth((s - 300) / ramp); // dead level for 300px each side of the line (gantry and stand), then eases in
    raw[i] = e;
    if (Math.abs(e) > maxAbs) maxAbs = Math.abs(e);
  }
  let scale = cfg.amp / maxAbs;
  const gradeOf = (arr, i) => (arr[(i + 1) % n] - arr[(i - 1 + n) % n]) / (2 * T.spacing);
  let maxG = 0;
  for (let i = 0; i < n; i++) maxG = Math.max(maxG, Math.abs(gradeOf(raw, i)) * scale);
  if (maxG > cfg.grade) scale *= cfg.grade / maxG; // short tracks get gentler hills so the slope never gets steeper than allowed

  // everything sits at or above the flat outer ground (height 0), so no valley can ever dip below it
  let minRaw = Infinity;
  for (let i = 0; i < n; i++) minRaw = Math.min(minRaw, raw[i] * scale);
  const elev = new Float32Array(n);
  for (let i = 0; i < n; i++) elev[i] = raw[i] * scale - minRaw;
  const grade = new Float32Array(n);
  for (let i = 0; i < n; i++) grade[i] = gradeOf(elev, i);

  let grid = null;
  const terrain = {
    cfg,
    elev,
    grade,
    get grid() {
      return grid || (grid = buildGrid(T, cfg, elev));
    },
    /** Ground height at a world position (x, z). Bilinear on the same grid the 3D ground is built from. */
    heightAt(x, z) {
      const g = terrain.grid;
      const fx = (x - g.x0) / g.cell;
      const fz = (z - g.z0) / g.cell;
      if (fx < 0 || fz < 0 || fx >= g.nx - 1 || fz >= g.nz - 1) return 0;
      const ix = Math.floor(fx);
      const iz = Math.floor(fz);
      const tx = fx - ix;
      const tz = fz - iz;
      const h = g.h;
      const i0 = iz * g.nx + ix;
      const a = h[i0] + (h[i0 + 1] - h[i0]) * tx;
      const b = h[i0 + g.nx] + (h[i0 + g.nx + 1] - h[i0 + g.nx]) * tx;
      return a + (b - a) * tz;
    },
  };
  return terrain;
}

function buildGrid(T, cfg, elev) {
  const n = T.n;
  const margin = 2600;
  const x0 = T.bounds.minX - margin;
  const z0 = T.bounds.minY - margin;
  const x1 = T.bounds.maxX + margin;
  const z1 = T.bounds.maxY + margin;
  const cell = Math.max(70, Math.sqrt(((x1 - x0) * (z1 - z0)) / 30000));
  const nx = Math.ceil((x1 - x0) / cell) + 1;
  const nz = Math.ceil((z1 - z0) / cell) + 1;
  const h = new Float32Array(nx * nz);

  // bucket the centreline so each ground point only looks at nearby road
  const B = 450;
  const buckets = new Map();
  const key = (bx, bz) => bx * 100003 + bz;
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(T.xs[i] / B), Math.floor(T.ys[i] / B));
    let l = buckets.get(k);
    if (!l) buckets.set(k, (l = []));
    l.push(i);
  }

  const core = T.halfWidth + KERB_W + 14; // flat across the road and kerbs
  const fall = cfg.fall || 520; // distance over which the land blends from road height into hills
  const noise = makeNoise('land:' + T.dayKey);
  const sx = T.xs[0];
  const sz = T.ys[0];
  const start = elev[0];

  for (let iz = 0; iz < nz; iz++) {
    const z = z0 + iz * cell;
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + ix * cell;
      // nearest point on the road (to blend height and measure distance)
      let bd = Infinity;
      let be = 0;
      const bx = Math.floor(x / B);
      const bz = Math.floor(z / B);
      for (let ox = -2; ox <= 2; ox++) {
        for (let oz = -2; oz <= 2; oz++) {
          const l = buckets.get(key(bx + ox, bz + oz));
          if (!l) continue;
          for (let q = 0; q < l.length; q++) {
            const j = l[q];
            const j2 = (j + 1) % n;
            const ax = T.xs[j];
            const az = T.ys[j];
            const dx = T.xs[j2] - ax;
            const dz = T.ys[j2] - az;
            let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = x - (ax + dx * t);
            const ez = z - (az + dz * t);
            const d2 = ex * ex + ez * ez;
            if (d2 < bd) {
              bd = d2;
              be = elev[j] + (elev[j2] - elev[j]) * t;
            }
          }
        }
      }
      const d = Math.sqrt(bd);
      const w = smooth((d - core) / fall); // 0 on the road, 1 out in the hills
      // rolling hills, 0 to cfg.land high
      let t01 = (noise(x / 900, z / 900) * 0.6 + noise(x / 380 + 17, z / 380 + 5) * 0.3 + noise(x / 160 + 3, z / 160 + 41) * 0.1 + 1) / 2;
      if (cfg.terrace) {
        // benches and cliffs: flat steps joined by short steep faces
        const sv = t01 * cfg.terrace;
        const f = Math.floor(sv);
        t01 = (f + smooth((sv - f - 0.5) / 0.5)) / cfg.terrace;
      }
      const land = t01 * cfg.land;
      const level = smooth((Math.hypot(x - sx, z - sz) - 300) / 700); // level ground around the start and grandstand
      const lnd = start + (land - start) * level;
      let hh = be * (1 - w) + lnd * w;
      const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
      hh *= smooth(edge / 1300); // fades to the flat outer ground
      h[iz * nx + ix] = hh;
    }
  }
  return { x0, z0, cell, nx, nz, h };
}
