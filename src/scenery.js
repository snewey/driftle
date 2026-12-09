import { hashString, mulberry32 } from './rng.js';

// The trees and trackside buildings for a day. This list is the single source of truth:
// the 3D view draws from it and the driving sim collides with it, so what you see is what
// you hit. Pure data, no browser code, so it can also run in Node tests or on a server.

export const KERB_W = 14;
export const GRID_CELL = 100;

/** Numeric key for a grid cell, safe for the coordinate range of a track. */
export function cellKey(cx, cy) {
  return (cx + 4096) * 8192 + (cy + 4096);
}

export function generateScenery(track) {
  const T = track;
  const rng = mulberry32(hashString('scenery:' + T.dayKey));
  const trees = [];
  const taken = new Set();
  // Trees start just past the kerb, leaving a short strip of grass.
  const minD = T.halfWidth + KERB_W + 34;
  const minD2 = minD * minD;

  const mul = T.v2 ? Math.max(1, T.n / 600) : 1; // bigger maps get proportionally more props (old days: exactly 1)
  const forest = !T.slide && !(T.v2 && T.biome !== 'forest'); // the other biomes (and slide days) place their own props below
  for (let k = 0; k < (forest ? 9000 * mul : 0) && trees.length < 2800 * mul; k++) {
    const i = Math.floor(rng() * T.n);
    const side = rng() < 0.5 ? -1 : 1;
    const off = minD + Math.pow(rng(), 1.5) * 800;
    const a = T.ang[i];
    const x = T.xs[i] - Math.sin(a) * off * side + (rng() - 0.5) * 30;
    const z = T.ys[i] + Math.cos(a) * off * side + (rng() - 0.5) * 30;
    const kind = rng() < 0.62 ? 0 : 1; // 0 = pine, 1 = round tree
    const tree = { x, z, s: 0.8 + rng() * 0.95, r: rng() * 6.28, kind, c: rng(), l: (rng() - 0.5) * 0.09 };
    const cell = `${Math.floor(x / 46)},${Math.floor(z / 46)}`;
    if (taken.has(cell)) continue;
    if (Math.hypot(x - T.xs[0], z - T.ys[0]) < 270) continue; // keep the start area clear for the grandstand
    let ok = true;
    for (let j = 0; j < T.n; j++) {
      const dx = x - T.xs[j];
      const dz = z - T.ys[j];
      if (dx * dx + dz * dz < minD2) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    taken.add(cell);
    trees.push(tree);
  }

  // new biomes (not the forest) place their own props instead of trees
  if (T.slide) trees.push(...generateBiomeProps(T, minD, 'canyon')); // slide days: a mountain pass, whatever the biome
  else if (T.v2 && T.biome !== 'forest') trees.push(...generateBiomeProps(T, minD));

  // Everything solid, as circles: x, y (the sim's y is the world's z), radius.
  const sx = [];
  const sy = [];
  const sr = [];
  for (const t of trees) {
    sx.push(t.x);
    sy.push(t.z);
    sr.push((PROP_RADIUS[t.kind] ?? 5.5) * t.s); // trunk / footprint, a little generous
  }

  // Start gantry posts and grandstand, in the track's local frame at the start line
  // (+lx along the road, +lz to its right). The 3D view builds these same shapes.
  const a0 = T.ang[0];
  const toWorld = (lx, lz) => [
    T.xs[0] + Math.cos(a0) * lx - Math.sin(a0) * lz,
    T.ys[0] + Math.sin(a0) * lx + Math.cos(a0) * lz,
  ];
  const span = T.width + 44;
  for (const lz of [-span / 2, span / 2]) {
    const [x, y] = toWorld(0, lz);
    sx.push(x);
    sy.push(y);
    sr.push(6);
  }
  for (let lx = -30; lx <= 170; lx += 25) {
    const [x, y] = toWorld(lx, T.halfWidth + KERB_W + 70);
    sx.push(x);
    sy.push(y);
    sr.push(22);
  }

  const grid = new Map();
  for (let i = 0; i < sx.length; i++) {
    const key = cellKey(Math.floor(sx[i] / GRID_CELL), Math.floor(sy[i] / GRID_CELL));
    const list = grid.get(key);
    if (list) list.push(i);
    else grid.set(key, [i]);
  }
  return { trees, solids: { x: sx, y: sy, r: sr, n: sx.length }, grid, cell: GRID_CELL };
}

// ---- biome props -------------------------------------------------------------------------
// Prop kinds. 0 and 1 are the forest's pine and round tree. Each kind's value is its collision
// radius at scale 1 (a circle: the sim only knows circles). The 3D view draws the same kinds.
export const PROP_RADIUS = {
  0: 5.5, 1: 5.5,
  10: 40, 11: 40, 12: 40, 13: 3.5, // neon city: low / mid / tall building, street lamp
  20: 5, 21: 17, 22: 52, // desert: cactus, boulder, butte
  30: 5.5, 31: 15, 32: 8, // snow: snowy pine, rock, snowman
  40: 4, 41: 16, 42: 16, // coast: palm, rock, beach hut
  50: 34, 51: 34, 52: 34, 53: 10, // docks: container stack 1 / 2 / 3 high, crane
  60: 4, 61: 17, 62: 3, // canyon (slide days): dead tree, boulder, dry shrub
};

// kind, weight, scale range, extra distance from the road edge, how far out they may spread
const BIOME_MIX = {
  neon: { count: 700, items: [[10, 3, 0.85, 1.4, 6, 700], [11, 3, 0.85, 1.4, 6, 700], [12, 2, 0.85, 1.3, 10, 800]] },
  desert: { count: 1500, items: [[20, 6, 0.8, 1.7, 0, 800], [21, 5, 0.8, 1.7, 0, 800], [22, 1, 0.9, 1.7, 160, 900]] },
  snow: { count: 2200, items: [[30, 10, 0.8, 1.7, 0, 800], [31, 2, 0.8, 1.6, 0, 800], [32, 0.25, 1, 1.2, 0, 300]] },
  coast: { count: 900, items: [[40, 7, 0.9, 1.5, 0, 800], [41, 2, 0.8, 1.6, 0, 800], [42, 0.7, 0.9, 1.3, 20, 600]] },
  canyon: { count: 1100, items: [[60, 3, 0.8, 1.6, 0, 700], [61, 4, 0.8, 1.9, 0, 700], [62, 6, 0.8, 1.5, 0, 500]] },
  docks: { count: 650, items: [[50, 4, 0.9, 1.2, 6, 650], [51, 3, 0.9, 1.2, 6, 650], [52, 2, 0.9, 1.2, 6, 650], [53, 0.5, 1, 1.4, 40, 700]] },
};

function generateBiomeProps(T, minD, biome = T.biome) {
  const mix = BIOME_MIX[biome];
  if (!mix) return [];
  const rng = mulberry32(hashString('props:' + biome + ':' + T.dayKey));
  const mul = Math.max(1, T.n / 600);
  const out = [];
  const placed = new Map(); // coarse grid of placed circles so props never overlap each other
  const CELL = 120;
  const near = (x, z, r) => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = placed.get(cellKey(cx + a, cz + b));
        if (!list) continue;
        for (const q of list) if (Math.hypot(x - q.x, z - q.z) < r + q.r + 6) return true;
      }
    }
    return false;
  };
  const add = (x, z, r) => {
    const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    const list = placed.get(key);
    if (list) list.push({ x, z, r });
    else placed.set(key, [{ x, z, r }]);
  };
  const farFromRoad = (x, z, need) => {
    const need2 = need * need;
    for (let j = 0; j < T.n; j++) {
      const dx = x - T.xs[j];
      const dz = z - T.ys[j];
      if (dx * dx + dz * dz < need2) return false;
    }
    return true;
  };
  const totalW = mix.items.reduce((s, it) => s + it[1], 0);
  const want = Math.round(mix.count * mul);
  for (let k = 0; k < want * 5 && out.length < want; k++) {
    let pick = rng() * totalW;
    let item = mix.items[0];
    for (const it of mix.items) {
      pick -= it[1];
      if (pick <= 0) {
        item = it;
        break;
      }
    }
    const [kind, , s0, s1, extra, range] = item;
    const s = s0 + rng() * (s1 - s0);
    const rad = PROP_RADIUS[kind] * s;
    const i = Math.floor(rng() * T.n);
    const side = rng() < 0.5 ? -1 : 1;
    const off = minD - 34 + 34 + rad * 0.9 + extra + Math.pow(rng(), 1.4) * range;
    const a = T.ang[i];
    const x = T.xs[i] - Math.sin(a) * off * side + (rng() - 0.5) * 20;
    const z = T.ys[i] + Math.cos(a) * off * side + (rng() - 0.5) * 20;
    const prop = { x, z, s, r: rng() * 6.28, kind, c: rng(), l: (rng() - 0.5) * 0.09 };
    if (Math.hypot(x - T.xs[0], z - T.ys[0]) < 300) continue; // start area stays clear for the grandstand
    if (near(x, z, rad)) continue;
    if (!farFromRoad(x, z, T.halfWidth + KERB_W + 20 + rad)) continue;
    add(x, z, rad);
    out.push(prop);
  }

  // neon city: street lamps along both kerbs
  if (biome === 'neon') {
    const off = T.halfWidth + KERB_W + 10;
    for (let i = 0, n = 0; i < T.n; i += 8, n++) {
      const side = n % 2 ? -1 : 1;
      const a = T.ang[i];
      const x = T.xs[i] - Math.sin(a) * off * side;
      const z = T.ys[i] + Math.cos(a) * off * side;
      if (Math.hypot(x - T.xs[0], z - T.ys[0]) < 330) continue;
      if (near(x, z, 3.5)) continue;
      add(x, z, 3.5);
      out.push({ x, z, s: 1, r: a, kind: 13, c: rng(), l: 0 });
    }
  }
  return out;
}
