import * as THREE from 'three';

/** A photo studio: white room, large softboxes, a strip light behind for the edges. */
function room(): THREE.Scene {
  const s = new THREE.Scene();
  const box = new THREE.BoxGeometry();
  const add = (light: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(light, light, light), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    s.add(m);
  };
  add(0.42, 0, 2, 0, 12, 9, 12);
  add(0.62, 0, -2.4, 0, 12, 0.1, 12);
  add(9, -4.6, 3.2, 2.6, 0.1, 4.2, 3.4);
  add(3.2, 4.9, 2.2, 1.8, 0.1, 3.4, 1.8);
  add(5.5, 0, 6.2, 1.5, 5, 0.1, 3);
  add(6, 3.4, 2.6, -5.2, 1.1, 5, 0.1);
  add(4, -3.6, 2.6, -5.2, 0.9, 5, 0.1);
  return s;
}

const environments = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

export interface Studio { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; key: THREE.DirectionalLight; floor: THREE.Group; dispose(): void }

export function studio(canvas: HTMLCanvasElement, dark = false): Studio {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let env = environments.get(renderer);
  if (!env) {
    const p = new THREE.PMREMGenerator(renderer);
    env = p.fromScene(room(), 0.03).texture;
    p.dispose();
    environments.set(renderer, env);
  }
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = dark ? 0.75 : 0.95;

  const key = new THREE.DirectionalLight('#fff8f0', dark ? 1.6 : 1.7);
  key.position.set(-2.2, 3.6, 3.2);
  key.target.position.set(0, 0.9, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1.2, bottom: -1.2, near: 1, far: 8 });
  const rim = new THREE.DirectionalLight('#eef3ff', dark ? 2.6 : 1.1);
  rim.position.set(2.4, 2.4, -3);
  scene.add(key, key.target, rim);

  // Contact shadow: soft, darkest right under the soles.
  const floor = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const spot = (cx: number, r: number, a: number) => {
    const g = x.createRadialGradient(cx, 128, 0, cx, 128, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(0.5, `rgba(0,0,0,${a * 0.35})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
  };
  spot(128, 126, 0.3);
  spot(92, 46, 0.5);
  spot(164, 46, 0.5);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.75), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, -0.002, 0.05);
  floor.add(blob);
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(18, 1, 0.5, 30);
  return { renderer, scene, camera, key, floor, dispose: () => { env.dispose(); renderer.dispose(); renderer.forceContextLoss(); } };
}

/** Camera position that fits a box, seen from an elevation in radians. */
export function frame(camera: THREE.PerspectiveCamera, box: THREE.Box3, elevation: number, margin: number) {
  const size = box.getSize(new THREE.Vector3());
  const target = box.getCenter(new THREE.Vector3());
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const width = Math.max(size.x, size.z * 0.9);
  const distance = Math.max((size.y * margin) / 2 / half, (width * margin) / 2 / half / camera.aspect) + size.z / 2;
  return { target, distance, elevation };
}
export function aim(camera: THREE.PerspectiveCamera, v: { target: THREE.Vector3; distance: number; elevation: number }) {
  camera.position.set(v.target.x, v.target.y + Math.sin(v.elevation) * v.distance, v.target.z + Math.cos(v.elevation) * v.distance);
  camera.lookAt(v.target);
}
