import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './rng.js';

// The look of the new biomes (neon city, desert, snow, coast, docks): sky and light settings,
// ground textures, and the 3D shapes for each prop kind from src/scenery.js. Everything is drawn
// from code, no image files. The forest and its five skies stay in render3d.js, untouched.

export const BIOME_THEMES = {
  neon: {
    name: 'Neon night', skyTop: '#05041a', skyMid: '#241048', horizon: '#3a1a5c', sun: '#c4b8ff', sunI: 1.0,
    hemiSky: '#7a72d8', hemiGround: '#221c3c', hemiI: 1.25, sunEl: 30, sunAz: 70,
    ground: '#16172a', groundKind: 'neon', mount: '#1d1a3a', mountH: 0.32, cloud: 0.12, stars: true,
    roadGlow: '#1f2552', fogNear: 900, fogFar: 5200,
  },
  desert: {
    name: 'Desert noon', skyTop: '#3277cc', skyMid: '#e4b27e', horizon: '#ffd9a0', sun: '#fff0cc', sunI: 3.1,
    hemiSky: '#ffe2b8', hemiGround: '#8a6a3c', hemiI: 1.15, sunEl: 40, sunAz: 250,
    ground: '#d6a45f', groundKind: 'sand', mount: '#b0623a', mountH: 0.85, cloud: 0.3,
  },
  snow: {
    name: 'Snowfall', skyTop: '#7d93ae', skyMid: '#bccbdb', horizon: '#e4ecf4', sun: '#f4f8ff', sunI: 1.6,
    hemiSky: '#dbe6f2', hemiGround: '#95a1b0', hemiI: 1.55, sunEl: 30, sunAz: 150,
    ground: '#eef3f8', groundKind: 'snow', mount: '#d4dfeb', mountH: 1.1, cloud: 0.9, snow: true,
    fogNear: 900, fogFar: 6200,
  },
  coast: {
    name: 'Bright coast', skyTop: '#1f78d6', skyMid: '#7fc4f2', horizon: '#d9f0fb', sun: '#fffbe6', sunI: 3.3,
    hemiSky: '#cfe9ff', hemiGround: '#caa874', hemiI: 1.2, sunEl: 55, sunAz: 20,
    ground: '#e6cf98', groundKind: 'sand', mount: '#6d9ab0', mountH: 0.35, cloud: 1, water: true,
  },
  docks: {
    name: 'Hazy docks', skyTop: '#6c7f97', skyMid: '#b3a69a', horizon: '#e8c9a8', sun: '#ffd7ab', sunI: 2.1,
    hemiSky: '#d3cbc2', hemiGround: '#4a4c52', hemiI: 1.3, sunEl: 20, sunAz: 280,
    ground: '#6e7178', groundKind: 'concrete', mount: '#7e7a80', mountH: 0.3, cloud: 0.8,
  },
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Ground texture for a biome (tiles seamlessly). */
export function biomeGroundTexture(theme) {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const r = mulberry32(31);
  g.fillStyle = theme.ground;
  g.fillRect(0, 0, S, S);
  const blotch = (n, minR, maxR, light, dark) => {
    for (let i = 0; i < n; i++) {
      const x = r() * S;
      const y = r() * S;
      const rad = minR + r() * (maxR - minR);
      const col = r() < 0.5 ? light : dark;
      for (const dx of [-S, 0, S]) {
        for (const dy of [-S, 0, S]) {
          const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
          gr.addColorStop(0, col);
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
        }
      }
    }
  };
  const speckle = (n, a, b) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? a : b;
      g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
    }
  };
  switch (theme.groundKind) {
    case 'sand':
      blotch(60, 40, 110, 'rgba(255,235,180,.16)', 'rgba(120,70,20,.16)');
      for (let i = 0; i < 26; i++) { // soft wind ripples
        const y = r() * S;
        g.strokeStyle = 'rgba(120,80,30,.10)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin((x / S) * Math.PI * 4 + i) * 5);
        g.stroke();
      }
      speckle(7000, 'rgba(255,240,200,.14)', 'rgba(110,70,30,.14)');
      break;
    case 'snow':
      blotch(70, 40, 110, 'rgba(255,255,255,.55)', 'rgba(150,175,210,.22)');
      speckle(5000, 'rgba(255,255,255,.35)', 'rgba(150,175,215,.2)');
      break;
    case 'concrete':
      blotch(40, 50, 120, 'rgba(255,255,255,.07)', 'rgba(0,0,0,.14)');
      g.strokeStyle = 'rgba(0,0,0,.28)'; // expansion joints
      g.lineWidth = 2;
      for (let p = 0; p <= S; p += 128) {
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
      }
      speckle(9000, 'rgba(255,255,255,.07)', 'rgba(0,0,0,.2)');
      break;
    default: // neon: dark ground with a faint glowing grid
      blotch(30, 60, 140, 'rgba(120,70,220,.10)', 'rgba(0,0,0,.28)');
      g.lineWidth = 2;
      for (let p = 0; p < S; p += 64) {
        g.strokeStyle = p % 128 === 0 ? 'rgba(255,60,200,.22)' : 'rgba(60,220,255,.13)';
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
      }
      speckle(4000, 'rgba(180,160,255,.08)', 'rgba(0,0,0,.25)');
  }
  return c;
}

