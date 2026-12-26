import { MathUtils, Vector3 } from 'three';
import type { Character3DAdapter } from '../../customCharacterTypes';
import type { KeyboardAndMouse3D } from '../../keyboard3d';

// Only the shared motion fields owned by the engine. The queue and contact
// clocks belong to the mounted Oli adapter, never to another character.
interface Paw {
  side: -1 | 1;
  pos: Vector3;
  from: Vector3;
  keyId: string | null;
  t0: number;
  dur: number;
  lastActive: number;
  down: boolean;
}

interface Stroke {
  held: Set<string>;
  next: string[];
  landedAt: number | null;
  liftedAt: number | null;
}

type Desk = Pick<KeyboardAndMouse3D, 'setKeyDown' | 'keyTopWorld' | 'getKeyById'>;

export class OliTyping {
  private readonly strokes = new Map<Paw, Stroke>();
  private readonly target = new Vector3();

  constructor(
    private readonly desk: Desk,
    readonly adapter: Character3DAdapter,
  ) {}

  /** A numpad can shift the entire letter block to one side of the board. */
  split(id: string, fallback: number): number {
    // The space bar is too wide for the G/H split. Reach with the nearer arm.
    if (id === 'space') return 0;
    const g = this.desk.getKeyById('g');
    const h = this.desk.getKeyById('h');
    return g && h ? (g.x + h.x) * 0.5 : fallback;
  }

  active(paw: Paw): boolean {
    return this.strokes.has(paw);
  }

  reset(): void {
    for (const [paw, stroke] of this.strokes) {
      for (const id of stroke.held) this.desk.setKeyDown(id, false);
      for (const id of stroke.next) this.desk.setKeyDown(id, false);
      if (paw.keyId) this.desk.setKeyDown(paw.keyId, false);
      paw.keyId = null;
      paw.down = false;
    }
    this.strokes.clear();
  }

  private begin(paw: Paw, stroke: Stroke, id: string, now: number, fast: boolean): void {
    const target = this.desk.keyTopWorld(id, this.target);
    paw.from.copy(paw.pos);
    paw.keyId = id;
    paw.t0 = paw.lastActive = now;
    paw.dur = fast ? 0.030 : MathUtils.clamp(0.034 + paw.pos.distanceTo(target) * 0.032, 0.048, 0.072);
    paw.down = true;
    stroke.landedAt = stroke.liftedAt = null;
    this.desk.setKeyDown(id, true);
    this.adapter.onKeyDown?.(target, paw.side, false);
  }

  press(paw: Paw, id: string, now: number): void {
    const stroke = this.strokes.get(paw);
    if (!stroke || !paw.down || !paw.keyId) {
      const fresh: Stroke = { held: new Set([id]), next: [], landedAt: null, liftedAt: null };
      this.strokes.set(paw, fresh);
      this.begin(paw, fresh, id, now, false);
      return;
    }
    stroke.held.add(id);
    // Cap backlog under macros, but light every key immediately.
    if (stroke.next.length >= 8) stroke.next.shift();
    stroke.next.push(id);
    this.desk.setKeyDown(id, true);
    if (stroke.landedAt === null) paw.dur = Math.min(paw.dur, 0.040);
  }

  release(id: string): void {
    let inFlight = false;
    for (const [paw, stroke] of this.strokes) {
      stroke.held.delete(id);
      if (paw.keyId === id && paw.down) inFlight = true;
    }
    if (!inFlight) this.desk.setKeyDown(id, false);
  }

  advance(now: number): void {
    for (const [paw, stroke] of this.strokes) {
      const id = paw.keyId;
      if (!id) continue;
      if (stroke.liftedAt !== null) {
        if (now - stroke.liftedAt > 0.19) {
          this.strokes.delete(paw);
          paw.keyId = null;
        }
        continue;
      }
      if (now - paw.t0 < paw.dur) continue;
      // Even a press and release between frames gets a visible contact.
      if (stroke.landedAt === null) {
        stroke.landedAt = now;
        continue;
      }
      const held = stroke.held.has(id);
      if (!stroke.next.length && held) continue;
      if (now - stroke.landedAt < (stroke.next.length ? 0.012 : 0.072)) continue;
      if (!held) this.desk.setKeyDown(id, false);
      // Return to a held modifier after a same-paw tap in a chord.
      const next = stroke.next.shift() ?? Array.from(stroke.held).pop();
      if (next) {
        this.begin(paw, stroke, next, now, true);
      } else {
        paw.down = false;
        stroke.liftedAt = now;
      }
    }
  }
}
