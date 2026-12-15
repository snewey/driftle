import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cleanLoadout, itemById, GLOW_COLORS } from './catalog.js';

// Builds a car from a loadout (which body, paint, wheels, spoiler, exhaust, flame colour,
// underglow) plus the player's two drawings. Browser only. Every body keeps the same wheel
// positions and size so cars only differ in looks, never in how they drive or collide.

// The drawing is a grid of square cells, one world unit each: the sides are 56 x 21 cells, the
// bonnet/roof/boot 32 x 56. Each cell is CELL pixels in the saved picture (kept crisp, no smoothing).
export const CELL = 8;
export const DECAL_CELLS = { side: [56, 21], top: [32, 56] };
export const DECAL_SIZE = { side: [56 * CELL, 21 * CELL], top: [32 * CELL, 56 * CELL] };
// The drawings are wrapped onto the painted panels: "side" covers both flanks (mirrored so writing
// reads correctly on each side), "top" covers bonnet, roof and boot.
const SX0 = -28;
const SX1 = 28;
const SY0 = 4;
const SY1 = 25;
const TZ = 16;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function blankDecals() {
  return { side: makeCanvas(...DECAL_SIZE.side), top: makeCanvas(...DECAL_SIZE.top) };
}

/** Turns a saved PNG data URL back into a canvas of the right size (blank if empty or broken). */
export function loadDecal(dataUrl, which) {
  const [w, h] = DECAL_SIZE[which];
  const c = makeCanvas(w, h);
  if (!dataUrl) return Promise.resolve(c);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(c);
    };
    img.onerror = () => resolve(c);
    img.src = dataUrl;
  });
}