/** Stars for a night sky, drawn over the sky gradient canvas. */
export function drawStars(g, w, h, seed = 3) {
  const r = mulberry32(seed);
  for (let i = 0; i < 420; i++) {
    const y = r() * h * 0.5;
    const a = 0.35 + r() * 0.65;
    g.fillStyle = `rgba(255,255,255,${a})`;
    const s = r() < 0.08 ? 2.2 : 1.2;
    g.fillRect(r() * w, y, s, s);
  }
}

function windowTexture() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const r = mulberry32(17);
  g.fillStyle = '#15162a';
  g.fillRect(0, 0, 128, 128);
  const lit = ['#ffd98a', '#ffe9b0', '#7ee8ff', '#ff7ad9', '#cfd6ff'];
  for (let y = 6; y < 128; y += 16) {
    for (let x = 6; x < 128; x += 16) {
      g.fillStyle = r() < 0.4 ? lit[Math.floor(r() * lit.length)] : '#1d1f36';
      g.fillRect(x, y, 9, 9);
    }
  }
  g.fillStyle = '#ff2fb3'; // a neon trim line
  g.fillRect(0, 0, 128, 3);
  return c;
}

function containerTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 4) {
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.fillRect(x, 0, 1.5, 64);
  }
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.fillRect(0, 0, 64, 3);
  g.fillRect(0, 61, 64, 3);
  return c;
}

const paint = (geo, hex) => {
  const col = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
};
const noIndex = (geo) => (geo.index ? geo.toNonIndexed() : geo);
const merge = (parts) => mergeGeometries(parts.map(noIndex));

function boxWithUv(w, h, d, uScale, vScale) {
  const geo = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  return geo;
}

/**
 * Builds the instanced 3D props for a biome from track.scenery.trees (the same list the sim
 * collides with). `R` is the Renderer (used for its tex() helper and scene).
 */
