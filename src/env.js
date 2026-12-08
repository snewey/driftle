import * as THREE from 'three';

// A small made-up sky (bright overhead, pale horizon, darker ground, one hot sun spot) baked into a
// reflection map, so glossy paint, glass, chrome and wheels have something to reflect.
// Browser only. Cached per colour set.

const cache = new Map();

export function makeEnvironment(renderer, { sky = '#9fc4ee', horizon = '#dfe6ee', ground = '#4b4f56', sun = '#fff1d0', sunEl = 40, sunAz = 60, intensity = 1 } = {}) {
  const key = [sky, horizon, ground, sun, sunEl, sunAz, intensity].join('|');
  if (cache.has(key)) return cache.get(key);
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSky: { value: new THREE.Color(sky) },
      uHor: { value: new THREE.Color(horizon) },
      uGnd: { value: new THREE.Color(ground) },
      uK: { value: intensity },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'varying vec3 vP; uniform vec3 uSky; uniform vec3 uHor; uniform vec3 uGnd; uniform float uK;' +
      'void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(uHor, uSky, pow(h, 0.55)) : mix(uHor, uGnd, pow(-h, 0.35)); gl_FragColor = vec4(c * uK, 1.0); }',
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  const el = (sunEl * Math.PI) / 180;
  const az = (sunAz * Math.PI) / 180;
  const s = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(sun).multiplyScalar(14) }));
  s.position.set(Math.cos(az) * Math.cos(el) * 42, Math.sin(el) * 42, Math.sin(az) * Math.cos(el) * 42);
  scene.add(s);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.03).texture;
  pm.dispose();
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  cache.set(key, tex);
  return tex;
}
