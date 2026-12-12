import * as THREE from 'three';
import { makeEnvironment } from './env.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hashString, mulberry32 } from './rng.js';
import { PHYS } from './sim.js';
import { buildCar } from './car.js';
import { DEFAULT_LOADOUT } from './catalog.js';
import { CANYON_THEME, buildCanyonTerrain, buildCanyonProps } from './canyon.js';
import { itemById } from './catalog.js';
import { BIOME_THEMES, biomeGroundTexture, drawStars, buildBiomeProps, buildWater, Snowfall } from './biome-art.js';

// The sim works in a flat 2D plane (x, y, heading a). Here that maps onto the ground plane:
//   world x = sim x, world z = sim y, world y = up, car forward = (cos a, 0, sin a).
// One unit is roughly 8 cm, so the car is 56 long and the road is 160 wide.

const SKID_MAX = 2400;
const SMOKE_MAX = 280;
const DUST = new THREE.Color(0xe2d6c8);
const ROAD_Y = 0.4;
const KERB_Y = 0.7;
const LINE_Y = 0.9;
const SKID_Y = 1.1;
const KERB_W = 14;

const THEMES = [
  {
    name: 'Clear day', skyTop: '#2c78d0', skyMid: '#8fc4f0', horizon: '#d3eafc', sun: '#fff4dd', sunI: 3.1,
    hemiSky: '#bcdcff', hemiGround: '#4a5d3a', hemiI: 1.15, sunEl: 48, sunAz: 35,
    grass: '#3f7d3b', foliage: ['#4f9a45', '#3f8a3d', '#5aa84d', '#3b7d3a'], mount: '#7d8fa8', cloud: 0.95,
  },
  {
    name: 'Golden hour', skyTop: '#35539a', skyMid: '#c98f86', horizon: '#ffc58f', sun: '#ffb070', sunI: 3.0,
    hemiSky: '#ffd3a8', hemiGround: '#4a4a30', hemiI: 0.95, sunEl: 13, sunAz: 200,
    grass: '#58723a', foliage: ['#5f8a3a', '#7b8f3a', '#4f7a35', '#8a8a3c'], mount: '#7b6f86', cloud: 0.8,
  },
  {
    name: 'Overcast', skyTop: '#8493a3', skyMid: '#b2bdc8', horizon: '#d2d9df', sun: '#e8eef5', sunI: 1.3,
    hemiSky: '#cfd8e0', hemiGround: '#445544', hemiI: 1.55, sunEl: 55, sunAz: 120,
    grass: '#3c5f3b', foliage: ['#3f7040', '#4a7a46', '#376838', '#527a4a'], mount: '#8a96a3', cloud: 1,
  },
  {
    name: 'Autumn', skyTop: '#4a8ccf', skyMid: '#a9cdea', horizon: '#eadfc6', sun: '#ffe9c4', sunI: 2.8,
    hemiSky: '#e6e0c8', hemiGround: '#5a4a2a', hemiI: 1.05, sunEl: 32, sunAz: 300,
    grass: '#6b7a3a', foliage: ['#c8651b', '#d99a2b', '#a8431f', '#8a9a3a', '#c94f2d'], mount: '#8f8472', cloud: 0.7,
  },
  {
    name: 'Dusk', skyTop: '#1d2150', skyMid: '#7a4a8a', horizon: '#ff8a68', sun: '#ff9a7a', sunI: 2.2,
    hemiSky: '#a58ac8', hemiGround: '#2c3a30', hemiI: 0.85, sunEl: 7, sunAz: 80,
    grass: '#2f5a3a', foliage: ['#2f6a45', '#3a7a4f', '#285c3d'], mount: '#4a4a78', cloud: 0.6,
  },
];

const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ---- procedural textures ---------------------------------------------------

