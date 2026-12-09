import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './rng.js';

// The slide-day look: a warm sunset mountain pass like a dirt-rally game. Faceted low-poly rock walls and
// drops either side of the road, pale dusty ground, dead trees, dry shrubs and boulders. Drawn from code.
// Only used when track.slide is on, so every earlier day looks exactly as it did.

export const CANYON_THEME = {
  name: 'Canyon sunset', skyTop: '#8a72b0', skyMid: '#eaa89c', horizon: '#f8cfa8', sun: '#ffd3a0', sunI: 2.3,
  hemiSky: '#ffdcc8', hemiGround: '#a8694a', hemiI: 1.2, sunEl: 17, sunAz: 215,
  ground: '#d9a27a', groundKind: 'sand', mount: '#c98a62', mountH: 0.8, cloud: 0.55,
  fogNear: 1100, fogFar: 6200,
};

// rock palette: pale sand on the flat tops, orange and rust on the slopes
const SAND = ['#ecc79e', '#e6bb92', '#f0cfa8'];
const ORANGE = ['#dc9058', '#d4824c', '#e29b64'];
const RUST = ['#b95c3a', '#a9503a', '#c46a44', '#94483a'];
const col = (hex) => new THREE.Color(hex);

/** The ground: one triangle per face, each its own flat colour, so it reads as faceted low-poly rock. */
export function buildCanyonTerrain(R) {
  const g = R.terrain.grid;
  const rng = mulberry32(7741);
  const H = (ix, iz) => g.h[iz * g.nx + ix];
  const X = (ix) => g.x0 + ix * g.cell;
  const Z = (iz) => g.z0 + iz * g.cell;
  const tris = (g.nx - 1) * (g.nz - 1) * 2;
  const pos = new Float32Array(tris * 9);
  const colr = new Float32Array(tris * 9);
  const sand = SAND.map(col), orange = ORANGE.map(col), rust = RUST.map(col);
  const tmp = new THREE.Color();
  let q = 0;
  const face = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    pos.set([ax, ay, az, bx, by, bz, cx, cy, cz], q * 9);
    // slope from the face normal
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    const slope = 1 - Math.abs(ny / len); // 0 flat .. 1 vertical
    const h = (ay + by + cy) / 3;
    const r = rng();
    const pick = (list) => list[Math.floor(rng() * list.length)];
    if (slope < 0.06) tmp.copy(pick(sand));
    else if (slope < 0.22) tmp.copy(pick(sand)).lerp(pick(orange), (slope - 0.06) / 0.16);
    else tmp.copy(pick(orange)).lerp(pick(rust), Math.min(1, (slope - 0.22) / 0.3));
    // rock strata: a faint band every so often as you go up
    const band = 0.5 + 0.5 * Math.sin(h * 0.045);
    tmp.offsetHSL(0, 0, (band - 0.5) * 0.05 + (r - 0.5) * 0.07);
    for (let k = 0; k < 3; k++) colr.set([tmp.r, tmp.g, tmp.b], q * 9 + k * 3);
    q++;
  };
  for (let iz = 0; iz < g.nz - 1; iz++) {
    for (let ix = 0; ix < g.nx - 1; ix++) {
      const x0 = X(ix), x1 = X(ix + 1), z0 = Z(iz), z1 = Z(iz + 1);
      const a = H(ix, iz), b = H(ix + 1, iz), c = H(ix, iz + 1), d = H(ix + 1, iz + 1);
      // alternate the split so the facets do not all lean the same way
      if ((ix + iz) & 1) {
        face(x0, a, z0, x0, c, z1, x1, b, z0);
        face(x1, b, z0, x0, c, z1, x1, d, z1);
      } else {
        face(x0, a, z0, x0, c, z1, x1, d, z1);
        face(x0, a, z0, x1, d, z1, x1, b, z0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Dead trees, dry shrubs and boulders from the shared scenery list (kinds 60, 61, 62). */
export function buildCanyonProps(R, T) {
  const byKind = new Map();
  for (const p of T.scenery.trees) {
    if (!byKind.has(p.kind)) byKind.set(p.kind, []);
    byKind.get(p.kind).push(p);
  }
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  const add = (kind, geo, mat, tint, noShadow) => {
    const props = byKind.get(kind);
    if (!props || !props.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, props.length);
    props.forEach((p, i) => {
      dummy.position.set(p.x, R.hy(p.x, p.z), p.z);
      dummy.rotation.set((p.l || 0) * 1.5, p.r, 0);
      dummy.scale.set(p.s, p.s * (0.9 + (i % 5) * 0.06), p.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (tint) {
        c.set(tint[Math.floor(p.c * tint.length)]).offsetHSL(0, 0, p.l);
        mesh.setColorAt(i, c);
      }
    });
    mesh.castShadow = !noShadow;
    mesh.frustumCulled = false;
    R.scene.add(mesh);
  };
  const lam = (o) => new THREE.MeshLambertMaterial({ flatShading: true, ...o });
  const noIdx = (g) => (g.index ? g.toNonIndexed() : g);
  const merge = (parts) => mergeGeometries(parts.map(noIdx));

  // dead tree: a tall bare trunk with a few angled branches
  const limb = (len, x, y, rz, ry) => new THREE.CylinderGeometry(0.9, 1.7, len, 5).translate(0, len / 2, 0).rotateZ(rz).rotateY(ry).translate(x, y, 0);
  const tree = merge([
    new THREE.CylinderGeometry(1.8, 4.2, 62, 6).translate(0, 31, 0),
    limb(26, 0, 30, -0.9, 0),
    limb(22, 0, 42, 0.8, 1.6),
    limb(18, 0, 52, -0.7, 3.1),
    limb(14, 0, 22, 0.9, 4.4),
  ]);
  add(60, tree, lam({}), ['#5a463c', '#6a5446', '#4a3a34']);

  const rock = new THREE.DodecahedronGeometry(20, 0).scale(1, 0.75, 1).translate(0, 10, 0);
  add(61, rock, lam({}), ['#c98056', '#b86f4c', '#d8946a', '#a95f42']);

  const shrub = merge([new THREE.IcosahedronGeometry(9, 0).scale(1.3, 0.7, 1.1).translate(0, 5, 0), new THREE.IcosahedronGeometry(6, 0).scale(1, 0.8, 1).translate(9, 3.5, 3)]);
  add(62, shrub, lam({}), ['#b8683c', '#cf8a4a', '#9a8a4a', '#c07a5a', '#d49a62'], true);
}
