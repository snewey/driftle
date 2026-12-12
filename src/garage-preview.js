import * as THREE from 'three';
import { makeEnvironment } from './env.js';
import { buildCar, DECAL_CELLS } from './car.js';
import { itemById } from './catalog.js';

// The camera spots for drawing on the car. angle = how the car is turned (0 shows its right side).
const VIEWS = {
  right: { angle: 0, pos: [0, 40, 125], look: [0, 12, 0], up: [0, 1, 0] },
  left: { angle: Math.PI, pos: [0, 40, 125], look: [0, 12, 0], up: [0, 1, 0] },
  front: { angle: -Math.PI / 2, pos: [0, 40, 125], look: [0, 12, 0], up: [0, 1, 0] },
  back: { angle: Math.PI / 2, pos: [0, 40, 125], look: [0, 12, 0], up: [0, 1, 0] },
  top: { angle: Math.PI / 2, pos: [0, 135, 0.01], look: [0, 0, 0], up: [0, 0, -1] },
};

// A small car viewer for the garage screen. Drag to turn the car, or (drawing mode) click squares on it.
export class GaragePreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
  this.gl.toneMapping = THREE.ACESFilmicToneMapping;
  this.gl.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.15));
    this.scene.environment = makeEnvironment(this.gl, { sky: '#9bbbe6', horizon: '#e4e8ee', ground: '#3c4048', sunEl: 45, sunAz: 300, intensity: 0.9 });
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-60, 110, 90);
    this.scene.add(sun);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(95, 48), new THREE.MeshLambertMaterial({ color: 0x20242c }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 1000);
    this.camera.position.set(0, 62, 150);
    this.camera.lookAt(0, 8, 0);
    this.car = null;
    this.angle = 0.7;
    this.dragging = false;
    this.boost = false;
    this.smokeOn = false;
    this.smokeT = 0;
    this.puffs = [];
    this.loadout = null;
    this.running = false;
    this.last = 0;
    this.spin = true;
    this.view = null;
    this.zoom = 1;
    this.grid = false;
    this.paintMode = false;
    this.handlers = null;
    this.ray = new THREE.Raycaster();
    this.painting = false;

    let lastX = 0;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (this.paintMode && this.handlers) {
        this.painting = true;
        this.handlers.down(this.pick(e.clientX, e.clientY));
        return;
      }
      this.dragging = true;
      this.spin = false;
      lastX = e.clientX;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.painting) return this.handlers.move(this.pick(e.clientX, e.clientY));
      if (!this.dragging) return;
      this.angle += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.paintMode) return;
        e.preventDefault();
        this.setZoom(this.zoom * (e.deltaY > 0 ? 1.1 : 0.9));
      },
      { passive: false }
    );
    const end = () => {
      if (this.painting) this.handlers.up();
      this.painting = false;
      this.dragging = false;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  resize() {
    const w = this.canvas.clientWidth || 480;
    const h = this.canvas.clientHeight || 320;
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setLoadout(loadout, decals) {
    if (this.car) {
      this.scene.remove(this.car.root);
      this.car.dispose();
    }
    this.loadout = loadout;
    this.car = buildCar(loadout, { decals });
    this.car.setGrid(this.grid);
    this.scene.add(this.car.root);
  }

  /** Drawing mode on: handlers = { down(hit), move(hit), up() }. hit is null when the pointer is not on the paint. */
  setPaintMode(on, handlers) {
    this.paintMode = on;
    this.handlers = handlers || null;
    this.canvas.style.cursor = on ? 'crosshair' : 'grab';
  }

  setGrid(on) {
    this.grid = on;
    if (this.car) this.car.setGrid(on);
  }

  /** Looks at the car from a drawing view ('right' | 'left' | 'front' | 'back' | 'top'), or goes back to the slow spin (null). */
  setView(name) {
    this.view = name && VIEWS[name] ? name : null;
    this.camera.up.set(0, 1, 0);
    if (!this.view) {
      this.spin = true;
      this.zoom = 1;
      this.camera.position.set(0, 62, 150);
      this.camera.lookAt(0, 8, 0);
      return;
    }
    this.spin = false;
    this.angle = VIEWS[this.view].angle;
    this.applyCamera();
  }

  setZoom(z) {
    this.zoom = Math.min(1.6, Math.max(0.4, z));
    if (this.view) this.applyCamera();
  }

  turn(by) {
    this.view = this.view || 'right';
    this.spin = false;
    this.angle += by;
  }

  applyCamera() {
    const v = VIEWS[this.view];
    this.camera.up.set(...v.up);
    this.camera.position.set(v.pos[0] * this.zoom, v.pos[1] * this.zoom + (1 - this.zoom) * v.look[1], v.pos[2] * this.zoom);
    this.camera.lookAt(...v.look);
  }

  /** The painted square under the pointer: { which: 'side' | 'top', cx, cy } (cy counted from the top of the picture), or null. */
  pick(clientX, clientY) {
    if (!this.car) return null;
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    this.car.root.updateMatrixWorld(true);
    const visible = (o) => {
      for (let n = o; n; n = n.parent) if (!n.visible) return false;
      return true;
    };
    const hit = this.ray.intersectObject(this.car.root, true).find((h) => visible(h.object) && !(h.object.material && h.object.material.transparent));
    if (!hit || !this.car.paintMeshes.includes(hit.object) || !hit.face) return null;
    const geo = hit.object.geometry;
    const pos = geo.attributes.position;
    const dec = geo.attributes.aDecal;
    const { a, b, c } = hit.face;
    const local = hit.object.worldToLocal(hit.point.clone());
    const bary = new THREE.Vector3();
    THREE.Triangle.getBarycoord(local, new THREE.Vector3().fromBufferAttribute(pos, a), new THREE.Vector3().fromBufferAttribute(pos, b), new THREE.Vector3().fromBufferAttribute(pos, c), bary);
    const mix = (k) => dec.getComponent(a, k) * bary.x + dec.getComponent(b, k) * bary.y + dec.getComponent(c, k) * bary.z;
    const z = Math.round(dec.getZ(a));
    if (z > 1) return null;
    const which = z === 0 ? 'side' : 'top';
    const [W, H] = DECAL_CELLS[which];
    const cx = Math.min(W - 1, Math.max(0, Math.floor(mix(0) * W)));
    const cy = Math.min(H - 1, Math.max(0, H - 1 - Math.floor(mix(1) * H)));
    return { which, cx, cy };
  }

  setBoost(on) {
    this.boost = on;
  }

  /** Tyre smoke on or off in the preview, in the colour of the smoke item you are trying on. */
  setSmoke(on) {
    this.smokeOn = on;
  }

  smokeColor(out, now) {
    const sm = itemById(this.loadout && this.loadout.smoke);
    const t = now / 1000;
    if (sm && sm.rainbow) return out.setHSL((t / 1.8) % 1, 0.9, 0.6);
    if (sm && sm.anim && sm.anim.hue) return out.setHSL(sm.anim.hue[0] + (sm.anim.hue[1] - sm.anim.hue[0]) * (0.5 + 0.5 * Math.sin(t * sm.anim.speed * 6.283)), 0.95, 0.55);
    return out.set(sm && sm.color != null ? sm.color : 0xe2d6c8);
  }

  tickSmoke(dt, now) {
    if (!this.puffs.length) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,.9)');
      grd.addColorStop(0.5, 'rgba(255,255,255,.4)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      for (let i = 0; i < 70; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
        sp.visible = false;
        this.scene.add(sp);
        this.puffs.push({ sp, life: 0, max: 1, vx: 0, vy: 0, vz: 0 });
      }
      this.puffNext = 0;
    }
    if (this.smokeOn && this.car && !this.boxAnim) {
      this.smokeT += dt;
      while (this.smokeT > 0.03) {
        this.smokeT -= 0.03;
        for (const w of this.car.wheels) {
          const wp = w.getWorldPosition(new THREE.Vector3());
          const lp = this.car.root.worldToLocal(wp.clone());
          if (lp.x > 0) continue; // back tyres only
          const p = this.puffs[this.puffNext];
          this.puffNext = (this.puffNext + 1) % this.puffs.length;
          p.life = p.max = 0.9 + Math.random() * 0.6;
          p.sp.position.set(wp.x, 5, wp.z);
          p.vx = (Math.random() - 0.5) * 18;
          p.vz = (Math.random() - 0.5) * 18;
          p.vy = 8 + Math.random() * 10;
          this.smokeColor(p.sp.material.color, now);
          p.sp.visible = true;
        }
      }
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sp.visible = false;
        continue;
      }
      const k = 1 - p.life / p.max;
      p.sp.position.x += p.vx * dt;
      p.sp.position.y += p.vy * dt;
      p.sp.position.z += p.vz * dt;
      p.sp.scale.setScalar(10 + k * 26);
      p.sp.material.opacity = 0.75 * (1 - k) * Math.min(1, k * 8);
    }
  }

  /**
   * The Drift Box opening: a box drops in, shakes, the lid blows off in a burst of light and the car drives out of it
   * wearing the new loadout. color = the box's colour (hex number). done() runs when the car has stopped.
   */
  playBoxOpen(color, loadout, decals, done) {
    this.stopBoxOpen();
    if (this.car) this.car.root.visible = false;
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(70, 40, 46), new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.55, metalness: 0.6 }));
    body.position.y = 20;
    const band = new THREE.Mesh(new THREE.BoxGeometry(72, 6, 48), new THREE.MeshBasicMaterial({ color }));
    band.position.y = 26;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(72, 6, 48), new THREE.MeshStandardMaterial({ color: 0x20232b, roughness: 0.4, metalness: 0.7 }));
    lid.position.y = 43;
    // DRIFT BOX label on the front
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(0,0,0,0)';
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#fff';
    g.font = "italic 900 44px 'Arial Narrow',Arial,sans-serif";
    g.textAlign = 'center';
    g.fillText('DRIFT', 100, 58);
    g.fillStyle = '#ff4f7a';
    g.fillText('LE', 188, 58);
    g.fillStyle = '#' + color.toString(16).padStart(6, '0');
    g.fillRect(40, 70, 176, 8);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(52, 19.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    label.position.set(0, 18, 23.2);
    const label2 = label.clone();
    label2.rotation.y = Math.PI;
    label2.position.z = -23.2;
    grp.add(body, band, lid, label, label2);
    const light = new THREE.PointLight(color, 0, 400);
    light.position.set(0, 60, 0);
    this.scene.add(light);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.6, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1;
    this.scene.add(ring);
    this.scene.add(grp);
    this.car && (this.car.root.visible = false);
    const newCar = buildCar(loadout, { decals });
    newCar.root.visible = false;
    this.scene.add(newCar.root);
    this.boxAnim = { t: 0, grp, lid, light, ring, newCar, done, burst: false, finished: false };
    this.spin = false;
    this.angle = 0.5;
  }

  stopBoxOpen() {
    const a = this.boxAnim;
    if (!a) return;
    this.scene.remove(a.grp, a.light, a.ring);
    if (a.newCar && !a.finished) {
      this.scene.remove(a.newCar.root);
      a.newCar.dispose();
    }
    this.boxAnim = null;
  }

  tickBoxOpen(dt) {
    const a = this.boxAnim;
    if (!a) return;
    a.t += dt;
    const t = a.t;
    const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    const T_DROP = 0.55;
    const T_SHAKE = 1.55;
    const T_BURST = 1.55;
    if (t < T_DROP) {
      a.grp.position.y = 260 * (1 - ease(t / T_DROP) ** 1) ;
    } else if (t < T_SHAKE) {
      const k = (t - T_DROP) / (T_SHAKE - T_DROP);
      a.grp.position.y = 0;
      a.grp.position.x = Math.sin(t * 60) * 2.4 * k;
      a.grp.rotation.z = Math.sin(t * 47) * 0.04 * k;
      a.light.intensity = 40 * k * k;
    }
    if (t >= T_BURST) {
      if (!a.burst) {
        a.burst = true;
        a.grp.position.x = 0;
        a.grp.rotation.z = 0;
        a.lid.userData.vy = 230;
        a.lid.userData.spin = 5;
        a.newCar.root.visible = true;
      }
      const b = t - T_BURST;
      // lid flies off
      a.lid.userData.vy -= 520 * dt;
      a.lid.position.y += a.lid.userData.vy * dt;
      a.lid.position.x += 60 * dt;
      a.lid.rotation.z += a.lid.userData.spin * dt;
      // light flash and shock ring
      a.light.intensity = Math.max(0, 260 * Math.exp(-b * 4));
      a.ring.material.opacity = Math.max(0, 0.9 - b * 1.1);
      a.ring.scale.setScalar(1 + b * 70);
      // box sinks and fades away
      const sink = Math.min(1, b / 0.9);
      a.grp.position.y = -46 * sink;
      // the car drives out from behind the box and settles in the middle
      const drive = ease(b / 1.5);
      a.newCar.root.position.x = -240 * (1 - drive);
      a.newCar.root.position.y = 0;
      a.newCar.root.rotation.y = this.angle;
      this.angle += dt * 0.0;
      for (const w of a.newCar.wheels) w.rotation.z -= dt * 22 * (1 - drive * 0.85);
      a.newCar.update(performance.now() / 1000);
      if (b > 1.7 && !a.finished) {
        a.finished = true;
        this.scene.remove(a.grp, a.light, a.ring);
        if (this.car) {
          this.scene.remove(this.car.root);
          this.car.dispose();
        }
        this.car = a.newCar;
        this.car.setGrid(this.grid);
        this.car.root.position.set(0, 0, 0);
        this.boxAnim = null;
        this.spin = true;
        a.done && a.done();
      }
    }
  }

  markDecalsChanged() {
    if (this.car) this.car.markDecalsChanged();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.resize();
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.spin && !this.dragging) this.angle += dt * 0.35;
      this.tickBoxOpen(dt);
      this.tickSmoke(dt, now);
      if (this.car && !this.boxAnim) {
        this.car.root.rotation.y = this.angle;
        this.car.update(now / 1000);
        this.car.setBoost(this.boost);
        for (const w of this.car.wheels) w.rotation.z -= dt * (this.smokeOn ? 28 : 4);
      }
      this.gl.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
  }
}