function asphaltTexture(soft = false) {
  const W = soft ? 512 : 1024;
  const H = W;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const r = mulberry32(11);
  // fine grain: every pixel a little lighter or darker, like tarmac seen up close
  const img = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const n = soft ? 98 + (r() - 0.5) * 5 : 52 + (r() - 0.5) * 22 + (r() < 0.04 ? 20 + r() * 26 : 0) + (r() < 0.05 ? -14 : 0);
    img.data[i * 4] = n;
    img.data[i * 4 + 1] = n + 1;
    img.data[i * 4 + 2] = n + 5;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // large, soft patches (repairs, wear, oil)
  for (let i = 0; i < 26; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = 60 + r() * 150;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.14)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // hairline cracks
  if (!soft) g.strokeStyle = 'rgba(10,10,12,.35)';
  g.lineWidth = 1.2;
  for (let i = 0; i < (soft ? 0 : 14); i++) {
    let x = r() * W;
    let y = r() * H;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 9; k++) {
      x += (r() - 0.5) * 40;
      y += 10 + r() * 28;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // rubbered-in wheel lines
  for (const [a, w] of [[0.27, 0.13], [0.6, 0.13]]) {
    const gr = g.createLinearGradient(W * a, 0, W * (a + w), 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.5, 'rgba(0,0,0,.22)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(W * a, 0, W * w, H);
  }
  // painted lines, slightly worn: a few chips taken out of the paint
  const paint = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  };
  paint(W * 0.03, 0, W * 0.022, H, '#d9dadc');
  paint(W * 0.948, 0, W * 0.022, H, '#d9dadc');
  paint(W * 0.49, 0, W * 0.022, H * 0.371, 'rgba(235,235,235,.92)');
  for (let i = 0; i < 700; i++) {
    g.fillStyle = 'rgba(52,53,58,.55)';
    const lane = r() < 0.5 ? 0.03 : r() < 0.5 ? 0.948 : 0.49;
    g.fillRect(W * lane + r() * W * 0.022, r() * H, 1 + r() * 2.5, 1 + r() * 4);
  }
  return c;
}

function grassTexture(base) {
  const c = makeCanvas(512, 512);
  const g = c.getContext('2d');
  const r = mulberry32(23);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const rad = 40 + r() * 90;
    const light = r() < 0.5;
    for (const dx of [-512, 0, 512]) {
      for (const dy of [-512, 0, 512]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, light ? 'rgba(180,230,120,.16)' : 'rgba(0,20,0,.20)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
    }
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(200,255,150,.10)' : 'rgba(0,25,0,.18)';
    g.fillRect(r() * 512, r() * 512, 1, 2 + r() * 4);
  }
  return c;
}

/** Dirt road for slide days: warm packed earth with two darker wheel ruts, loose gravel and soft, uneven edges. */
function dirtTexture() {
  const W = 512;
  const c = makeCanvas(W, W);
  const g = c.getContext('2d');
  const r = mulberry32(23);
  const img = g.createImageData(W, W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const n = (r() - 0.5) * 14 + (r() < 0.03 ? 18 : 0);
      const i = (y * W + x) * 4;
      img.data[i] = 214 + n;
      img.data[i + 1] = 188 + n * 0.9;
      img.data[i + 2] = 168 + n * 0.8;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // big soft patches: damp earth, dry dust, loose gravel
  for (let i = 0; i < 40; i++) {
    const x = r() * W, y = r() * W, rad = 40 + r() * 120;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, r() < 0.5 ? 'rgba(255,236,200,.13)' : 'rgba(90,55,28,.14)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // wheel ruts and the loose pile down the middle
  for (const [a, w, col] of [[0.2, 0.15, 'rgba(120,84,66,.3)'], [0.65, 0.15, 'rgba(120,84,66,.3)'], [0.44, 0.12, 'rgba(240,215,170,.18)']]) {
    const gr = g.createLinearGradient(W * a, 0, W * (a + w), 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.5, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(W * a, 0, W * w, W);
  }
  // darker, rougher edges where the road meets the verge
  for (const [x0, x1] of [[0, 0.1], [1, 0.9]]) {
    const gr = g.createLinearGradient(W * x0, 0, W * x1, 0);
    gr.addColorStop(0, 'rgba(70,48,28,.55)');
    gr.addColorStop(1, 'rgba(70,48,28,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, W);
  }
  // pebbles
  for (let i = 0; i < 900; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,90,60,.55)' : 'rgba(235,215,185,.5)';
    g.fillRect(r() * W, r() * W, 1 + r() * 2.5, 1 + r() * 2);
  }
  return c;
}

function dirtVergeTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const r = mulberry32(31);
  g.fillStyle = '#8f6c46';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(60,40,22,.4)' : 'rgba(190,160,110,.35)';
    g.fillRect(r() * 64, r() * 64, 1 + r() * 3, 1 + r() * 2);
  }
  return c;
}

function kerbTexture() {
  const c = makeCanvas(32, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#d3303f';
  g.fillRect(0, 0, 32, 64);
  g.fillStyle = '#f3f3f3';
  g.fillRect(0, 64, 32, 64);
  return c;
}

function foliageTexture() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const r = mulberry32(5);
  g.fillStyle = '#c4c4c4';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 110 + Math.floor(r() * 130);
    g.fillStyle = `rgba(${v},${v},${v},.55)`;
    g.beginPath();
    g.ellipse(r() * 128, r() * 128, 2 + r() * 5, 1 + r() * 3, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

function barkTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const r = mulberry32(9);
  g.fillStyle = '#6b4a30';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(30,15,5,.45)' : 'rgba(170,120,80,.35)';
    g.fillRect(r() * 64, 0, 1 + r() * 2, 64);
  }
  return c;
}

function checkerTexture() {
  const c = makeCanvas(32, 160);
  const g = c.getContext('2d');
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 2; col++) {
      g.fillStyle = (row + col) % 2 ? '#111' : '#fff';
      g.fillRect(col * 16, row * 16, 16, 16);
    }
  }
  return c;
}

function bannerTexture() {
  const c = makeCanvas(1024, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#10141c';
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#ff3d71';
  g.fillRect(0, 0, 1024, 10);
  g.fillRect(0, 118, 1024, 10);
  g.font = 'italic 800 86px ui-monospace, Menlo, Consolas, monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const w1 = g.measureText('DRIFT').width;
  const w2 = g.measureText('LE').width;
  const x0 = (1024 - (w1 + w2)) / 2;
  g.fillStyle = '#ffffff';
  g.fillText('DRIFT', x0, 68);
  g.fillStyle = '#ff3d71';
  g.fillText('LE', x0 + w1, 68);
  return c;
}

function crowdTexture() {
  const c = makeCanvas(512, 64);
  const g = c.getContext('2d');
  const r = mulberry32(31);
  g.fillStyle = '#2a2d36';
  g.fillRect(0, 0, 512, 64);
  const cols = ['#ff3d71', '#7ee8ff', '#ffd34d', '#ffffff', '#5dffa0', '#b58cff', '#ff9f43'];
  for (let y = 4; y < 60; y += 7) {
    for (let x = 3; x < 510; x += 6) {
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      g.fillRect(x, y, 3, 4);
      g.fillStyle = '#d9b99b';
      g.fillRect(x, y - 2, 3, 2);
    }
  }
  return c;
}

function softBlobTexture(stops) {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return c;
}

function cloudTexture() {
  const c = makeCanvas(256, 128);
  const g = c.getContext('2d');
  const r = mulberry32(77);
  for (let i = 0; i < 16; i++) {
    const x = 40 + r() * 176;
    const y = 50 + r() * 40;
    const rad = 22 + r() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return c;
}

function skyTexture(theme) {
  const W = theme.stars ? 1024 : 8; // a night sky needs width for its stars
  const c = makeCanvas(W, 512);
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, theme.skyTop);
  gr.addColorStop(0.32, theme.skyMid);
  gr.addColorStop(0.5, theme.horizon);
  gr.addColorStop(1, theme.horizon);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, 512);
  if (theme.stars) drawStars(g, W, 512);
  return c;
}