// ---- flags: pixel art stamped on the door of the side drawing, in the same square cells as the player's own drawing
const FW = 9;
const FH = 6;
// The flag is stamped on the door panel (below the window line, between the wheel arches), a bit bigger than the grid cells so it reads from the garage and the chase cam.
const FLAG_S = 1.4;
// centred on the middle of the side drawing (28 of 56 cells): the drawing is mirrored on the far side, so any other x puts the flag in a different place on each side of the car
const FLAG_X = 28 - (FW * FLAG_S) / 2;
const FLAG_Y = 10.8;
const stripesV = (...c) => c.map((col, i) => [(i * 9) / c.length, 0, 9 / c.length, 6, col]);
const stripesH = (...c) => c.map((col, i) => [0, (i * 6) / c.length, 9, 6 / c.length, col]);
const nordic = (bg, cross, inner) => {
  const out = [[0, 0, 9, 6, bg], [2, 0, 2, 6, cross], [0, 2, 9, 2, cross]];
  if (inner) out.push([2.5, 0, 1, 6, inner], [0, 2.5, 9, 1, inner]);
  return out;
};
const jackCanton = (w, h) => [[0, 0, w, h, '#012169'], [w / 2 - 0.5, 0, 1, h, '#ffffff'], [0, h / 2 - 0.5, w, 1, '#ffffff'], [w / 2 - 0.25, 0, 0.5, h, '#c8102e'], [0, h / 2 - 0.25, w, 0.5, '#c8102e']];
function flagRects(id) {
  const R = (x, y, w, h, c) => [x, y, w, h, c];
  switch (id) {
    case 'flag_jp': return [R(0, 0, 9, 6, '#ffffff'), R(3, 2, 3, 2, '#bc002d'), R(4, 1, 1, 4, '#bc002d')];
    case 'flag_fr': return stripesV('#0055a4', '#ffffff', '#ef4135');
    case 'flag_it': return stripesV('#009246', '#ffffff', '#ce2b37');
    case 'flag_de': return stripesH('#111111', '#dd0000', '#ffce00');
    case 'flag_nl': return stripesH('#ae1c28', '#ffffff', '#21468b');
    case 'flag_ie': return stripesV('#169b62', '#ffffff', '#ff883e');
    case 'flag_se': return nordic('#006aa7', '#fecc00');
    case 'flag_no': return nordic('#ba0c2f', '#ffffff', '#00205b');
    case 'flag_fi': return nordic('#ffffff', '#003580');
    case 'flag_dk': return nordic('#c8102e', '#ffffff');
    case 'flag_ch': return [R(0, 0, 9, 6, '#d52b1e'), R(3.5, 1, 2, 4, '#ffffff'), R(2.5, 2, 4, 2, '#ffffff')];
    case 'flag_at': return stripesH('#ed2939', '#ffffff', '#ed2939');
    case 'flag_be': return stripesV('#111111', '#fdda24', '#ef3340');
    case 'flag_pl': return stripesH('#ffffff', '#dc143c');
    case 'flag_ua': return stripesH('#0057b7', '#ffd700');
    case 'flag_hu': return stripesH('#cd2a3e', '#ffffff', '#436f4d');
    case 'flag_ro': return stripesV('#002b7f', '#fcd116', '#ce1126');
    case 'flag_es': return [R(0, 0, 9, 1.5, '#aa151b'), R(0, 1.5, 9, 3, '#f1bf00'), R(0, 4.5, 9, 1.5, '#aa151b')];
    case 'flag_pt': return [R(0, 0, 3.6, 6, '#006600'), R(3.6, 0, 5.4, 6, '#ff0000'), R(3, 2, 1.5, 2, '#ffe000')];
    case 'flag_gr': return [...stripesH('#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff'), R(0, 0, 3, 3, '#0d5eaf'), R(1, 0, 1, 3, '#ffffff'), R(0, 1, 3, 1, '#ffffff')];
    case 'flag_tr': return [R(0, 0, 9, 6, '#e30a17'), R(2.8, 1.4, 2.4, 3.2, '#ffffff'), R(3.7, 1.9, 1.7, 2.2, '#e30a17'), R(5.6, 2.5, 1, 1, '#ffffff')];
    case 'flag_in': return [...stripesH('#ff9933', '#ffffff', '#138808'), R(4, 2.5, 1, 1, '#000080')];
    case 'flag_mx': return [...stripesV('#006847', '#ffffff', '#ce1126'), R(4, 2.5, 1, 1, '#8a5a2b')];
    case 'flag_ar': return [...stripesH('#74acdf', '#ffffff', '#74acdf'), R(4, 2.5, 1, 1, '#f6b40e')];
    case 'flag_ng': return stripesV('#008751', '#ffffff', '#008751');
    case 'flag_ca': return [...stripesV('#d52b1e', '#ffffff', '#d52b1e').map((r, i) => (i === 0 ? R(0, 0, 2, 6, r[4]) : i === 1 ? R(2, 0, 5, 6, r[4]) : R(7, 0, 2, 6, r[4]))), R(4, 1.2, 1, 3.6, '#d52b1e'), R(3, 2, 3, 1.5, '#d52b1e'), R(3.5, 1.6, 2, 1, '#d52b1e')];
    case 'flag_au': return [R(0, 0, 9, 6, '#012169'), ...jackCanton(4.5, 3), R(1.5, 4, 1, 1, '#ffffff'), R(6, 3.9, 0.9, 0.9, '#ffffff'), R(7.3, 2.2, 0.8, 0.8, '#ffffff'), R(5.2, 2.3, 0.8, 0.8, '#ffffff'), R(7.1, 4.4, 0.8, 0.8, '#ffffff')];
    case 'flag_nz': return [R(0, 0, 9, 6, '#012169'), ...jackCanton(4.5, 3), R(6, 1, 1, 1, '#cc142b'), R(7.4, 2.8, 1, 1, '#cc142b'), R(5.6, 2.8, 1, 1, '#cc142b'), R(6.6, 4.3, 1, 1, '#cc142b')];
    case 'flag_br': return [R(0, 0, 9, 6, '#009c3b'), R(3.5, 0.5, 2, 1, '#ffdf00'), R(2.5, 1.5, 4, 1, '#ffdf00'), R(1, 2.5, 7, 1, '#ffdf00'), R(2.5, 3.5, 4, 1, '#ffdf00'), R(3.5, 4.5, 2, 1, '#ffdf00'), R(3.5, 2, 2, 2, '#002776'), R(3, 2.5, 3, 1, '#002776')];
    case 'flag_za': return [R(0, 0, 9, 3, '#e03c31'), R(0, 3, 9, 3, '#001489'), R(0, 2, 9, 2, '#ffffff'), R(0, 2.35, 9, 1.3, '#007749'), R(0, 0, 3, 6, '#007749'), R(0, 1, 2.2, 4, '#ffb81c'), R(0, 1.5, 1.7, 3, '#000000')];
    case 'flag_kr': return [R(0, 0, 9, 6, '#ffffff'), R(3.5, 1.5, 2, 1.5, '#cd2e3a'), R(3.5, 3, 2, 1.5, '#0047a0'), R(0.5, 0.5, 1.6, 0.4, '#000'), R(0.5, 1.3, 1.6, 0.4, '#000'), R(6.9, 0.5, 1.6, 0.4, '#000'), R(6.9, 1.3, 1.6, 0.4, '#000'), R(0.5, 4.3, 1.6, 0.4, '#000'), R(0.5, 5.1, 1.6, 0.4, '#000'), R(6.9, 4.3, 1.6, 0.4, '#000'), R(6.9, 5.1, 1.6, 0.4, '#000')];
    case 'flag_pride': return stripesH('#e40303', '#ff8c00', '#ffed00', '#008026', '#004dff', '#750787');
    case 'flag_pirate': return [R(0, 0, 9, 6, '#111111'), R(3, 1, 3, 2, '#ffffff'), R(3.5, 3, 2, 1, '#ffffff'), R(3.5, 1.8, 0.7, 0.7, '#111111'), R(4.9, 1.8, 0.7, 0.7, '#111111'), R(1.5, 4.2, 6, 0.6, '#ffffff'), R(1.5, 5, 6, 0.6, '#ffffff')];
    case 'flag_us': {
      const out = [];
      for (let y = 0; y < 6; y++) out.push(R(0, y, 9, 1, y % 2 ? '#ffffff' : '#b22234'));
      out.push(R(0, 0, 4, 3, '#3c3b6e'));
      for (const [x, y] of [[1, 0], [3, 0], [0, 1], [2, 1], [1, 2], [3, 2]]) out.push(R(x, y, 1, 1, '#ffffff'));
      return out;
    }
    case 'flag_uk': return [R(0, 0, 9, 6, '#012169'), R(0, 0, 1, 1, '#ffffff'), R(1, 1, 1, 1, '#ffffff'), R(2, 2, 1, 1, '#ffffff'), R(6, 3, 1, 1, '#ffffff'), R(7, 4, 1, 1, '#ffffff'), R(8, 5, 1, 1, '#ffffff'), R(8, 0, 1, 1, '#ffffff'), R(7, 1, 1, 1, '#ffffff'), R(6, 2, 1, 1, '#ffffff'), R(2, 3, 1, 1, '#ffffff'), R(1, 4, 1, 1, '#ffffff'), R(0, 5, 1, 1, '#ffffff'), R(3, 0, 3, 6, '#ffffff'), R(0, 2, 9, 2, '#ffffff'), R(4, 0, 1, 6, '#c8102e'), R(0, 2, 9, 1, '#c8102e'), R(0, 3, 9, 1, '#c8102e')];
    case 'flag_check':
    case 'flag_checkred':
    case 'flag_victory': {
      const col = id === 'flag_check' ? ['#ffffff', '#111111'] : id === 'flag_checkred' ? ['#ffffff', '#d92b2b'] : ['#111111', '#ffc83a'];
      const out = [R(0, 0, 9, 6, col[0])];
      for (let y = 0; y < 6; y++) for (let x = 0; x < 9; x++) if ((x + y) % 2 === 0) out.push(R(x, y, 1, 1, col[1]));
      return out;
    }
    default: return null;
  }
}

