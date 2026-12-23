import * as THREE from 'three';
import { slotOf } from '../domain/matching';
import type { Piece } from '../domain/types';
import { aim, frame, studio, type Studio } from './studio';
import { cover, make } from './wardrobe';

/* One hidden studio takes every product shot, so tiles and the live figure always match. */

const kept = new Map<string, Promise<string>>();
let shop: { studio: Studio; canvas: HTMLCanvasElement } | undefined;
let queue: Promise<unknown> = Promise.resolve();

export type Shot = 'piece' | 'outfit';
const keyOf = (pieces: Piece[], shot: Shot) => shot + pieces.map((p) => p.type + p.color).join();

async function take(pieces: Piece[], shot: Shot): Promise<string> {
  if (!shop) {
    const canvas = document.createElement('canvas');
    shop = { canvas, studio: studio(canvas) };
  }
  const { studio: s, canvas } = shop;
  const [w, h] = shot === 'piece' ? [480, 480] : [320, 560];
  s.renderer.setSize(w, h, false);
  s.camera.aspect = w / h;
  s.camera.updateProjectionMatrix();
  const worn = await Promise.all([...(shot === 'outfit' ? [make(null)] : []), ...pieces.map(make)]);
  const names = worn.map((x) => x.name);
  await Promise.all(worn.map((x) => cover(x, names)));

  const group = new THREE.Group();
  group.add(...worn.map((x) => x.mesh));
  const box = new THREE.Box3();
  worn.forEach((x) => box.union(x.box));
  const shoes = shot === 'piece' && slotOf(pieces[0]) === 'shoes';
  const centre = box.getCenter(new THREE.Vector3());
  // Turn around the piece's own middle.
  group.position.set(-centre.x, 0, -centre.z);
  const turn = new THREE.Group();
  turn.add(group);
  turn.rotation.y = shoes ? 0.75 : shot === 'piece' ? 0.32 : 0.28;
  s.scene.add(turn);
  s.floor.scale.setScalar(shoes ? 0.62 : 1);
  s.floor.visible = shot === 'outfit' || shoes;
  box.translate(new THREE.Vector3(-centre.x, 0, -centre.z));
  aim(s.camera, frame(s.camera, box, shoes ? 0.42 : 0.06, shoes ? 1.25 : 1.1));
  s.renderer.render(s.scene, s.camera);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  s.scene.remove(turn);
  worn.forEach((x) => x.dispose());
  if (!blob) throw new Error('No picture');
  return URL.createObjectURL(blob);
}

export function snapshot(pieces: Piece[], shot: Shot): Promise<string> {
  const key = keyOf(pieces, shot);
  let p = kept.get(key);
  if (!p) {
    p = queue.then(() => take(pieces, shot));
    queue = p.catch(() => kept.delete(key));
    kept.set(key, p);
    if (kept.size > 400) {
      const [oldest, url] = kept.entries().next().value!;
      kept.delete(oldest);
      void url.then(URL.revokeObjectURL, () => {});
    }
  }
  return p;
}