// ---- geometry helpers ------------------------------------------------------

/** A flat strip following the track between two lateral offsets. v runs along the track. */
/** A vertical wall along the road at `off` from the centreline, from height y to y + h (slide days). */
function wallStrip(track, off, y, h, texLen) {
  const n = track.n;
  const pos = new Float32Array((n + 1) * 6);
  const uv = new Float32Array((n + 1) * 4);
  const nor = new Float32Array((n + 1) * 6);
  const idx = [];
  const sgn = off < 0 ? -1 : 1;
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    const a = track.ang[k];
    const nx = -Math.sin(a);
    const nz = Math.cos(a);
    const yy = y + (track.terrain ? track.terrain.elev[k] : 0);
    const x = track.xs[k] + nx * off;
    const z = track.ys[k] + nz * off;
    const v = (i * track.spacing) / texLen;
    pos.set([x, yy, z, x, yy + h, z], i * 6);
    uv.set([0, v, 1, v], i * 4);
    nor.set([-nx * sgn, 0, -nz * sgn, -nx * sgn, 0, -nz * sgn], i * 6);
    if (i < n) {
      const a0 = i * 2;
      idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

function ribbon(track, off0, off1, y, texLen) {
  const n = track.n;
  const pos = new Float32Array((n + 1) * 6);
  const uv = new Float32Array((n + 1) * 4);
  const nor = new Float32Array((n + 1) * 6);
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    const a = track.ang[k];
    const nx = -Math.sin(a);
    const nz = Math.cos(a);
    const x = track.xs[k];
    const z = track.ys[k];
    const v = (i * track.spacing) / texLen;
    const yy = y + (track.terrain ? track.terrain.elev[k] : 0);
    pos.set([x + nx * off0, yy, z + nz * off0, x + nx * off1, yy, z + nz * off1], i * 6);
    uv.set([0, v, 1, v], i * 4);
    nor.set([0, 1, 0, 0, 1, 0], i * 6);
    if (i < n) {
      const a0 = i * 2;
      idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

// ---- the renderer ----------------------------------------------------------

export class Renderer {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.track = track;
    // the forest (every day before the cutover, and some after) keeps its five random skies;
    // the other biomes bring their own look
    // slide days are a sunset mountain pass whatever the biome; everything else keeps its own look
    const biomeTheme = track.slide ? CANYON_THEME : track.v2 && track.biome !== 'forest' ? BIOME_THEMES[track.biome] : null;
    this.biome = track.slide ? 'canyon' : biomeTheme ? track.biome : 'forest';
    this.theme = biomeTheme || THEMES[Math.floor(mulberry32(hashString('theme:' + track.dayKey))() * THEMES.length)];
    this.themeName = this.theme.name;
    this.orbit = false;
    this.orbitT = 0;
    this.yaw = 0;
    this.spin = 0;
    this.shakeT = 0;

    const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.toneMapping = track.slide ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = track.slide ? 1 : 1.12;
    this.gl = gl;
    this.aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());

    const fogColor = new THREE.Color(this.theme.horizon);
    this.scene = new THREE.Scene();
    this.scene.background = fogColor;
    this.scene.fog = new THREE.Fog(fogColor, this.theme.fogNear ?? 1400, this.theme.fogFar ?? 7200);
    this.camera = new THREE.PerspectiveCamera(62, 1, 3, 11500);

    this.terrain = track.terrain || null;
    this.camBase = 0;
    this.buildSky();
    this.buildLights();
    {
      const th = this.theme;
      this.scene.environment = makeEnvironment(gl, { sky: th.hemiSky, horizon: th.horizon, ground: th.hemiGround, sun: th.sun, sunEl: th.sunEl ?? 40, sunAz: th.sunAz ?? 60, intensity: 0.85 });
    }
    this.buildGround();
    this.buildRoad();
    this.buildScenery();
    this.buildCars();
    this.buildEffects();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  tex(canvas, { repeat = true, srgb = true } = {}) {
    const t = new THREE.CanvasTexture(canvas);
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.aniso;
    return t;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.shiftApplied = -1; // re-apply the home-screen picture shift for the new size
  }

  // ---- world ----

  buildSky() {
    const th = this.theme;
    this.skyGroup = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(9500, 24, 16),
      new THREE.MeshBasicMaterial({ map: this.tex(skyTexture(th), { repeat: false }), side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false }),
    );
    dome.renderOrder = -100;
    this.skyGroup.add(dome);

    const el = (th.sunEl * Math.PI) / 180;
    const az = (th.sunAz * Math.PI) / 180;
    this.sunDir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const sunTex = this.tex(softBlobTexture([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,250,230,.95)'], [0.3, 'rgba(255,220,160,.35)'], [1, 'rgba(255,200,120,0)']]), { repeat: false });
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: new THREE.Color(th.sun), fog: false, depthWrite: false, transparent: true }));
    sun.position.copy(this.sunDir).multiplyScalar(8600);
    sun.scale.set(2200, 2200, 1);
    this.skyGroup.add(sun);

    const cloudTex = this.tex(cloudTexture(), { repeat: false });
    const r = mulberry32(hashString('clouds:' + this.track.dayKey));
    for (let i = 0; i < 16; i++) {
      const a = r() * Math.PI * 2;
      const elev = 0.12 + r() * 0.4;
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, opacity: th.cloud * (0.55 + r() * 0.45), fog: false, depthWrite: false, transparent: true }));
      m.position.set(Math.cos(a) * 8200, elev * 8200 * 0.6 + 700, Math.sin(a) * 8200);
      const s = 1700 + r() * 1800;
      m.scale.set(s, s * 0.45, 1);
      this.skyGroup.add(m);
    }
    this.scene.add(this.skyGroup);
  }

  buildLights() {
    const th = this.theme;
    this.scene.add(new THREE.HemisphereLight(new THREE.Color(th.hemiSky), new THREE.Color(th.hemiGround), th.hemiI));
    const sun = new THREE.DirectionalLight(new THREE.Color(th.sun), th.sunI);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -460;
    sc.right = 460;
    sc.top = 460;
    sc.bottom = -460;
    sc.near = 10;
    sc.far = 3600;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.8;
    this.sun = sun;
    this.scene.add(sun, sun.target);
  }

  /** Ground height at a world position (0 on flat days). */
  hy(x, z) {
    return this.terrain ? this.terrain.heightAt(x, z) : 0;
  }

  buildTerrainMesh(mat) {
    const g = this.terrain.grid;
    const pos = new Float32Array(g.nx * g.nz * 3);
    const uv = new Float32Array(g.nx * g.nz * 2);
    for (let iz = 0; iz < g.nz; iz++) {
      for (let ix = 0; ix < g.nx; ix++) {
        const i = iz * g.nx + ix;
        const x = g.x0 + ix * g.cell;
        const z = g.z0 + iz * g.cell;
        pos.set([x, g.h[i], z], i * 3);
        uv.set([(x + 14000) / 28000, (z + 14000) / 28000], i * 2);
      }
    }
    const idx = new Uint32Array((g.nx - 1) * (g.nz - 1) * 6);
    let q = 0;
    for (let iz = 0; iz < g.nz - 1; iz++) {
      for (let ix = 0; ix < g.nx - 1; ix++) {
        const a = iz * g.nx + ix;
        const b = a + 1;
        const c = a + g.nx;
        const d = c + 1;
        idx.set([a, c, b, b, c, d], q);
        q += 6;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  buildGround() {
    const t = this.tex(this.biome === 'forest' ? grassTexture(this.theme.grass) : biomeGroundTexture(this.theme));
    t.repeat.set(70, 70);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(28000, 28000), new THREE.MeshLambertMaterial({ map: t }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;
    if (this.terrain) {
      // hilly day: a height-mapped mesh over the track and its surroundings, level with the flat ground at its edge
      ground.position.y = -0.4;
      this.scene.add(this.biome === 'canyon' ? buildCanyonTerrain(this) : this.buildTerrainMesh(ground.material));
    }
  }

  buildRoad() {
    const T = this.track;
    const roadLen = T.length / Math.max(1, Math.round(T.length / 320));
    const kerbLen = T.length / Math.max(1, Math.round(T.length / 56));

    const road = new THREE.Mesh(
      ribbon(T, -T.halfWidth, T.halfWidth, ROAD_Y, roadLen),
      new THREE.MeshStandardMaterial({ map: this.tex(T.slide ? dirtTexture() : asphaltTexture(false)), roughness: 0.97, metalness: 0, envMapIntensity: 0.35, ...(this.theme.roadGlow ? { emissive: new THREE.Color(this.theme.roadGlow), emissiveIntensity: 0.3 } : {}) }),
    );
    road.receiveShadow = true;
    this.scene.add(road);

    const kerbMat = new THREE.MeshLambertMaterial({ map: this.tex(T.slide ? dirtVergeTexture() : kerbTexture()), ...(this.theme.roadGlow ? { emissive: new THREE.Color(this.theme.roadGlow), emissiveIntensity: 0.25 } : {}) });
    for (const [a, b] of [[T.halfWidth, T.halfWidth + KERB_W], [-T.halfWidth - KERB_W, -T.halfWidth]]) {
      const k = new THREE.Mesh(ribbon(T, a, b, KERB_Y, kerbLen), kerbMat);
      k.receiveShadow = true;
      this.scene.add(k);
    }

    // slide days: guardrails along both edges (this is also where the car bounces off and slows)
    if (T.slide) {
      const railMat = new THREE.MeshStandardMaterial({ color: 0xd9d6d2, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.8 });
      const postMat = new THREE.MeshLambertMaterial({ color: 0x4a4744 });
      const capMat = new THREE.MeshLambertMaterial({ color: 0xd8302a });
      const offs = [T.halfWidth + KERB_W + 6, -T.halfWidth - KERB_W - 6];
      for (const off of offs) {
        for (const [yy, hh] of [[4.2, 2.6], [0.8, 1.8]]) {
          const w = new THREE.Mesh(wallStrip(T, off, yy, hh, 80), railMat);
          this.scene.add(w);
        }
      }
      const step = 3; // a post every few samples
      const count = Math.ceil(T.n / step) * 2;
      const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 8, 1.3), postMat, count);
      const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 2.4, 1.9), capMat, count);
      const m4 = new THREE.Matrix4();
      let ci = 0;
      for (const off of offs) {
        for (let i = 0; i < T.n; i += step) {
          const a = T.ang[i];
          const x = T.xs[i] - Math.sin(a) * (off + Math.sign(off) * 0.9);
          const z = T.ys[i] + Math.cos(a) * (off + Math.sign(off) * 0.9);
          const y = (T.terrain ? T.terrain.elev[i] : 0) + 4.4;
          m4.makeTranslation(x, y, z);
          posts.setMatrixAt(ci, m4);
          m4.makeTranslation(x, y + 4.4, z);
          caps.setMatrixAt(ci, m4);
          ci++;
        }
      }
      posts.count = ci;
      caps.count = ci;
      this.scene.add(posts, caps);
    }

    // start / finish line
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(32, T.width).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: this.tex(checkerTexture(), { repeat: false }) }),
    );
    line.position.set(T.xs[0], LINE_Y + (T.terrain ? T.terrain.elev[0] : 0), T.ys[0]);
    line.rotation.y = -T.ang[0];
    line.receiveShadow = true;
    this.scene.add(line);
  }

  buildScenery() {
    const T = this.track;
    const th = this.theme;
    const rng = mulberry32(hashString('mountains:' + T.dayKey));

    if (this.biome === 'canyon') {
      buildCanyonProps(this, T);
      this.treeCount = T.scenery.trees.length;
    } else if (this.biome !== 'forest') {
      // props come from the shared scenery list, which the sim also collides with
      buildBiomeProps(this, T);
      if (th.water) buildWater(this, T);
      this.treeCount = T.scenery.trees.length;
    } else {
      // trees come from the shared scenery list, which the sim also collides with
      const pineT = T.scenery.trees.filter((t) => t.kind === 0);
      const roundT = T.scenery.trees.filter((t) => t.kind === 1);

      const barkMat = new THREE.MeshLambertMaterial({ map: this.tex(barkTexture()) });
      const leafMat = new THREE.MeshLambertMaterial({ map: this.tex(foliageTexture()) });
      const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 9).translate(0, y, 0);
      const pineFoliage = mergeGeometries([cone(27, 56, 50), cone(22, 50, 74), cone(15, 44, 98)]);
      const pineTrunk = new THREE.CylinderGeometry(3, 4, 30, 7).translate(0, 15, 0);
      const roundFoliage = new THREE.IcosahedronGeometry(31, 1).translate(0, 58, 0);
      const roundTrunk = new THREE.CylinderGeometry(3.5, 4.5, 38, 7).translate(0, 19, 0);

      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const fill = (list, geoLeaf, geoTrunk) => {
        if (!list.length) return;
        const leaf = new THREE.InstancedMesh(geoLeaf, leafMat, list.length);
        const trunk = new THREE.InstancedMesh(geoTrunk, barkMat, list.length);
        list.forEach((t, i) => {
          dummy.position.set(t.x, this.hy(t.x, t.z), t.z);
          dummy.rotation.set(0, t.r, 0);
          dummy.scale.set(t.s, t.s * (0.9 + (i % 5) * 0.05), t.s);
          dummy.updateMatrix();
          leaf.setMatrixAt(i, dummy.matrix);
          trunk.setMatrixAt(i, dummy.matrix);
          col.set(th.foliage[Math.floor(t.c * th.foliage.length)]).offsetHSL(0, 0, t.l);
          leaf.setColorAt(i, col);
        });
        for (const m of [leaf, trunk]) {
          m.castShadow = true;
          m.frustumCulled = false;
          this.scene.add(m);
        }
      };
      fill(pineT, pineFoliage, pineTrunk);
      fill(roundT, roundFoliage, roundTrunk);
      this.treeCount = pineT.length + roundT.length;
    }

    // start gantry and grandstand, built in the track's local frame (+x along the road, +z to its right)
    const frame = new THREE.Group();
    frame.position.set(T.xs[0], this.hy(T.xs[0], T.ys[0]), T.ys[0]);
    frame.rotation.y = -T.ang[0];
    const steel = new THREE.MeshLambertMaterial({ color: 0x2b2f3a });
    const bannerMap = this.tex(bannerTexture(), { repeat: false });
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerMap });
    const span = T.width + 44;
    for (const z of [-span / 2, span / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(8, 96, 8), steel);
      post.position.set(0, 48, z);
      post.castShadow = true;
      frame.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(8, 30, span + 8), [bannerMat, bannerMat, steel, steel, steel, steel]);
    beam.position.set(0, 98, 0);
    beam.castShadow = true;
    frame.add(beam);

    const crowdMap = this.tex(crowdTexture(), { repeat: false });
    const standMat = new THREE.MeshLambertMaterial({ color: 0x777c88 });
    const crowdMat = new THREE.MeshLambertMaterial({ map: crowdMap });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(220, 42, 40), [standMat, standMat, standMat, standMat, standMat, crowdMat]);
    stand.position.set(70, 21, T.halfWidth + KERB_W + 70);
    stand.castShadow = true;
    frame.add(stand);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(230, 3, 50), new THREE.MeshLambertMaterial({ color: 0xd8dbe2 }));
    roof.position.set(70, 62, T.halfWidth + KERB_W + 66);
    roof.castShadow = true;
    frame.add(roof);
    for (const x of [-30, 170]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(4, 42, 4), steel);
      leg.position.set(x, 41, T.halfWidth + KERB_W + 48);
      frame.add(leg);
    }
    this.scene.add(frame);

    // distant mountains
    const mm = new THREE.MeshLambertMaterial({ color: new THREE.Color(th.mount), flatShading: true });
    // old days: exactly as before. New (bigger) maps push the mountains out past the track.
    let reach = 0;
    if (T.v2) for (let i = 0; i < T.n; i += 4) reach = Math.max(reach, Math.hypot(T.xs[i] - T.xs[0], T.ys[i] - T.ys[0]));
    const mh = th.mountH ?? 1;
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rng() * 0.1;
      const rad = 6300 + reach + rng() * 1500;
      const h = (500 + rng() * 1300) * mh;
      const m = new THREE.Mesh(new THREE.ConeGeometry(500 + rng() * 700, h, 6 + Math.floor(rng() * 3)), mm);
      m.position.set(T.xs[0] + Math.cos(a) * rad, h / 2 - 30, T.ys[0] + Math.sin(a) * rad);
      m.rotation.y = rng() * 6;
      this.scene.add(m);
    }
  }

  buildCars() {
    this.loadout = { ...DEFAULT_LOADOUT };
    this.decals = null;
    this.car = this.makeCarObject(this.loadout, false, null);
    this.ghostLoadout = { ...DEFAULT_LOADOUT };
    this.ghost = this.makeCarObject(this.ghostLoadout, true, null);
    this.ghost.root.visible = false;
  }

  makeCarObject(loadout, ghost, decals) {
    const car = buildCar(loadout, { ghost, decals });
    car.root.position.y = ROAD_Y;
    this.scene.add(car.root);
    return car;
  }

  /** Swap the player's car (their own, or another driver's while watching a replay). */
  setCar(loadout, decals) {
    this.loadout = loadout;
    this.decals = decals || null;
    const old = this.car;
    this.car = this.makeCarObject(loadout, false, decals);
    this.scene.remove(old.root);
    old.dispose();
  }

  /** Swap the see-through ghost car's body to match the driver whose ghost it is. */
  setGhostCar(loadout) {
    const same = this.ghostLoadout && ['car', 'spoiler', 'exhaust'].every((k) => this.ghostLoadout[k] === loadout[k]);
    this.ghostLoadout = loadout; // always keep their latest look (their tyre smoke colour comes from it)
    if (same) return;
    const old = this.ghost;
    const vis = old.root.visible;
    this.ghost = this.makeCarObject(loadout, true, null);
    this.ghost.root.visible = vis;
    this.scene.remove(old.root);
    old.dispose();
  }

  buildEffects() {
    // skid marks: one big preallocated buffer used as a ring
    this.skidPos = new Float32Array(SKID_MAX * 18);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.skidGeo = geo;
    const skid = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: this.track.slide ? 0x4a2f1a : 0x050506, transparent: true, opacity: this.track.slide ? 0.5 : 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
    skid.frustumCulled = false;
    skid.renderOrder = 2;
    this.scene.add(skid);
    this.skidHead = 0;
    this.skidCount = 0;
    this.lastWheel = [null, null];

    // tyre smoke: a pool of soft sprites
    const smokeTex = this.tex(softBlobTexture([[0, 'rgba(255,255,255,.9)'], [0.5, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]), { repeat: false });
    this.smoke = [];
    for (let i = 0; i < SMOKE_MAX; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: this.track.slide ? 0xd9bf9a : 0xe6e6ee, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      s.renderOrder = 3;
      this.scene.add(s);
      this.smoke.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 20 });
    }
    this.smokeNext = 0;

    if (this.theme.snow) this.snow = new Snowfall(this.scene);
  }

  // ---- per frame ----

  reset(sim) {
    const c = sim.car;
    this.yaw = c.a;
    this.camBase = this.hy(c.x, c.y);
    this.spin = 0;
    this.shakeT = 0;
    this.skidHead = 0;
    this.skidCount = 0;
    this.skidGeo.setDrawRange(0, 0);
    this.lastWheel = [null, null];
    for (const p of this.smoke) {
      p.life = 0;
      p.s.visible = false;
    }
  }

  addSkid(x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.01 || len > 120) return;
    const hwid = this.track.slide ? 1.3 : 2.6;
    const px = (-dz / len) * hwid;
    const pz = (dx / len) * hwid;
    const o = this.skidHead * 18;
    const p = this.skidPos;
    const y1 = SKID_Y + this.hy(x1, z1);
    const y2 = SKID_Y + this.hy(x2, z2);
    const v = [x1 + px, y1, z1 + pz, x1 - px, y1, z1 - pz, x2 - px, y2, z2 - pz, x1 + px, y1, z1 + pz, x2 - px, y2, z2 - pz, x2 + px, y2, z2 + pz];
    for (let i = 0; i < 18; i++) p[o + i] = v[i];
    this.skidHead = (this.skidHead + 1) % SKID_MAX;
    if (this.skidCount < SKID_MAX) this.skidCount++;
    this.skidDirty = true;
  }

  /** The colour of the player's tyre smoke (plain dust unless they own a coloured one). */
  smokeTint(out, loadout) {
    const lo = loadout || this.loadout;
    const sm = itemById(lo && lo.smoke);
    if (sm && sm.kind === 'smoke') {
      if (sm.id === 'smoke_dust') return out.set(DUST);
      if (sm.rainbow) return out.setHSL((performance.now() / 1800) % 1, 0.9, 0.6);
      if (sm.anim && sm.anim.hue) return out.setHSL(sm.anim.hue[0] + (sm.anim.hue[1] - sm.anim.hue[0]) * (0.5 + 0.5 * Math.sin(performance.now() / 1000 * sm.anim.speed * 6.283)), 0.95, 0.55);
      return out.set(sm.color);
    }
    return out.set(DUST);
  }

  spawnSmoke(x, z, vx, vz, power = 1, loadout = null) {
    const p = this.smoke[this.smokeNext];
    this.smokeNext = (this.smokeNext + 1) % SMOKE_MAX;
    p.life = p.max = 0.8 + Math.random() * 0.7;
    p.r = (this.track.slide ? 20 : 15) * (0.8 + 0.6 * power) + Math.random() * (this.track.slide ? 14 : 10);
    p.vx = (Math.random() - 0.5) * 46 - vx * 0.08;
    p.vz = (Math.random() - 0.5) * 46 - vz * 0.08;
    p.vy = 12 + Math.random() * 18;
    // coloured at the tyre, fading to plain dust as it drifts away
    p.tint = p.tint || new THREE.Color();
    this.smokeTint(p.tint, loadout);
    p.rich = 0.8 + 0.2 * Math.min(1, power);
    p.s.position.set(x, 12 + this.hy(x, z), z);
    p.s.visible = true;
  }

  update(dt, sim) {
    const c = sim.car;
    const cam = this.camera;
    const speed = Math.hypot(c.vx, c.vy);
    const cos = Math.cos(c.a);
    const sin = Math.sin(c.a);
    const sf = Math.min(1.2, speed / PHYS.maxSpeed);

    // ---- camera ----
    // on hilly days the camera rides the ground height (smoothed so it doesn't bob over every bump)
    const gy = this.terrain ? this.terrain.heightAt(c.x, c.y) : 0;
    this.camBase += (gy - this.camBase) * (1 - Math.exp(-6 * dt));
    // home screen: slide the picture right so the car sits beside the menu column, not behind it
    const wantShift = this.orbit && this.homeLayout && window.innerWidth > 900 ? 0.2 : 0;
    this.shiftS = (this.shiftS || 0) + (wantShift - (this.shiftS || 0)) * (1 - Math.exp(-5 * dt));
    if (Math.abs(this.shiftS - (this.shiftApplied || 0)) > 0.0005) {
      const w = window.innerWidth, h = window.innerHeight;
      if (this.shiftS < 0.001) { this.camera.clearViewOffset(); this.shiftS = 0; } else this.camera.setViewOffset(w, h, -this.shiftS * w, 0, w, h);
      this.shiftApplied = this.shiftS;
    }
    if (this.orbit) {
      this.orbitT += dt * 0.16;
      const R = this.homeLayout ? 215 : 390; // the home screen gets a closer look at the car
      cam.position.set(c.x + Math.cos(this.orbitT) * R, (this.homeLayout ? 62 : 120) + this.camBase, c.y + Math.sin(this.orbitT) * R);
      cam.lookAt(c.x, (this.homeLayout ? 22 : 40) + gy, c.y);
      this.setFov(52, dt);
    } else {
      const fwd = c.vx * cos + c.vy * sin;
      let target = c.a;
      if (speed > 60 && fwd > 0) target = c.a + wrap(Math.atan2(c.vy, c.vx) - c.a) * (this.track.slide ? 0.62 : 0.45);
      this.yaw += wrap(target - this.yaw) * (1 - Math.exp(-7 * dt));
      const yc = Math.cos(this.yaw);
      const ys = Math.sin(this.yaw);
      // slide days: Rally Run style chase camera. Further back and higher so the car sits small and low on the screen
      // with lots of road ahead; on a tall phone screen it pulls back more so the car is not huge.
      const rk = this.track.slide ? (cam.aspect < 0.9 ? 1.55 : 1.2) : 1;
      const dist = this.track.slide ? (150 + 45 * sf) * rk : 122 + 42 * sf;
      const h = this.track.slide ? (76 + 14 * sf) * rk : 46 + 12 * sf;
      const shake = (c.boostT > 0 ? 1.4 : 0) + this.shakeT * 16;
      this.shakeT = Math.max(0, this.shakeT - dt * 2.5);
      const px = c.x - yc * dist + (Math.random() - 0.5) * shake;
      const pz = c.y - ys * dist + (Math.random() - 0.5) * shake;
      let py = h + this.camBase + (Math.random() - 0.5) * shake;
      let ly = 15;
      if (this.terrain) {
        py = Math.max(py, this.terrain.heightAt(px, pz) + 14); // never dip into a hill behind the car
        ly += this.terrain.heightAt(c.x + yc * 80, c.y + ys * 80) * 0.6 + this.camBase * 0.4; // look at where the road goes
      }
      cam.position.set(px, py, pz);
      cam.lookAt(c.x + yc * (this.track.slide ? 80 * (cam.aspect < 0.9 ? 1.6 : 1.2) : 80), ly, c.y + ys * (this.track.slide ? 80 * (cam.aspect < 0.9 ? 1.6 : 1.2) : 80));
      this.setFov(60 + 15 * Math.min(1, sf) + (c.boostT > 0 ? 8 : 0), dt);
    }

    // ---- sun and shadows follow the car ----
    this.sun.target.position.set(c.x, gy, c.y);
    this.sun.position.set(c.x, gy, c.y).addScaledVector(this.sunDir, 1500);
    this.skyGroup.position.copy(cam.position);

    // ---- skid marks and smoke ----
    const onRoad = sim.dist <= this.track.halfWidth + 20;
    if (c.drifting && speed > 120 && onRoad) {
      for (let s = -1; s <= 1; s += 2) {
        const wx = c.x - cos * 24 - sin * 11 * s;
        const wz = c.y - sin * 24 + cos * 11 * s;
        const i = s < 0 ? 0 : 1;
        const lw = this.lastWheel[i];
        if (lw) this.addSkid(lw.x, lw.z, wx, wz);
        this.lastWheel[i] = { x: wx, z: wz };
        const pw = Math.min(1, Math.abs(Math.sin(c.beta || 0)) * 2 + 0.25);
        for (let k = 0; k < 2; k++) if (Math.random() < 0.55 + 0.4 * pw) this.spawnSmoke(wx + (Math.random() - 0.5) * 6, wz + (Math.random() - 0.5) * 6, c.vx, c.vy, pw);
      }
    } else {
      this.lastWheel = [null, null];
    }
    if (this.skidDirty) {
      this.skidGeo.attributes.position.needsUpdate = true;
      this.skidGeo.setDrawRange(0, this.skidCount * 6);
      this.skidDirty = false;
    }
    for (const p of this.smoke) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        continue;
      }
      const a = p.life / p.max;
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += p.vz * dt;
      p.s.material.opacity = Math.min(1, a * (p.tint ? 0.85 : 0.5));
      if (p.tint) p.s.material.color.copy(DUST).lerp(p.tint, Math.max(0, p.rich * Math.sqrt(a) * a));
      const sc = p.r * (1 + (1 - a) * 2.2);
      p.s.scale.set(sc, sc, 1);
      // keep the puff above the road so the ground never slices it off
      if (p.s.position.y < sc * 0.5 + 1) p.s.position.y = sc * 0.5 + 1;
    }

    if (this.snow) this.snow.update(dt, cam);

    // ---- wheels roll with the car ----
    const fwdSpeed = c.vx * cos + c.vy * sin;
    this.spin -= (fwdSpeed * dt) / 7;
  }

  /** The rival's tyre smoke, in their colour, whenever their ghost is sliding sideways (worked out from how the ghost moves). */
  ghostSmoke(gp, now) {
    const last = this.lastGhostPose;
    this.lastGhostPose = { x: gp.x, y: gp.y, t: now };
    if (!last) return;
    const dt = now - last.t;
    if (dt <= 0 || dt > 0.2) return;
    const vx = (gp.x - last.x) / dt;
    const vy = (gp.y - last.y) / dt;
    const speed = Math.hypot(vx, vy);
    if (speed < 150 || speed > 2500) return; // standing still, or the ghost restarted
    let beta = Math.atan2(vy, vx) - gp.a;
    beta = Math.atan2(Math.sin(beta), Math.cos(beta));
    if (Math.abs(beta) < 0.2) return;
    const cos = Math.cos(gp.a);
    const sin = Math.sin(gp.a);
    for (let s = -1; s <= 1; s += 2) {
      if (Math.random() < 0.5) this.spawnSmoke(gp.x - cos * 24 - sin * 11 * s, gp.y - sin * 24 + cos * 11 * s, vx, vy, 0.7, this.ghostLoadout);
    }
  }

  /** Camera jolt, 0 to 1, for crashes. */
  kick(amount) {
    this.shakeT = Math.max(this.shakeT, amount);
  }

  setFov(target, dt) {
    const cam = this.camera;
    const f = cam.fov + (target - cam.fov) * (1 - Math.exp(-4 * dt));
    if (Math.abs(f - cam.fov) > 0.01) {
      cam.fov = f;
      cam.updateProjectionMatrix();
    }
  }

  poseCar(car, x, z, a, steer, roll, spin, pitch = 0) {
    car.root.position.x = x;
    car.root.position.z = z;
    car.root.rotation.y = -a;
    if (this.terrain) {
      // sit on the ground and tilt with the slope (front and rear wheel heights)
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const hf = this.terrain.heightAt(x + cx * 18, z + cz * 18);
      const hb = this.terrain.heightAt(x - cx * 18, z - cz * 18);
      car.root.rotation.order = 'YZX';
      car.root.rotation.z = Math.atan2(hf - hb, 36);
      car.root.position.y = ROAD_Y + (hf + hb) / 2;
    }
    car.body.rotation.x = roll;
    car.body.rotation.z = pitch; // nose dips under braking, squats under power
    for (const p of car.frontPivots) p.rotation.y = -steer * 0.45;
    for (const w of car.wheels) w.rotation.z = spin;
  }

  draw(sim, ghostPose) {
    const c = sim.car;
    const sf = Math.min(1, Math.hypot(c.vx, c.vy) / PHYS.maxSpeed);
    const slide = !!this.track.slide;
    const roll = -c.steer * sf * (slide ? 0.1 : 0.07) + c.beta * 0.04;
    // body pitch from how hard the car is speeding up or slowing down (slide days only), smoothed so it never twitches
    const fwdNow = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
    const now = performance.now() / 1000;
    const dtp = Math.max(1 / 240, Math.min(0.1, now - (this.lastPitchT || now)));
    const acc = this.lastFwd === undefined ? 0 : (fwdNow - this.lastFwd) / dtp;
    this.lastPitchT = now;
    this.lastFwd = fwdNow;
    const pt = slide ? Math.max(-0.05, Math.min(0.05, -acc * 0.00008)) : 0;
    this.pitch = (this.pitch || 0) + (pt - (this.pitch || 0)) * (1 - Math.exp(-8 * dtp));
    // body roll and the front wheels' angle ease toward their targets so nothing twitches from frame to frame
    const kk = 1 - Math.exp(-14 * dtp);
    this.rollS = (this.rollS || 0) + (roll - (this.rollS || 0)) * kk;
    this.steerS = (this.steerS || 0) + (c.steer - (this.steerS || 0)) * (1 - Math.exp(-22 * dtp));
    this.poseCar(this.car, c.x, c.y, c.a, this.steerS, this.rollS, this.spin, this.pitch);
    this.car.update(performance.now() / 1000);
    this.car.setBoost(c.boostT > 0);

    if (ghostPose) {
      this.ghost.root.visible = true;
      this.poseCar(this.ghost, ghostPose.x, ghostPose.y, ghostPose.a, 0, 0, this.spin);
      this.ghostSmoke(ghostPose, now);
    } else {
      this.ghost.root.visible = false;
      this.lastGhostPose = null;
    }
    this.gl.render(this.scene, this.camera);
  }
}
