import * as THREE from 'three';
import { slotOf } from '../domain/matching';
import type { GarmentType, Piece, Slot } from '../domain/types';

/*
 * Garment models from public/wear, made by tools/garments. Each .bin holds quantized
 * position, uv, cover mask, index, normal and ambient occlusion, in that order.
 * A set bit in a vertex's cover mask means "hidden when that garment is worn over it".
 */
type Part = 'main' | 'plain' | 'button' | 'cord' | 'sock';
interface Info {
  vertices: number; indices: number;
  min: number[]; max: number[]; uvMin: number[]; uvMax: number[];
  groups: [Part, number, number][];
  /** Size in meters of one unit of uv. */
  span?: [number, number];
  maps?: ('map' | 'normal' | 'tint')[];
}
type Name = GarmentType | 'man';
interface Model { info: Info; geometry: THREE.BufferGeometry; index: Uint16Array; mask: Uint16Array }

const base = new URL('wear/', document.baseURI).href;
let manifest: Promise<{ order: GarmentType[]; pieces: Record<Name, Info> }> | undefined;
const getManifest = () => (manifest ??= fetch(base + 'index.json').then((r) => r.json()));

const once = <T>(make: (key: string) => Promise<T>) => {
  const kept = new Map<string, Promise<T>>();
  return (key: string) => {
    let p = kept.get(key);
    if (!p) {
      kept.set(key, (p = make(key)));
      p.catch(() => kept.delete(key)); // let a later try succeed
    }
    return p;
  };
};

const loader = new THREE.TextureLoader();
const texture = once(async (file: string) => {
  const t = await loader.loadAsync(base + file);
  t.anisotropy = 8;
  if (file.endsWith('-map.webp')) t.colorSpace = THREE.SRGBColorSpace;
  if (file.startsWith('fabric')) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
});

const model = once(async (name: string): Promise<Model> => {
  const info = (await getManifest()).pieces[name as Name];
  const r = await fetch(`${base}${name}.bin`);
  if (!r.ok) throw new Error(`No model for ${name}`);
  const data = await r.arrayBuffer();
  const n = info.vertices;
  let at = 0;
  const u16 = (count: number) => { const a = new Uint16Array(data, at, count); at += count * 2; return a; };
  const spread = (q: Uint16Array, size: number, min: number[], max: number[]) => {
    const out = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) { const k = i % size; out[i] = min[k] + (q[i] / 65535) * (max[k] - min[k]); }
    return new THREE.BufferAttribute(out, size);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', spread(u16(n * 3), 3, info.min, info.max));
  geometry.setAttribute('uv', spread(u16(n * 2), 2, info.uvMin, info.uvMax));
  const mask = u16(n);
  const index = u16(info.indices);
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, at, n * 3), 3, true));
  geometry.setAttribute('occlusion', new THREE.BufferAttribute(new Uint8Array(data, at + n * 3, n), 1, true));
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(...info.min), new THREE.Vector3(...info.max));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  return { info, geometry, index, mask };
});

/** Weave, its repeat in meters, strength, roughness and the soft edge glow of brushed cloth. */
const CLOTH: Record<GarmentType, [weave: string | null, repeat: number, depth: number, roughness: number, sheen: number]> = {
  tee: ['jersey', 0.03, 1.1, 0.92, 0.25],
  polo: ['plain', 0.034, 1.5, 0.9, 0.25],
  shirt: ['plain', 0.018, 0.8, 0.78, 0.1],
  knit: ['rib', 0.05, 1.8, 0.95, 0.5],
  hoodie: ['jersey', 0.034, 1.2, 0.96, 0.5],
  blazer: ['twill', 0.024, 1.1, 0.86, 0.35],
  jacket: ['twill', 0.03, 1.3, 0.88, 0.2],
  coat: ['wool', 0.045, 1.6, 0.95, 0.6],
  trousers: ['twill', 0.022, 1, 0.86, 0.25],
  jeans: ['twill', 0.02, 1.1, 0.9, 0.1],
  shorts: ['twill', 0.024, 1.1, 0.9, 0.15],
  sneakers: [null, 1, 0, 0.72, 0],
  loafers: [null, 1, 0, 0.36, 0],
  boots: [null, 1, 0, 0.42, 0],
};
const FIXED: Partial<Record<Part, [color: string, roughness: number]>> = { button: ['#2a2623', 0.35], cord: ['#e9e7e2', 0.85], sock: ['#36363b', 0.95] };