export function buildBiomeProps(R, T) {
  const list = T.scenery.trees;
  const byKind = new Map();
  for (const p of list) {
    if (!byKind.has(p.kind)) byKind.set(p.kind, []);
    byKind.get(p.kind).push(p);
  }
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const add = (kind, geo, mat, { tint, yJitter = 0, noShadow = false } = {}) => {
    const props = byKind.get(kind);
    if (!props || !props.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, props.length);
    props.forEach((p, i) => {
      dummy.position.set(p.x, R.hy(p.x, p.z), p.z);
      dummy.rotation.set(0, p.r, 0);
      dummy.scale.set(p.s, p.s * (1 + yJitter * ((i % 5) - 2)), p.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (tint) {
        col.set(tint[Math.floor(p.c * tint.length)]).offsetHSL(0, 0, p.l);
        mesh.setColorAt(i, col);
      }
    });
    mesh.castShadow = !noShadow;
    mesh.frustumCulled = false;
    R.scene.add(mesh);
    return mesh;
  };
  const lam = (opts) => new THREE.MeshLambertMaterial(opts);

  switch (T.biome) {
    case 'neon': {
      const wt = R.tex(windowTexture());
      const wallMat = lam({ map: wt, emissive: 0xffffff, emissiveMap: wt, emissiveIntensity: 0.7 });
      for (const [kind, h] of [[10, 150], [11, 250], [12, 390]]) {
        add(kind, boxWithUv(70, h, 70, 70 / 36, h / 36), wallMat);
      }
      // street lamp: dark pole plus a glowing head
      const pole = new THREE.CylinderGeometry(1.2, 1.6, 64, 6).translate(0, 32, 0);
      const arm = new THREE.BoxGeometry(14, 1.6, 1.6).translate(6, 63, 0);
      add(13, merge([pole, arm]), lam({ color: 0x23253a }));
      add(13, new THREE.BoxGeometry(7, 2.4, 4).translate(11, 61.6, 0), new THREE.MeshBasicMaterial({ color: 0xfff1c2 }), { noShadow: true });
      break;
    }
    case 'desert': {
      const trunk = new THREE.CylinderGeometry(4.2, 5, 46, 7).translate(0, 23, 0);
      const armL = merge([new THREE.CylinderGeometry(2.6, 2.6, 14, 6).rotateZ(Math.PI / 2).translate(-9, 22, 0), new THREE.CylinderGeometry(2.6, 2.8, 18, 6).translate(-16, 30, 0)]);
      const armR = merge([new THREE.CylinderGeometry(2.4, 2.4, 12, 6).rotateZ(Math.PI / 2).translate(8, 30, 0), new THREE.CylinderGeometry(2.4, 2.6, 15, 6).translate(14, 37, 0)]);
      add(20, merge([trunk, armL, armR]), lam({ flatShading: true }), { tint: ['#4f8a45', '#5f9a4d', '#417a3d'], yJitter: 0.06 });
      const rock = new THREE.DodecahedronGeometry(20, 0).scale(1, 0.72, 1).translate(0, 11, 0);
      add(21, rock, lam({ flatShading: true }), { tint: ['#b8683c', '#a85a32', '#c4794a', '#9a5a3a'] });
      const butte = merge([new THREE.CylinderGeometry(52, 64, 80, 8).translate(0, 40, 0), new THREE.CylinderGeometry(42, 50, 56, 8).translate(0, 108, 0)]);
      add(22, butte, lam({ flatShading: true }), { tint: ['#b25a34', '#a24d2c', '#c46b40'] });
      break;
    }
    case 'snow': {
      const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 9).translate(0, y, 0);
      const pine = mergeGeometries([cone(27, 56, 50), cone(22, 50, 74), cone(15, 44, 98)]);
      const pineTrunk = new THREE.CylinderGeometry(3, 4, 30, 7).translate(0, 15, 0);
      add(30, pine, lam({ flatShading: true }), { tint: ['#f2f7fb', '#dce8f2', '#c9dbea', '#e7eff6'], yJitter: 0.04 });
      add(30, pineTrunk, lam({ color: 0x5a4030 }));
      const rock = new THREE.DodecahedronGeometry(17, 0).scale(1, 0.7, 1).translate(0, 9, 0);
      add(31, rock, lam({ color: 0x7e8a99, flatShading: true }));
      add(31, new THREE.DodecahedronGeometry(13, 0).scale(1, 0.4, 1).translate(0, 17, 0), lam({ color: 0xffffff, flatShading: true }));
      const man = merge([new THREE.SphereGeometry(8, 10, 8).translate(0, 8, 0), new THREE.SphereGeometry(6, 10, 8).translate(0, 19, 0), new THREE.SphereGeometry(4.4, 10, 8).translate(0, 28, 0)]);
      add(32, man, lam({ color: 0xffffff }));
      break;
    }
    case 'coast': {
      const trunk = paint(new THREE.CylinderGeometry(2.4, 4, 62, 7).translate(0, 31, 0).rotateZ(-0.16), '#8a6238');
      const fronds = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const f = new THREE.ConeGeometry(4.2, 36, 4).rotateZ(Math.PI / 2 + 0.35).translate(18, 0, 0).rotateY(a).translate(-9, 61, 0);
        fronds.push(paint(f, i % 2 ? '#3f9a4a' : '#56ad4f'));
      }
      add(40, merge([trunk, ...fronds]), lam({ vertexColors: true, flatShading: true }), { yJitter: 0.05 });
      add(41, new THREE.DodecahedronGeometry(18, 0).scale(1, 0.7, 1).translate(0, 10, 0), lam({ flatShading: true }), { tint: ['#a9a49a', '#b8b2a4', '#8f8b84'] });
      const hut = merge([
        paint(new THREE.BoxGeometry(26, 20, 26).translate(0, 10, 0), '#f1e2bd'),
        paint(new THREE.ConeGeometry(23, 14, 4).rotateY(Math.PI / 4).translate(0, 27, 0), '#d9593e'),
        paint(new THREE.BoxGeometry(7, 12, 1).translate(0, 6, 13.2), '#6b4a30'),
      ]);
      add(42, hut, lam({ vertexColors: true, flatShading: true }));
      break;
    }
    case 'docks': {
      const ct = R.tex(containerTexture());
      const stack = (n) => merge(Array.from({ length: n }, (_, i) => new THREE.BoxGeometry(30, 25, 80).translate(0, 12.5 + i * 25.5, 0)));
      const colours = ['#c0392b', '#2e6fb5', '#e08a1e', '#2f8f5b', '#d8b52a', '#7a7f89', '#8e44ad'];
      for (const [kind, n] of [[50, 1], [51, 2], [52, 3]]) add(kind, stack(n), lam({ map: ct }), { tint: colours });
      const crane = merge([
        paint(new THREE.BoxGeometry(9, 130, 9).translate(0, 65, 0), '#d9a21b'),
        paint(new THREE.BoxGeometry(110, 7, 7).translate(30, 132, 0), '#d9a21b'),
        paint(new THREE.BoxGeometry(18, 14, 14).translate(-30, 128, 0), '#555a63'),
        paint(new THREE.BoxGeometry(2, 40, 2).translate(70, 112, 0), '#222'),
      ]);
      add(53, crane, lam({ vertexColors: true, flatShading: true }));
      break;
    }
    default:
  }
}

