import { useEffect, useRef, useState, type PointerEvent } from 'react';
import * as THREE from 'three';
import type { Piece, Slot } from '../domain/types';
import { DrawnFigure, DrawnGarment } from './Drawn';
import { aim, frame, studio } from '../three/studio';
import { cloth, cover, make, type Worn } from '../three/wardrobe';

interface Props {
  pieces: Piece[];
  /** One piece by itself, with no mannequin. */
  solo?: boolean;
  /** Moves the camera in on one slot. */
  focus?: Slot | null;
  dark?: boolean;
  label?: string;
  onTap?: (slot: Slot | null) => void;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const REST = -0.32;
const TURN = Math.PI * 2;
const VIEW: Record<Slot, [lo: number, hi: number, elevation: number]> = {
  outer: [0.78, 1.62, 0.06], top: [0.86, 1.62, 0.06], bottom: [0.04, 1.08, 0.04], shoes: [0, 0.34, 0.36],
};

/** The scene behind a Viewer. Draws only while something moves. */
class Stage {
  private s; private turn = new THREE.Group(); private worn: Worn[] = [];
  private frameId = 0; private then = 0; private alive = true; private size = [0, 0];
  private view; private goal; private wipes: { from: Worn | null; to: Worn | null; hi: number; lo: number; t: number }[] = [];
  private tints: { w: Worn; a: THREE.Color; b: THREE.Color; t: number }[] = [];
  private job: Promise<void> = Promise.resolve(); private wanted: Piece[] = []; private focus: Slot | null = null;
  yaw; spin = 0; held = false; home: number | null;

  constructor(private canvas: HTMLCanvasElement, private solo: boolean, dark: boolean, private ready: () => void, private failed: () => void) {
    this.s = studio(canvas, dark);
    this.s.scene.add(this.turn);
    this.view = { target: new THREE.Vector3(0, 0.92, 0), distance: 7, elevation: 0.05 };
    this.goal = { ...this.view, target: this.view.target.clone() };
    this.yaw = calm() ? -REST : -REST + 1.5;
    this.home = -REST;
  }

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.size = [w, h];
    this.s.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.s.renderer.setSize(w, h, false);
    this.s.camera.aspect = w / h;
    this.s.camera.updateProjectionMatrix();
    this.compose(true);
    this.wake();
  }

  set(pieces: Piece[]) {
    this.wanted = pieces;
    // One change at a time; only the latest request matters.
    this.job = this.job.then(() => (this.wanted === pieces && this.alive ? this.apply(pieces) : undefined)).catch((e) => { console.error(e); if (!this.worn.length && this.alive) this.failed(); });
  }

  look(slot: Slot | null) { this.focus = slot; this.compose(); this.wake(); }

  private async apply(pieces: Piece[]) {
    const first = !this.worn.length;
    const next: Worn[] = [];
    const jobs: [Worn | null, Worn | null][] = [];
    if (!this.solo) next.push(this.worn.find((w) => !w.piece) ?? (await make(null)));
    const old = this.worn.filter((w) => w.piece);
    const made = await Promise.all(pieces.map(async (p) => {
      const same = old.find((w) => w.name === p.type);
      return { p, same, w: same ?? (await make(p)) };
    }));
    if (!this.alive) return made.forEach((m) => m.same || m.w.dispose());
    for (const { p, same, w } of made) {
      if (same) {
        const b = cloth(p.color);
        if (same.piece!.color !== p.color) {
          const a = cloth(same.piece!.color);
          this.tints = this.tints.filter((t) => t.w !== same);
          this.tints.push({ w: same, a, b, t: 0 });
        }
        same.piece = p;
      } else jobs.push([old.find((o) => o.slot === w.slot && !pieces.some((q) => q.type === o.name)) ?? null, w]);
      next.push(w);
    }
    for (const o of old) if (!next.includes(o) && !jobs.some(([f]) => f === o)) jobs.push([o, null]);
    const names = next.map((w) => w.name);
    await Promise.all(next.map((w) => cover(w, names)));
    if (!this.alive) return;
    for (const w of next) if (!w.mesh.parent) this.turn.add(w.mesh);
    this.worn = next;
    if (first || calm()) jobs.forEach(([f]) => f && this.drop(f));
    else for (const [from, to] of jobs) {
      const boxes = [from, to].filter((x) => x !== null).map((x) => x.box);
      this.wipes.push({ from, to, hi: Math.max(...boxes.map((b) => b.max.y)) + 0.01, lo: Math.min(...boxes.map((b) => b.min.y)) - 0.01, t: 0 });
    }
    this.compose(first);
    this.step(0);
    if (first) this.ready();
    this.wake();
  }