/** What a wipe between two garments shares: height of the line, and which side of it shows. */
export interface Wipe { value: THREE.Vector2 }
/** How far, in meters, a garment is drawn in under a layer. */
interface Inset { value: number; where: 'waist' | 'chest' }

function dress(m: THREE.MeshPhysicalMaterial, wipe: Wipe, inset: Inset, fabric?: { map: THREE.Texture; scale: THREE.Vector2; depth: number }, tint?: THREE.Texture) {
  m.onBeforeCompile = (s) => {
    s.uniforms.wipe = wipe;
    s.uniforms.inset = inset;
    if (fabric) Object.assign(s.uniforms, { fabricMap: { value: fabric.map }, fabricScale: { value: fabric.scale }, fabricDepth: { value: fabric.depth } });
    if (tint) s.uniforms.tintMap = { value: tint };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float occlusion; varying float vOcclusion; varying float vHeight; varying vec2 vCloth; uniform vec2 fabricScale; uniform float inset;\nfloat insetAt(float y) { return ' + (inset.where === 'waist' ? 'smoothstep(0.8, 0.86, y)' : '1.0 - smoothstep(1.4, 1.46, y)') + '; }')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOcclusion = occlusion; vHeight = position.y; transformed -= normal * inset * insetAt(position.y); vCloth = ${fabric ? 'uv * fabricScale' : 'uv'};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vOcclusion; varying float vHeight; varying vec2 vCloth; uniform vec2 wipe;
        ${fabric ? 'uniform sampler2D fabricMap; uniform float fabricDepth;' : ''} ${tint ? 'uniform sampler2D tintMap;' : ''}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (wipe.y * (vHeight - wipe.x) < 0.0) discard;')
      .replace('#include <map_fragment>', tint
        ? 'diffuseColor.rgb = texture2D(map, vMapUv).rgb * mix(vec3(1.0), diffuseColor.rgb, texture2D(tintMap, vMapUv).g);'
        : '#include <map_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${fabric ? `
        { // the weave, on top of folds and seams
          vec3 w = texture2D(fabricMap, vCloth).xyz * 2.0 - 1.0;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec2 ux = dFdx(vCloth), uy = dFdy(vCloth);
          vec3 a = cross(py, normal), b = cross(normal, px);
          vec3 T = a * ux.x + b * uy.x, B = a * ux.y + b * uy.y;
          float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
          normal = normalize(normal + (T * w.x + B * w.y) * k * fabricDepth);
        }` : ''}`)
      .replace('#include <aomap_fragment>', `
        float shade = mix(0.22, 1.0, vOcclusion);
        reflectedLight.indirectDiffuse *= shade; reflectedLight.indirectSpecular *= shade * shade;
        reflectedLight.directDiffuse *= mix(1.0, shade, 0.45); reflectedLight.directSpecular *= shade;`);
  };
  m.customProgramCacheKey = () => `wear-${!!fabric}-${!!tint}-${inset.where}`;
}

/** Very dark and very light swatches keep their folds visible. */
export function cloth(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.lerp(new THREE.Color(l, l, l), l < 0.1 ? 0.22 : 0.05); // cloth is never as saturated as a swatch
  if (l < 0.02) c.lerp(new THREE.Color(0.06, 0.06, 0.062), 0.3);
  return c;
}

export interface Worn { piece: Piece | null; slot: Slot | null; name: Name; mesh: THREE.Mesh; box: THREE.Box3; wipe: Wipe; inset: Inset; setColor(c: THREE.Color): void; dispose(): void }

const LAYER: Record<Slot, number> = { shoes: 0, bottom: 1, top: 2, outer: 3 };
const bodyPaint = { color: '#d9d5cf', roughness: 0.62 };