/** The sea around the coast map (a ring beyond the scenery) and a pale foam line at its edge. */
export function buildWater(R, T) {
  const b = T.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minY + b.maxY) / 2;
  let far = 0;
  for (const p of T.scenery.trees) far = Math.max(far, Math.hypot(p.x - cx, p.z - cz));
  for (let i = 0; i < T.n; i += 4) far = Math.max(far, Math.hypot(T.xs[i] - cx, T.ys[i] - cz));
  const inner = far + 260;
  const sea = new THREE.Mesh(new THREE.RingGeometry(inner, 26000, 72, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2aa6c9, emissive: 0x0a3f55, emissiveIntensity: 0.5 }));
  sea.position.set(cx, 0.35, cz);
  sea.receiveShadow = false;
  R.scene.add(sea);
  const foam = new THREE.Mesh(new THREE.RingGeometry(inner - 38, inner + 4, 72, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }));
  foam.position.set(cx, 0.4, cz);
  R.scene.add(foam);
}

/** Falling snow around the camera. */
export class Snowfall {
  constructor(scene, count = 1400) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.v = new Float32Array(count * 2);
    const r = mulberry32(99);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (r() - 0.5) * 1800;
      this.pos[i * 3 + 1] = r() * 700;
      this.pos[i * 3 + 2] = (r() - 0.5) * 1800;
      this.v[i * 2] = 50 + r() * 60;
      this.v[i * 2 + 1] = r() * 6.28;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
    const map = new THREE.CanvasTexture(c);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ map, size: 5, transparent: true, depthWrite: false, opacity: 0.85 }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.t = 0;
    this.geo = geo;
  }

  update(dt, cam) {
    this.t += dt;
    const p = this.pos;
    for (let i = 0; i < this.count; i++) {
      p[i * 3 + 1] -= this.v[i * 2] * dt;
      p[i * 3] += Math.sin(this.t * 0.8 + this.v[i * 2 + 1]) * 14 * dt;
      // keep the flakes in a box that follows the camera
      if (p[i * 3 + 1] < 0) p[i * 3 + 1] += 700;
    }
    // wrap every flake around the camera so the snow is always around you
    for (let i = 0; i < this.count; i++) {
      for (const a of [0, 2]) {
        const cc = a === 0 ? cam.position.x : cam.position.z;
        p[i * 3 + a] = cc + ((((p[i * 3 + a] - cc + 900) % 1800) + 1800) % 1800) - 900;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