  private drop(w: Worn) { this.turn.remove(w.mesh); w.dispose(); }

  /** Where the camera should be for the current shape and focus. */
  private compose(now = false) {
    const box = new THREE.Box3();
    const cam = this.s.camera;
    if (this.solo) {
      this.worn.forEach((w) => box.union(w.box));
      if (box.isEmpty()) return;
      const shoes = this.worn[0]?.slot === 'shoes';
      const c = box.getCenter(new THREE.Vector3());
      this.worn.forEach((w) => w.mesh.position.set(-c.x, 0, -c.z));
      box.translate(new THREE.Vector3(-c.x, 0, -c.z));
      this.s.floor.visible = shoes;
      this.s.floor.scale.setScalar(0.62);
      Object.assign(this.goal, frame(cam, box, shoes ? 0.4 : 0.06, 1.12));
    } else if (this.focus) {
      const [lo, hi, e] = VIEW[this.focus];
      box.set(new THREE.Vector3(-0.3, lo, -0.15), new THREE.Vector3(0.3, hi, 0.15));
      Object.assign(this.goal, frame(cam, box, e, 1.12));
    } else {
      box.set(new THREE.Vector3(-0.34, -0.05, -0.15), new THREE.Vector3(0.34, 1.78, 0.15));
      Object.assign(this.goal, frame(cam, box, 0.05, 1.04));
    }
    if (now) { this.view.target.copy(this.goal.target); this.view.distance = this.goal.distance; this.view.elevation = this.goal.elevation; }
  }

  pick(x: number, y: number): Slot | null | undefined {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.size[0]) * 2 - 1, 1 - (y / this.size[1]) * 2), this.s.camera);
    const hit = ray.intersectObjects(this.worn.map((w) => w.mesh))[0];
    return hit ? (hit.object.userData.slot as Slot | null) : undefined;
  }

  wake() {
    if (!this.frameId && this.alive) { this.then = performance.now(); this.frameId = requestAnimationFrame(this.tick); }
  }
  private tick = (t: number) => {
    this.frameId = 0;
    const busy = this.step(Math.min(0.05, Math.max(0, (t - this.then) / 1000)));
    this.then = t;
    if (busy && this.alive) this.frameId = requestAnimationFrame(this.tick);
  };

  private step(dt: number): boolean {
    let busy = this.held;
    if (!this.held) {
      if (this.home !== null) {
        const d = this.home - this.yaw;
        this.yaw += d * (1 - Math.exp(-3.2 * dt));
        if (Math.abs(d) < 0.002) { this.yaw = this.home; this.home = null; } else busy = true;
      } else if (Math.abs(this.spin) > 0.02) {
        this.yaw += this.spin * dt;
        this.spin *= Math.exp(-3 * dt);
        busy = true;
      }
    }
    const k = calm() ? 1 : 1 - Math.exp(-6 * dt);
    const v = this.view, g = this.goal;
    if (v.target.distanceTo(g.target) + Math.abs(v.distance - g.distance) + Math.abs(v.elevation - g.elevation) > 0.002) {
      v.target.lerp(g.target, k);
      v.distance += (g.distance - v.distance) * k;
      v.elevation += (g.elevation - v.elevation) * k;
      busy = true;
    }
    this.wipes = this.wipes.filter((w) => {
      w.t = Math.min(1, w.t + dt / 0.65);
      const e = 1 - (1 - w.t) ** 3;
      const line = w.hi + (w.lo - w.hi) * e;
      w.from?.wipe.value.set(line, -1);
      w.to?.wipe.value.set(line, 1);
      if (w.t < 1) return (busy = true);
      if (w.from) this.drop(w.from);
      w.to?.wipe.value.set(0, 0);
      return false;
    });
    this.tints = this.tints.filter((c) => {
      c.t = calm() ? 1 : Math.min(1, c.t + dt / 0.4);
      c.w.setColor(c.a.clone().lerp(c.b, c.t));
      return c.t < 1 && (busy = true);
    });
    this.turn.rotation.y = this.yaw;
    aim(this.s.camera, v);
    this.s.renderer.render(this.s.scene, this.s.camera);
    return busy;
  }

  /** Eases back to the front, the short way round. */
  reset() { this.home = -REST + Math.round((this.yaw + REST) / TURN) * TURN; this.spin = 0; this.wake(); }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.frameId);
    this.worn.forEach((w) => w.dispose());
    this.wipes.forEach((w) => w.from?.dispose());
    this.s.dispose();
    this.canvas.remove();
  }
}