/** A mesh for one garment, or for the mannequin. */
export async function make(piece: Piece | null): Promise<Worn> {
  const name: Name = piece ? piece.type : 'man';
  const { info, geometry } = await model(name);
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a);
  g.boundingBox = geometry.boundingBox;
  g.boundingSphere = geometry.boundingSphere;

  const wipe: Wipe = { value: new THREE.Vector2(0, 0) };
  const slot = piece && slotOf(piece);
  const inset: Inset = { value: 0, where: slot === 'bottom' ? 'waist' : 'chest' };
  const tinted: THREE.MeshPhysicalMaterial[] = [];
  const get = (kind: 'map' | 'normal' | 'tint') => (info.maps?.includes(kind) ? texture(`${name}-${kind}.webp`) : undefined);
  const cl = piece && CLOTH[piece.type];
  const [map, normalMap, tint, weave] = await Promise.all([get('map'), get('normal'), get('tint'), cl?.[0] ? texture(`fabric-${cl[0]}.webp`) : undefined]);

  const materials = info.groups.map(([part]) => {
    const fixed = FIXED[part];
    const m = new THREE.MeshPhysicalMaterial({ side: piece ? THREE.DoubleSide : THREE.FrontSide, ...(fixed ? { color: fixed[0], roughness: fixed[1] } : piece ? {} : bodyPaint) });
    if (slot) { m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -LAYER[slot] * 400; }
    if (piece && cl && !fixed) {
      const [, repeat, depth, roughness, sheen] = cl;
      m.roughness = roughness;
      if (sheen) { m.sheen = sheen; m.sheenRoughness = 0.55; }
      if (part === 'main') {
        m.map = map ?? null;
        m.normalMap = normalMap ?? null;
        m.normalScale.setScalar(piece.type === 'sneakers' ? 1 : 1.15);
      }
      const size = part === 'main' ? info.span! : [1, 1];
      dress(m, wipe, inset, weave && { map: weave, scale: new THREE.Vector2(size[0] / repeat, size[1] / repeat), depth }, part === 'main' ? tint : undefined);
      tinted.push(m);
    } else dress(m, wipe, inset);
    return m;
  });
  const mesh = new THREE.Mesh(g, materials);
  mesh.castShadow = mesh.receiveShadow = true;
  const setColor = (c: THREE.Color) => tinted.forEach((m) => { m.color.copy(c); m.sheenColor.copy(c).lerp(new THREE.Color(1, 1, 1), 0.35); });
  if (piece) setColor(cloth(piece.color));
  mesh.userData.slot = slot;
  const worn: Worn = { piece, slot, name, mesh, box: geometry.boundingBox!, wipe, inset, setColor, dispose: () => { g.dispose(); materials.forEach((m) => m.dispose()); } };
  await cover(worn, []);
  return worn;
}

/** Drops the triangles that the other garments hide, so nothing pokes through. */
export async function cover(w: Worn, others: Name[]) {
  const { order } = await getManifest();
  const { info, index, mask } = await model(w.name);
  const over: Name[] = w.slot === 'top' ? ['blazer', 'jacket', 'coat'] : w.slot === 'bottom' && !others.includes('shirt') ? ['tee', 'polo', 'knit', 'hoodie', 'blazer', 'jacket', 'coat'] : [];
  w.inset.value = others.some((o) => over.includes(o)) ? 0.009 : 0;
  let bits = 0;
  for (const o of others) if (o !== 'man' && o !== w.name) bits |= 1 << order.indexOf(o);
  const out = new Uint16Array(index.length);
  let n = 0;
  w.mesh.geometry.clearGroups();
  info.groups.forEach(([, start, count], g) => {
    const from = n;
    for (let i = start; i < start + count; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      if (mask[a] & bits && mask[b] & bits && mask[c] & bits) continue;
      out[n++] = a; out[n++] = b; out[n++] = c;
    }
    w.mesh.geometry.addGroup(from, n - from, g);
  });
  w.mesh.geometry.setIndex(new THREE.BufferAttribute(out.slice(0, n), 1));
}