/** The flag as a tiny inline picture for the garage cards. */
export function flagSvg(id) {
  const rects = flagRects(id);
  if (!rects) return '';
  return `<svg viewBox="0 0 ${FW} ${FH}" preserveAspectRatio="none" shape-rendering="crispEdges">${rects.map(([x, y, w, h, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`).join('')}</svg>`;
}

/** Draws the chosen flag onto the side drawing. base = the player's own drawing canvas; returns a canvas to use as the texture. */
function composeSide(base, flagId, into) {
  const rects = flagRects(flagId);
  if (!rects) return base;
  const out = into || makeCanvas(base.width, base.height);
  const g = out.getContext('2d');
  g.clearRect(0, 0, out.width, out.height);
  g.drawImage(base, 0, 0);
  for (const [x, y, w, h, c] of rects) {
    g.fillStyle = c;
    g.fillRect(Math.round((FLAG_X + x * FLAG_S) * CELL), Math.round((FLAG_Y + y * FLAG_S) * CELL), Math.ceil(w * FLAG_S * CELL), Math.ceil(h * FLAG_S * CELL));
  }
  return out;
}

export function decalIsBlank(canvas) {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return false;
  return true;
}

// ---- small textures ---------------------------------------------------------

const R_W = 6.4; // wheel radius (and axle height)
const rimCache = new Map();
function rimTexture(id) {
  if (rimCache.has(id)) return rimCache.get(id);
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const disc = (r, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(32, 32, r, 0, Math.PI * 2);
    g.fill();
  };
  const spokes = (n, len, width, color) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.beginPath();
      g.moveTo(32, 32);
      g.lineTo(32 + Math.cos(a) * len, 32 + Math.sin(a) * len);
      g.stroke();
    }
  };
  const ring = (r, width, color) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(32, 32, r, 0, Math.PI * 2);
    g.stroke();
  };
  g.fillStyle = '#17181c';
  g.fillRect(0, 0, 64, 64);
  if (id === 'whl_sport') {
    spokes(5, 24, 6, '#e3e8ef');
    ring(26, 3, '#e3e8ef');
    disc(6, '#e3e8ef');
  } else if (id === 'whl_gold') {
    disc(28, '#2a2210');
    for (let i = 0; i < 12; i++) spokes(12, 26, 2, '#e8b43a');
    ring(27, 4, '#f5cf62');
    disc(7, '#f5cf62');
  } else if (id === 'whl_lime') {
    g.shadowColor = '#c6ff2e';
    g.shadowBlur = 8;
    spokes(5, 22, 5, '#c6ff2e');
    ring(25, 4, '#c6ff2e');
    disc(5, '#c6ff2e');
  } else if (id === 'whl_flame') {
    disc(28, '#2a1006');
    for (let i = 0; i < 8; i++) spokes(8, 25, 3, i % 2 ? '#ffb02e' : '#ff4a1f');
    ring(27, 4, '#ff7a1f');
    disc(7, '#ffd36a');
  } else if (id === 'whl_ice') {
    disc(28, '#0e1a26');
    spokes(10, 25, 3, '#dff3ff');
    ring(27, 3, '#9fd8ff');
    disc(6, '#ffffff');
  } else if (id === 'whl_rainbow') {
    disc(28, '#14131c');
    ['#ff3d71', '#ffa62b', '#ffe23b', '#3dff7a', '#2de2ff', '#a24bff'].forEach((col, i) => {
      g.save();
      g.translate(32, 32);
      g.rotate((i / 6) * Math.PI * 2);
      g.fillStyle = col;
      g.fillRect(-3, -26, 6, 22);
      g.restore();
    });
    ring(27, 4, '#ffffff');
    disc(6, '#ffffff');
  } else if (id === 'whl_black') {
    disc(28, '#08080a');
    spokes(5, 24, 5, '#2b2e35');
    ring(27, 3, '#4a4f59');
    disc(6, '#c8102e');
  } else if (id === 'whl_white') {
    disc(28, '#f1f3f7');
    spokes(6, 24, 5, '#d5d9e1');
    ring(27, 3, '#ffffff');
    disc(6, '#9aa3b2');
  } else if (id === 'whl_red') {
    spokes(5, 24, 6, '#ff2d2d');
    ring(26, 3, '#ffffff');
    disc(6, '#ff2d2d');
  } else if (id === 'whl_bronze') {
    disc(28, '#241608');
    spokes(12, 26, 2, '#b8793a');
    ring(27, 4, '#d9a066');
    disc(7, '#d9a066');
  } else if (id === 'whl_chrome') {
    disc(28, '#cfd6e0');
    spokes(8, 25, 4, '#ffffff');
    ring(27, 4, '#ffffff');
    disc(7, '#8a93a0');
  } else if (id === 'whl_star') {
    disc(28, '#14131c');
    g.fillStyle = '#ffd23b';
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? 11 : 26;
      g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    ring(27, 3, '#ff7a1f');
    disc(5, '#14131c');
  } else if (id === 'whl_target') {
    disc(28, '#e03030');
    disc(22, '#ffffff');
    disc(16, '#e03030');
    disc(10, '#ffffff');
    disc(4, '#e03030');
  } else if (id === 'whl_blue' || id === 'whl_pink' || id === 'whl_purple') {
    const col = id === 'whl_blue' ? '#35a7ff' : id === 'whl_pink' ? '#ff4fa3' : '#a24bff';
    g.shadowColor = col;
    g.shadowBlur = 8;
    spokes(6, 22, 4, col);
    ring(25, 4, col);
    disc(5, col);
  } else {
    // steelies: plain grey with bolt holes
    disc(27, '#555b66');
    disc(20, '#6b727e');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.fillStyle = '#1a1c21';
      g.beginPath();
      g.arc(32 + Math.cos(a) * 11, 32 + Math.sin(a) * 11, 3, 0, Math.PI * 2);
      g.fill();
    }
    disc(4, '#2b2e35');
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  rimCache.set(id, t);
  return t;
}

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,.95)');
  grad.addColorStop(0.5, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

// ---- paint with the drawings on top ------------------------------------------

function paintMaterial(item, decalTex, gridU) {
  const color = item.color;
  let m;
  if (item.finish === 'matte') m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 });
  else if (item.finish === 'metal') m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.65, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.1 });
  else if (item.finish === 'chrome') m = new THREE.MeshStandardMaterial({ color, roughness: 0.06, metalness: 1, envMapIntensity: 1.3 });
  else m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSide = { value: decalTex.side };
    shader.uniforms.uTop = { value: decalTex.top };
    shader.uniforms.uGrid = gridU;
    shader.uniforms.uSideCells = { value: new THREE.Vector2(...DECAL_CELLS.side) };
    shader.uniforms.uTopCells = { value: new THREE.Vector2(...DECAL_CELLS.top) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aDecal;\nvarying vec3 vDecal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDecal = aDecal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSide;\nuniform sampler2D uTop;\nuniform float uGrid;\nuniform vec2 uSideCells;\nuniform vec2 uTopCells;\nvarying vec3 vDecal;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nif (vDecal.z < 1.5) { vec4 dc = vDecal.z < 0.5 ? texture2D(uSide, vDecal.xy) : texture2D(uTop, vDecal.xy); diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb, dc.a); vec2 cells = vDecal.z < 0.5 ? uSideCells : uTopCells; vec2 gf = abs(fract(vDecal.xy * cells) - 0.5); float gl = step(0.455, max(gf.x, gf.y)); diffuseColor.rgb *= 1.0 - 0.3 * uGrid * gl; }'
      );
  };
  m.customProgramCacheKey = () => 'driftle-decal-' + m.type;
  return m;
}

/** Per-vertex drawing coordinates for a painted box, in the car's own space. */
function addDecalCoords(mesh) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const out = new Float32Array(pos.count * 3);
  const cl = (v) => Math.min(1, Math.max(0, v));
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) + mesh.position.x;
    const py = pos.getY(i) + mesh.position.y;
    const pz = pos.getZ(i) + mesh.position.z;
    const nx = nor.getX(i);
    const ny = nor.getY(i);
    const nz = nor.getZ(i);
    if (Math.abs(nz) > 0.5) {
      const u = (px - SX0) / (SX1 - SX0);
      out[i * 3] = cl(nz > 0 ? u : 1 - u);
      out[i * 3 + 1] = cl((py - SY0) / (SY1 - SY0));
      out[i * 3 + 2] = 0;
    } else if (ny > 0.5) {
      out[i * 3] = cl((pz + TZ) / (2 * TZ));
      out[i * 3 + 1] = cl((px - SX0) / (SX1 - SX0));
      out[i * 3 + 2] = 1;
    } else {
      out[i * 3 + 2] = 2;
    }
    void nx;
  }
  geo.setAttribute('aDecal', new THREE.BufferAttribute(out, 3));
}

// ---- shapes ---------------------------------------------------------------------

function roundedBox(w, h, d, r) {
  const rr = Math.max(0.05, Math.min(r, Math.min(w, h, d) / 2.05));
  return new RoundedBoxGeometry(w, h, d, 3, rr);
}

/** A cabin with leaning windscreen and tapered sides: bottom and top rectangles joined by flat faces. */
function taperedHull(len0, len1, w0, w1, h, shift) {
  const v = [];
  const P = (x, y, z) => v.push(x, y, z);
  const c = (x, y, z) => [x, y, z];
  const b = [c(-len0 / 2, 0, -w0 / 2), c(len0 / 2, 0, -w0 / 2), c(len0 / 2, 0, w0 / 2), c(-len0 / 2, 0, w0 / 2)];
  const t = [c(-len1 / 2 + shift, h, -w1 / 2), c(len1 / 2 + shift, h, -w1 / 2), c(len1 / 2 + shift, h, w1 / 2), c(-len1 / 2 + shift, h, w1 / 2)];
  const quad = (A, B, C, D) => {
    P(...A); P(...B); P(...C);
    P(...A); P(...C); P(...D);
  };
  quad(b[0], b[3], t[3], t[0]); // back
  quad(b[2], b[1], t[1], t[2]); // front
  quad(b[1], b[0], t[0], t[1]); // side -z
  quad(b[3], b[2], t[2], t[3]); // side +z
  quad(t[0], t[3], t[2], t[1]); // top
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * The main painted body as one smooth shell: rounded cross-sections lofted along the car, narrowing
 * and dropping towards the nose and tail, slightly crowned on top.
 */
function shellGeometry({ L, W, y0, y1, noseDrop = 1.6, tailDrop = 1, tapF = 3.2, tapR = 2.4, crown = 0.9 }) {
  const N = 36;
  const K = 5; // points per rounded corner
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const ring = [];
  const rings = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N; // 0 rear .. 1 front
    const x = (u - 0.5) * L;
    const hw = W / 2 - tapF * Math.pow(ss(0.72, 1, u), 2) - tapR * Math.pow(ss(0.8, 1, 1 - u), 2);
    const top = y1 - noseDrop * Math.pow(ss(0.62, 1, u), 1.6) - tailDrop * Math.pow(ss(0.84, 1, 1 - u), 1.6);
    const bot = y0 + 0.7 * ss(0.85, 1, u) + 0.5 * ss(0.9, 1, 1 - u);
    const rc = Math.min(3.4, (top - bot) * 0.42, hw * 0.5);
    const rb = Math.min(1.4, rc);
    const pts = [];
    // clockwise round the section (seen from the front): bottom-left, bottom-right, top-right, top-left
    const corner = (cx, cy, r, a0) => {
      for (let k = 0; k <= K; k++) {
        const a = a0 + (k / K) * (Math.PI / 2);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    };
    corner(-hw + rb, bot + rb, rb, Math.PI); // bottom-left
    corner(hw - rb, bot + rb, rb, Math.PI * 1.5); // bottom-right
    corner(hw - rc, top - rc, rc, 0); // top-right
    corner(-hw + rc, top - rc, rc, Math.PI / 2); // top-left
    rings.push({ x, pts: pts.map(([z, y]) => [z, y + (y > (top + bot) / 2 ? crown * (1 - Math.pow(Math.abs(z) / hw, 2)) : 0)]) });
  }
  void ring;
  const M = rings[0].pts.length;
  const pos = [];
  for (const r of rings) for (const [z, y] of r.pts) pos.push(r.x, y, z);
  // centre points for the end caps
  const cRear = pos.length / 3;
  pos.push(rings[0].x, (y0 + y1) / 2, 0);
  const cFront = cRear + 1;
  pos.push(rings[N].x, (y0 + y1) / 2, 0);
  const idx = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * M + j;
      const b = i * M + ((j + 1) % M);
      const c = (i + 1) * M + j;
      const d = (i + 1) * M + ((j + 1) % M);
      idx.push(a, c, b, b, c, d);
    }
  }
  for (let j = 0; j < M; j++) {
    const b = (j + 1) % M;
    idx.push(cRear, j, b); // rear cap
    idx.push(cFront, N * M + b, N * M + j); // front cap
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---- bodies ---------------------------------------------------------------------
// Each returns where the rear deck is, so spoilers and exhausts line up.

const BODIES = {
  car_hatch(k) {
    k.shell({ L: 56, W: 28, y0: 2.6, y1: 15 });
    k.glass(22, 8, 22, -5, 19, 0);
    k.dark(2.6, 2.4, 26, 28, 4.2, 0);
    k.dark(2.6, 2.4, 26, -28, 4.2, 0);
    if (!k.ghost) k.basic(0xf4f4f4, 30, 0.4, 5, 12, 15.2, 0);
    k.basic(0xfff2b0, 1.5, 3, 5, 28.4, 12, 9);
    k.basic(0xfff2b0, 1.5, 3, 5, 28.4, 12, -9);
    k.basic(0xff2b2b, 1.5, 3, 6, -28.4, 12, 9);
    k.basic(0xff2b2b, 1.5, 3, 6, -28.4, 12, -9);
    return { deckY: 15, spoilerX: -26, span: 32, tailX: -28, pipeY: 8, halfW: 14 };
  },
  car_coupe(k) {
    // rear-engined sports coupe: short sloping nose, round headlamps, long fastback roof, ducktail
    k.shell({ L: 58, W: 28, y0: 2.6, y1: 13.8, noseDrop: 3.6, tailDrop: 2.4, tapF: 4.2, tapR: 1.4, crown: 1.5 });
    k.glass(23, 6.4, 21, -4.5, 16.9, 0, { topCut: 11, shift: -2.4 });
    k.dark(2.6, 2.4, 24, 29, 4.2, 0);
    k.dark(2.6, 2.4, 24, -29, 4.2, 0);
    k.lamp(2.9, 28.6, 11.2, 9.2);
    k.lamp(2.9, 28.6, 11.2, -9.2);
    k.basic(0xff2b2b, 1.2, 1.6, 22, -29.4, 11.4, 0);
    // racing roundels on the doors
    if (!k.ghost) {
      const c = makeCanvas(64, 64);
      const g = c.getContext('2d');
      g.fillStyle = '#f4f1ea';
      g.beginPath();
      g.arc(32, 32, 30, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#16181c';
      g.font = 'bold 34px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('21', 32, 35);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      for (const sd of [-1, 1]) {
        const d = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24), new THREE.MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        d.position.set(-1, 9.4, sd * 14.15);
        if (sd < 0) d.rotation.y = Math.PI;
        k.body.add(d);
      }
    }
    return { deckY: 13, spoilerX: -27, span: 28, tailX: -29, pipeY: 7.4, halfW: 14 };
  },
  car_muscle(k) {
    k.shell({ L: 58, W: 30, y0: 2.6, y1: 16, noseDrop: 1.4 });
    k.glass(20, 7, 23, -8, 19.5, 0);
    k.paint(12, 3, 10, 14, 17.5, 0);
    k.dark(8, 0.6, 6, 14, 19.1, 0);
    k.dark(2.6, 2.4, 28, 29, 4.2, 0);
    k.dark(2.6, 2.4, 28, -29, 4.2, 0);
    k.basic(0xfff2b0, 1.5, 4, 5, 29.9, 13, 10);
    k.basic(0xfff2b0, 1.5, 4, 5, 29.9, 13, -10);
    k.basic(0xff2b2b, 1.5, 4, 7, -29.9, 13.5, 10);
    k.basic(0xff2b2b, 1.5, 4, 7, -29.9, 13.5, -10);
    return { deckY: 16, spoilerX: -27, span: 34, tailX: -29, pipeY: 8, halfW: 15 };
  },
  car_pickup(k) {
    k.shell({ L: 58, W: 28, y0: 2.6, y1: 15, noseDrop: 1.4, tailDrop: 0.4 });
    k.glass(18, 9, 23, 6, 19.5, 0);
    k.paint(2, 6, 26, -28, 18, 0);
    k.paint(24, 6, 2, -16, 18, 13);
    k.paint(24, 6, 2, -16, 18, -13);
    k.dark(26, 1, 26, -16, 15.2, 0);
    k.dark(2.6, 2.4, 26, 29, 4.2, 0);
    k.dark(2.6, 2.4, 26, -29, 4.2, 0);
    k.basic(0xfff2b0, 1.5, 3, 5, 29.4, 12, 9);
    k.basic(0xfff2b0, 1.5, 3, 5, 29.4, 12, -9);
    k.basic(0xff2b2b, 1.5, 3, 5, -29.4, 12, 9);
    k.basic(0xff2b2b, 1.5, 3, 5, -29.4, 12, -9);
    return { deckY: 21, spoilerX: -27, span: 28, tailX: -29, pipeY: 7.6, halfW: 14 };
  },
  car_wedge(k) {
    k.shell({ L: 58, W: 32, y0: 2.6, y1: 12, noseDrop: 1.8, tapF: 5, tapR: 3 });
    k.glass(16, 5, 18, -4, 14.5, 0);
    k.paint(14, 1.2, 28, -20, 12.6, 0);
    k.dark(5, 1.5, 34, 29, 6.8, 0);
    k.dark(2.6, 2.4, 26, -29, 4.2, 0);
    k.basic(0xfff2b0, 1.5, 1.6, 9, 29.2, 10, 10);
    k.basic(0xfff2b0, 1.5, 1.6, 9, 29.2, 10, -10);
    k.basic(0xff2b2b, 1.2, 1.8, 28, -29.6, 10.5, 0);
    return { deckY: 13.2, spoilerX: -27, span: 32, tailX: -29, pipeY: 8, halfW: 16 };
  },
};

// ---- spoilers -----------------------------------------------------------------------

function buildSpoiler(id, k, m) {
  const x = m.spoilerX;
  const y = m.deckY;
  const span = m.span;
  const posts = (h, zOff, mat) => {
    for (const s of [-1, 1]) k.box(mat || k.darkMat, 2, h, 2, x + 1, y + h / 2, s * zOff);
  };
  if (id === 'spo_none') return;
  if (id === 'spo_duck') {
    k.paint(6, 2, span - 2, x + 1, y + 1, 0);
  } else if (id === 'spo_tall') {
    posts(13, 9);
    k.paint(10, 2, span, x, y + 14, 0);
  } else if (id === 'spo_carbon') {
    posts(9, 9);
    k.box(k.carbonMat, 9, 1.4, span + 2, x, y + 10, 0);
    for (const s of [-1, 1]) k.box(k.carbonMat, 9, 5, 1, x, y + 10.5, s * (span / 2 + 1));
  } else if (id === 'spo_double') {
    posts(12, 9);
    k.paint(8, 1.4, span, x, y + 8, 0);
    k.paint(6, 1.4, span, x - 1, y + 13, 0);
    for (const s of [-1, 1]) k.box(k.carbonMat, 8, 8, 1, x, y + 10.5, s * (span / 2 + 0.5));
  } else if (id === 'spo_lip') {
    k.paint(3, 1.2, span - 4, x + 2, y + 0.8, 0);
  } else if (id === 'spo_wide') {
    posts(7, 9);
    k.paint(8, 1.6, span + 10, x, y + 8.5, 0);
  } else if (id === 'spo_hoop') {
    posts(16, 10);
    k.paint(4, 2, span + 4, x, y + 17, 0);
    for (const s of [-1, 1]) k.paint(4, 17, 1.6, x, y + 8.5, s * 11);
  } else if (id === 'spo_swan') {
    posts(11, 9);
    k.paint(10, 1.6, span, x - 3, y + 12.5, 0);
    for (const s of [-1, 1]) {
      k.box(k.darkMat, 5, 1.4, 1.4, x - 1, y + 11.3, s * 9);
      k.paint(10, 5, 1, x - 3, y + 11, s * (span / 2));
    }
  } else if (id === 'spo_triple') {
    posts(17, 9);
    k.paint(9, 1.4, span, x, y + 8, 0);
    k.paint(7, 1.4, span, x - 1, y + 12.5, 0);
    k.paint(5, 1.4, span, x - 2, y + 17, 0);
    for (const s of [-1, 1]) k.box(k.carbonMat, 9, 10, 1, x - 1, y + 12.5, s * (span / 2 + 0.5));
  } else if (id === 'spo_neon') {
    posts(9, 9);
    k.box(k.carbonMat, 9, 1.4, span, x, y + 10, 0);
    k.box(k.neonMat, 1, 1, span, x - 4.6, y + 10, 0);
    for (const s of [-1, 1]) k.box(k.neonMat, 9, 4, 1, x, y + 10.5, s * (span / 2 + 0.5));
  } else if (id === 'spo_gold') {
    posts(6, 9, k.goldMat);
    k.box(k.goldMat, 7, 1.5, span, x, y + 7.5, 0);
  } else if (id === 'spo_rainbow') {
    posts(9, 9);
    ['#ff3d71', '#ffa62b', '#ffe23b', '#3dff7a', '#2de2ff', '#a24bff'].forEach((col, i) => {
      k.basic(parseInt(col.slice(1), 16), 8, 1.6, span / 6, x, y + 10, -span / 2 + ((i + 0.5) * span) / 6);
    });
  } else {
    // stock wing
    posts(6, 9);
    k.paint(7, 1.5, span, x, y + 7.5, 0);
  }
}

// ---- exhausts -----------------------------------------------------------------------
// Returns where the boost flames come out: { x, y, z, scale, up }.

function buildExhaust(id, k, m) {
  const pipe = (r, len, x, y, z, mat) => {
    const geo = new THREE.CylinderGeometry(r, r, len, 12);
    geo.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = !k.ghost;
    k.body.add(mesh);
    return mesh;
  };
  const tail = m.tailX;
  const y = m.pipeY;
  const flames = [];
  if (id === 'exh_dual') {
    for (const z of [-8, 8]) {
      pipe(3, 7, tail - 2, y, z, k.chromeMat);
      flames.push({ x: tail - 6, y, z, scale: 1 });
    }
  } else if (id === 'exh_quad') {
    for (const z of [-11, -5.5, 5.5, 11]) {
      pipe(2.3, 6, tail - 1.5, y, z, k.chromeMat);
      flames.push({ x: tail - 5, y, z, scale: 0.75 });
    }
  } else if (id === 'exh_mega') {
    const geo = new THREE.CylinderGeometry(5.6, 3.2, 8, 14);
    geo.rotateZ(Math.PI / 2); // wide end faces the back
    const mesh = new THREE.Mesh(geo, k.chromeMat);
    mesh.position.set(tail - 2.5, y + 0.5, 0);
    k.body.add(mesh);
    flames.push({ x: tail - 7, y: y + 0.5, z: 0, scale: 1.6 });
  } else if (id === 'exh_side') {
    for (const s of [-1, 1]) {
      pipe(1.8, 20, -2, 6.2, s * (m.halfW + 1.4), k.chromeMat);
      flames.push({ x: tail - 3, y, z: s * 9, scale: 0.9 });
      pipe(2, 5, tail - 1.5, y, s * 9, k.darkMat);
    }
  } else if (id === 'exh_stack') {
    for (const s of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(2, 2, 18, 12);
      const mesh = new THREE.Mesh(geo, k.chromeMat);
      mesh.position.set(-13, 23, s * (m.halfW - 1));
      k.body.add(mesh);
      flames.push({ x: -13, y: 32, z: s * (m.halfW - 1), scale: 0.7, up: true });
    }
  } else if (id === 'exh_trio') {
    for (const z of [-8, 0, 8]) {
      pipe(2.4, 6, tail - 1.5, y, z, k.chromeMat);
      flames.push({ x: tail - 5, y, z, scale: 0.8 });
    }
  } else if (id === 'exh_center') {
    pipe(4, 7, tail - 2, y, 0, k.chromeMat);
    flames.push({ x: tail - 6, y, z: 0, scale: 1.3 });
  } else if (id === 'exh_gold' || id === 'exh_neon') {
    const mat = id === 'exh_gold' ? k.goldMat : k.neonMat;
    for (const z of [-8, 8]) {
      pipe(3, 7, tail - 2, y, z, mat);
      flames.push({ x: tail - 6, y, z, scale: 1 });
    }
  } else if (id === 'exh_titan') {
    for (const z of [-11, -5.5, 5.5, 11]) {
      pipe(2.3, 6, tail - 1.5, y, z, k.titanMat);
      flames.push({ x: tail - 5, y, z, scale: 0.75 });
    }
  } else if (id === 'exh_rocket') {
    const geo = new THREE.CylinderGeometry(6.5, 3.6, 10, 16);
    geo.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, k.darkMat);
    mesh.position.set(tail - 3.5, y + 0.8, 0);
    k.body.add(mesh);
    pipe(5.4, 1, tail - 8, y + 0.8, 0, k.ghost ? k.darkMat : new THREE.MeshBasicMaterial({ color: 0xff7a1f }));
    pipe(2.8, 1.2, tail - 8.2, y + 0.8, 0, k.ghost ? k.darkMat : new THREE.MeshBasicMaterial({ color: 0xffe9a0 }));
    flames.push({ x: tail - 9, y: y + 0.8, z: 0, scale: 1.8 });
  } else {
    for (const z of [-9, 9]) {
      pipe(2.2, 5, tail - 1.5, y, z, k.darkMat);
      flames.push({ x: tail - 4.5, y, z, scale: 1 });
    }
  }
  return flames;
}

// ---- the car --------------------------------------------------------------------------

/**
 * @param loadout  chosen part ids (anything unknown falls back to the free defaults)
 * @param opts.ghost  see-through, no flames or glow
 * @param opts.decals { side, top } canvases with the player's drawings
 */
export function buildCar(loadoutIn, { ghost = false, decals = null } = {}) {
  const loadout = cleanLoadout(loadoutIn);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const decalCanvases = decals || blankDecals();
  const flagOn = !!flagRects(loadout.flag);
  const sideComposite = flagOn ? composeSide(decalCanvases.side, loadout.flag) : null;
  const decalTex = {};
  for (const w of ['side', 'top']) {
    const t = new THREE.CanvasTexture(w === 'side' && sideComposite ? sideComposite : decalCanvases[w]);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    decalTex[w] = t;
  }

  const ghostMat = ghost ? new THREE.MeshBasicMaterial({ color: 0x7ee8ff, transparent: true, opacity: 0.4, depthWrite: false }) : null;
  const paintItem = itemById(loadout.paint);
  const gridU = { value: 0 };
  const paintMeshes = [];
  const paintMat = ghostMat || paintMaterial(paintItem, decalTex, gridU);
  const lambert = (c) => ghostMat || new THREE.MeshLambertMaterial({ color: c });
  const darkMat = ghostMat || new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.6, metalness: 0.2 });
  const glassMat = ghostMat || new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  const carbonMat = ghostMat || new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.35, metalness: 0.5 });
  const chromeMat = ghostMat || new THREE.MeshStandardMaterial({ color: 0xe6e9ef, roughness: 0.08, metalness: 1, envMapIntensity: 1.3 });

  const goldMat = ghostMat || new THREE.MeshStandardMaterial({ color: 0xf2b92e, roughness: 0.18, metalness: 1, envMapIntensity: 1.3 });
  const titanMat = ghostMat || new THREE.MeshStandardMaterial({ color: 0x5a4ec2, roughness: 0.25, metalness: 1, envMapIntensity: 1.2 });
  const neonMat = ghostMat || new THREE.MeshBasicMaterial({ color: 0x2dffb0 });
  const k = {
    ghost,
    body,
    darkMat,
    carbonMat,
    chromeMat,
    goldMat,
    titanMat,
    neonMat,
    box(mat, w, h, d, x, y, z, r = 0) {
      const m = new THREE.Mesh(r ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = !ghost;
      body.add(m);
      return m;
    },
    paint(w, h, d, x, y, z) {
      const m = k.box(paintMat, w, h, d, x, y, z, Math.min(2.4, Math.min(w, h, d) * 0.4));
      if (!ghost) {
        addDecalCoords(m);
        paintMeshes.push(m);
      }
      return m;
    },
    shell(spec) {
      const m = new THREE.Mesh(shellGeometry(spec), paintMat);
      m.castShadow = !ghost;
      body.add(m);
      if (!ghost) {
        addDecalCoords(m);
        paintMeshes.push(m);
      }
      return m;
    },
    dark: (w, h, d, x, y, z) => k.box(darkMat, w, h, d, x, y, z, 0.8),
    // the cabin glass is a tapered shape: raked windscreen and rear window, sides that lean in
    glass(w, h, d, x, y, z, opt = {}) {
      const lt = Math.max(6, w - (opt.topCut ?? 6));
      const wt = Math.max(8, d - 5);
      const sh = opt.shift ?? -1.2;
      const geo = taperedHull(w + 5, lt, d + 0.5, wt, h, sh);
      k.cab = { x, y, w, h, d };
      // painted roof that sits on the top of the glass
      k.paint(lt + 1.4, 1.5, wt + 1.2, x + sh, y + h / 2 + 0.2, z);
      const m = new THREE.Mesh(geo, glassMat);
      m.position.set(x, y - h / 2, z);
      m.castShadow = !ghost;
      body.add(m);
      return m;
    },
    // round headlamp: chrome ring with a lit lens
    lamp(r, x, y, z) {
      if (ghost) return;
      const ringGeo = new THREE.CylinderGeometry(r, r, 1.4, 20);
      ringGeo.rotateZ(Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, chromeMat);
      ring.position.set(x, y, z);
      body.add(ring);
      const lensGeo = new THREE.CylinderGeometry(r * 0.82, r * 0.82, 1.5, 20);
      lensGeo.rotateZ(Math.PI / 2);
      const lens = new THREE.Mesh(lensGeo, new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff2c0, emissiveIntensity: 1.2, roughness: 0.15 }));
      lens.position.set(x + 0.2, y, z);
      body.add(lens);
    },
    // lamps: a dark housing with a lit lens
    basic(c, w, h, d, x, y, z) {
      const lit = c === 0xff2b2b ? 0xff2020 : c === 0xfff2b0 ? 0xfff2b0 : c;
      const mat = ghostMat || new THREE.MeshStandardMaterial({ color: c === 0xf4f4f4 ? c : 0x201a18, emissive: lit, emissiveIntensity: c === 0xf4f4f4 ? 0 : 1.1, roughness: 0.25, metalness: 0 });
      return k.box(mat, w, h, d, x, y, z, 0.5);
    },
  };

  const buildBody = BODIES[loadout.car] || BODIES.car_hatch;
  const meta = buildBody(k);
  buildSpoiler(loadout.spoiler, k, meta);
  const flameSpots = buildExhaust(loadout.exhaust, k, meta);

  // body details that make it read as a real car
  {
    const fx = Math.abs(meta.tailX) + 0.3;
    const hw = meta.halfW;
    const cab = k.cab;
    // grille and lower intake
    k.box(darkMat, 1.2, 3.2, 12, fx - 0.2, 8.4, 0, 0.5);
    k.box(darkMat, 1.2, 1.6, 20, fx - 0.4, 5.6, 0, 0.5);
    k.box(darkMat, 1.0, 1.4, 22, -fx + 0.2, 5.4, 0, 0.5); // rear diffuser
    // door shut lines
    // (left off when a flag is on the door, so no seam line runs through the flag)
    if (cab && !flagOn) for (const dx of [-cab.w * 0.12, cab.w * 0.3]) for (const sd of [-1, 1]) k.box(darkMat, 0.35, 6.4, 0.25, cab.x + dx, 10, sd * (hw + 0.08));
    // wing mirrors
    if (cab) for (const sd of [-1, 1]) k.paint(2.6, 1.8, 3.4, cab.x + cab.w / 2 - 1.5, cab.y - cab.h * 0.45, sd * (cab.d / 2 + 2.6));
    // wheel arches: dark opening with a painted lip
    const archGeo = new THREE.CylinderGeometry(7.9, 7.9, 0.8, 24);
    archGeo.rotateX(Math.PI / 2);
    const lipGeo = new THREE.TorusGeometry(8.0, 0.6, 6, 24, Math.PI * 1.18);
    lipGeo.rotateZ(Math.PI / 2 - Math.PI * 0.59);
    for (const [x, sd] of [[17, 1], [17, -1], [-17, 1], [-17, -1]]) {
      // wide fender block: fills the space between the narrower body and the wheel arch so the tyre never shows through the car
      k.paint(17, 10.6, 4.4, x, 8.7, sd * (hw - 1.8));
      const arch = new THREE.Mesh(archGeo, darkMat);
      arch.position.set(x, R_W, sd * (hw + 0.15));
      body.add(arch);
      if (!ghost) {
        const lip = new THREE.Mesh(lipGeo, paintMat);
        lip.position.set(x, R_W, sd * (hw + 0.4));
        body.add(lip);
      }
    }
  }

  // wheels: same size and place on every car
  const tyreProfile = [
    [3.9, -2.5], [5.0, -2.6], [5.8, -2.4], [6.25, -1.8], [6.4, -1.0], [6.4, 1.0], [6.25, 1.8], [5.8, 2.4], [5.0, 2.6], [3.9, 2.5],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyreGeo = new THREE.LatheGeometry(tyreProfile, 28);
  tyreGeo.rotateX(Math.PI / 2);
  const rimDiscA = new THREE.CircleGeometry(4.3, 28);
  rimDiscA.translate(0, 0, 2.1);
  const rimDiscB = new THREE.CircleGeometry(4.3, 28);
  rimDiscB.rotateY(Math.PI);
  rimDiscB.translate(0, 0, -2.1);
  const lipRing = new THREE.TorusGeometry(4.25, 0.38, 8, 28);
  const discGeo = new THREE.CylinderGeometry(3.3, 3.3, 0.6, 20);
  discGeo.rotateX(Math.PI / 2);
  const tire = ghost ? ghostMat : new THREE.MeshStandardMaterial({ color: 0x131417, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const rim = ghost ? ghostMat : new THREE.MeshStandardMaterial({ map: rimTexture(loadout.wheels), roughness: 0.3, metalness: 0.55, envMapIntensity: 0.9 });
  const brakeMat = ghost ? ghostMat : new THREE.MeshStandardMaterial({ color: 0x5b5f68, roughness: 0.45, metalness: 0.8 });
  const wheels = [];
  const frontPivots = [];
  for (const [x, z] of [[17, meta.halfW - 1.1], [17, -(meta.halfW - 1.1)], [-17, meta.halfW - 1.1], [-17, -(meta.halfW - 1.1)]]) {
    const w = new THREE.Group();
    const mk = (geo, mat) => {
      const mm = new THREE.Mesh(geo, mat);
      mm.castShadow = !ghost && mat === tire;
      w.add(mm);
      return mm;
    };
    mk(tyreGeo, tire);
    mk(rimDiscA, rim);
    mk(rimDiscB, rim);
    mk(discGeo, brakeMat);
    if (!ghost) {
      for (const zz of [2.15, -2.15]) {
        const r = mk(lipRing, chromeMat);
        r.position.z = zz;
      }
    }
    wheels.push(w);
    if (x > 0) {
      const pivot = new THREE.Group();
      pivot.position.set(x, R_W, z);
      pivot.add(w);
      body.add(pivot);
      frontPivots.push(pivot);
    } else {
      w.position.set(x, R_W, z);
      body.add(w);
    }
  }

  // soft contact shadow under the car
  if (!ghost) {
    const sc = makeCanvas(128, 128);
    const g = sc.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,.65)');
    grad.addColorStop(0.55, 'rgba(0,0,0,.32)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const st = new THREE.CanvasTexture(sc);
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(82, 52), new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.15;
    blob.renderOrder = 1;
    root.add(blob);
  }

  // boost flames
  const flame = new THREE.Group();
  const flameItem = itemById(loadout.flame);
  const outerMat = new THREE.MeshBasicMaterial({ color: flameItem.outer, transparent: true, opacity: 0.9 });
  const innerMat = new THREE.MeshBasicMaterial({ color: flameItem.inner, transparent: true, opacity: 0.95 });
  const flameParts = [];
  if (!ghost) {
    for (const f of flameSpots) {
      const g = new THREE.Group();
      const a = new THREE.ConeGeometry(4.5, 30, 8);
      const b = new THREE.ConeGeometry(2.4, 18, 8);
      const o = new THREE.Mesh(a, outerMat);
      const i = new THREE.Mesh(b, innerMat);
      if (f.up) {
        o.position.y = 15;
        i.position.y = 9;
        g.position.set(f.x, f.y, f.z);
      } else {
        a.rotateZ(Math.PI / 2);
        b.rotateZ(Math.PI / 2);
        o.position.x = -15;
        i.position.x = -9;
        g.position.set(f.x, f.y, f.z);
      }
      g.add(o, i);
      g.userData.base = f.scale;
      g.userData.up = !!f.up;
      flame.add(g);
      flameParts.push(g);
    }
    flame.visible = false;
    body.add(flame);
  }

  // underglow
  let glow = null;
  const glowColor = GLOW_COLORS[loadout.glow];
  const glowItem = itemById(loadout.glow);
  if (!ghost && (glowColor || loadout.glow === 'glow_rainbow')) {
    glow = new THREE.Mesh(
      new THREE.PlaneGeometry(92, 64),
      new THREE.MeshBasicMaterial({ map: glowTexture(), color: glowColor || 0xff4fa3, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.25, 0);
    glow.renderOrder = 3;
    root.add(glow);
  }

  const tmp = new THREE.Color();
  return {
    root,
    body,
    wheels,
    frontPivots,
    flame,
    loadout,
    decalTex,
    /** Call once per frame. t is seconds. */
    update(t) {
      const an = paintItem.anim;
      if (an && !ghostMat) {
        if (an.cycle) paintMat.color.setHSL((t * an.speed) % 1, 0.85, 0.55);
        else if (an.hue) paintMat.color.setHSL(an.hue[0] + (an.hue[1] - an.hue[0]) * (0.5 + 0.5 * Math.sin(t * an.speed * 6.283)), 0.85, 0.52);
        else if (an.a != null) paintMat.color.setHex(an.a).lerp(tmp.setHex(an.b), 0.5 + 0.5 * Math.sin(t * an.speed * 6.283));
      }
      if (flameItem.rainbow) {
        outerMat.color.copy(tmp.setHSL((t * 1.1) % 1, 1, 0.55));
        innerMat.color.copy(tmp.setHSL(((t * 1.1) + 0.12) % 1, 1, 0.85));
      }
      if (glow && loadout.glow === 'glow_rainbow') glow.material.color.copy(tmp.setHSL((t * 0.25) % 1, 1, 0.55));
      else if (glow && glowItem && glowItem.anim) {
        const ga = glowItem.anim;
        if (ga.flip) glow.material.color.setHex(Math.sin(t * ga.speed * 6.283) > 0 ? ga.a : ga.b);
        else glow.material.color.setHex(ga.a).lerp(tmp.setHex(ga.b), 0.5 + 0.5 * Math.sin(t * ga.speed * 6.283));
      }
    },
    /** Show or flicker the boost flames. */
    setBoost(on) {
      if (!flameParts.length) return;
      flame.visible = on;
      if (!on) return;
      for (const g of flameParts) {
        const s = g.userData.base * (0.8 + Math.random() * 0.5);
        if (g.userData.up) g.scale.set(1, s, 1);
        else g.scale.set(s, g.userData.base, g.userData.base);
      }
    },
    paintMeshes,
    /** Shows the square grid on the paintable panels (garage drawing mode). */
    setGrid(on) {
      gridU.value = on ? 1 : 0;
    },
    markDecalsChanged() {
      if (sideComposite) composeSide(decalCanvases.side, loadout.flag, sideComposite);
      decalTex.side.needsUpdate = true;
      decalTex.top.needsUpdate = true;
    },
    dispose() {
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      decalTex.side.dispose();
      decalTex.top.dispose();
    },
  };
}