/** The outfit, or one piece, in live 3D. Drag to turn it; arrow keys work too. */
export function Viewer({ pieces, solo = false, focus = null, dark = false, label, onTap }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const press = useRef<{ x: number; y: number; at: number; moved: boolean; last: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current!;
    const canvas = document.createElement('canvas');
    el.append(canvas);
    const s = new Stage(canvas, solo, dark, () => setReady(true), () => setFailed(true));
    stage.current = s;
    const ro = new ResizeObserver(() => s.resize(el.clientWidth, el.clientHeight));
    ro.observe(el);
    return () => { ro.disconnect(); s.dispose(); stage.current = null; };
  }, [solo, dark]);
  const key = pieces.map((p) => p.id + p.type + p.color).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for pieces
  useEffect(() => stage.current?.set(pieces), [key, solo, dark]);
  useEffect(() => stage.current?.look(focus), [focus, solo, dark]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button || !stage.current) return;
    press.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, moved: false, last: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const p = press.current, s = stage.current;
    if (!p || !s) return;
    if (!p.moved && Math.abs(e.clientX - p.x) < 5) return;
    p.moved = s.held = true;
    s.home = null;
    const d = (e.clientX - p.last) * 0.009;
    const dt = Math.max(1, e.timeStamp - p.at) / 1000;
    s.yaw += d;
    s.spin = s.spin * 0.5 + (d / dt) * 0.5;
    p.last = e.clientX;
    p.at = e.timeStamp;
    s.wake();
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current, s = stage.current;
    press.current = null;
    if (!p || !s) return;
    s.held = false;
    if (e.timeStamp - p.at > 90) s.spin = 0;
    s.spin = Math.max(-9, Math.min(9, s.spin));
    s.wake();
    if (!p.moved && e.type === 'pointerup' && Math.abs(e.clientY - p.y) < 8 && onTap) {
      const box = e.currentTarget.getBoundingClientRect();
      onTap(s.pick(e.clientX - box.left, e.clientY - box.top) ?? null);
    }
  };

  const names = pieces.map((p) => p.name).join(', ');
  return (
    <div ref={host} className={ready ? 'viewer ready' : 'viewer'} role="img" tabIndex={0}
      aria-label={(label ?? (solo ? names : names ? `Figure wearing ${names}` : 'Figure with no clothes chosen')) + '. Arrow keys turn it.'}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDoubleClick={() => stage.current?.reset()}
      onKeyDown={(e) => {
        const s = stage.current;
        if (!s || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        e.stopPropagation();
        s.home = (s.home ?? s.yaw) + (e.key === 'ArrowLeft' ? -0.6 : 0.6);
        s.wake();
      }}>
      {failed && (solo ? <DrawnGarment piece={pieces[0]} /> : <DrawnFigure pieces={pieces} />)}
    </div>
  );
}
