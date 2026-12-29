import type { KeyboardLayoutDef, KeyboardLayoutId, KeySpec } from '../../keyboardLayout';
import type { PlazaSprite2DFrameState } from '../../plazaSprite2dRenderer';
import type { DizzyState } from './dizzy';
import { drawOriMousePaw, drawOriReach, OriFinger2D } from './paws';

type Side = 'left' | 'right';
type Point = { x: number; y: number };
type Contact = Point & { reach: number };

interface KeyboardFrame {
  now: number;
  layout: KeyboardLayoutDef;
  tilt: number;
  yOffset: number;
  rgb: boolean;
  visible: boolean;
  peek: number;
  animations: ReadonlyMap<string, { pressAmount: number }>;
  held: (side: Side) => string | undefined;
  project: (column: number, row: number) => Point;
}

interface BodyTransform {
  cx: number;
  cy: number;
  boxSize: number;
  rot: number;
  sx: number;
  sy: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Per-engine animation state. The regular plaza renderer owns all sprites and clocks. */
export class OriRig2D {
  private fingers = { left: new OriFinger2D(), right: new OriFinger2D() };
  private lean = 0;
  private dip = 0;
  private desk?: DOMMatrix;
  mouse?: Point;
  left?: Contact;
  right?: Contact;
  dizzy?: DizzyState;

  clear(): void {
    this.fingers.left.clear();
    this.fingers.right.clear();
    this.lean = this.dip = 0;
    this.mouse = this.desk = this.left = this.right = this.dizzy = undefined;
  }

  hit(key: KeySpec, now: number, layout: KeyboardLayoutId, catFacing: boolean, xFromCenter: number): Side {
    // Shift the split toward the letter keys when a numpad occupies one end.
    const shift = layout === '108' ? 51 : layout === '98' ? 26 : 0;
    const side = xFromCenter < (catFacing ? shift : -shift) ? 'left' : 'right';
    this.fingers[side].hit(key, now);
    return side;
  }

  private contact(side: Side, frame: KeyboardFrame): Contact | undefined {
    const heldId = frame.held(side);
    const held = heldId ? frame.layout.keys.find(key => key.id === heldId) : undefined;
    const sample = this.fingers[side].sample(frame.now, held);
    if (!sample) return;
    const { key, reach } = sample;
    const point = frame.project(
      key.uStart + key.uWidth / 2,
      (key.rowY ?? key.row) + (key.rowSpan ?? 1) / 2,
    );
    // A quick keyup can precede the first frame of contact. Keep the cap
    // lit for that contact, without changing the actual key-down state.
    const anim = frame.animations.get(key.id);
    if (anim && reach >= .99) anim.pressAmount = Math.max(anim.pressAmount, .85);
    // drawKeyboard shortens both top faces: the center moves up by half
    // their inset, then down along the tilted key axis as the key travels.
    const inset = frame.rgb && frame.layout.id !== 'macbook' ? .825 : .85;
    const travel = (anim?.pressAmount ?? 0) * 2 - inset;
    return {
      x: point.x - Math.sin(frame.tilt) * travel,
      y: point.y + Math.cos(frame.tilt) * travel + frame.yOffset + (frame.peek > .01 ? frame.peek * 54 : 0),
      reach,
    };
  }

  beginFrame(
    ctx: CanvasRenderingContext2D,
    state: PlazaSprite2DFrameState,
    frame: KeyboardFrame,
    dizzy: DizzyState,
  ): void {
    this.dizzy = !state.privacyMode && state.sleepAmount <= .45 && dizzy.amount > .035 ? dizzy : undefined;
    const playing = frame.visible && !state.privacyMode && state.scruffAmount < .2 &&
      state.sleepAmount < .45 && frame.peek < .35;
    this.left = playing ? this.contact('left', frame) : undefined;
    this.right = playing ? this.contact('right', frame) : undefined;
    this.mouse = playing && !this.left ? state.mouseTarget ?? undefined : undefined;
    this.desk = this.left || this.right || this.mouse ? ctx.getTransform() : undefined;
    if (!playing) return;
    state.leftTapTarget = this.left?.reach ?? 0;
    state.rightTapTarget = this.right?.reach ?? 0;
    state.leftOffsetX = state.rightOffsetX = 0;
    if (this.left || this.right) state.mouseActive = false;
  }

  adjustBody(state: PlazaSprite2DFrameState, body: BodyTransform, keyboardShown: boolean): void {
    const { left, right } = this;
    const { boxSize, sx, sy } = body;
    const kbTop = state.kbCenterY - state.kbHeight / 2;
    const lw = left?.reach ?? 0, rw = right?.reach ?? 0;
    const dxL = left ? (left.x - state.catCenterX + boxSize * .24) * lw : 0;
    const dxR = right ? (right.x - state.catCenterX - boxSize * .24) * rw : 0;
    const lean = clamp((dxL + dxR) * .61 / Math.max(1, lw + rw), -61, 61);
    const down = Math.max(left?.y ?? 0, right?.y ?? 0) - kbTop - 31;
    const dip = clamp(down * .22, 0, 14) * Math.max(lw, rw);
    const gain = 1 - Math.exp(-(left || right ? 23 : 13) * clamp(state.dt, 0, .1));
    this.lean += (lean - this.lean) * gain;
    this.dip += (dip - this.dip) * gain;
    body.cx += this.lean;
    body.cy += this.dip;

    // Both ends of the photographed chest must remain behind the keyboard
    // as the body swings during pickup.
    if (keyboardShown) {
      if (state.scruffAmount > .01) body.rot = .31 * Math.tanh(body.rot / .31);
      const hem = boxSize * (.341 * sy * Math.cos(body.rot) - .306 * sx * Math.abs(Math.sin(body.rot)));
      body.cy = Math.max(body.cy, kbTop + 8 - hem);
    }
  }

  private mousePoint(ctx: CanvasRenderingContext2D, press: number) {
    if (!this.mouse || !this.desk) return;
    const target = { x: this.mouse.x, y: this.mouse.y - 5 * (1 - press) };
    return ctx.getTransform().inverse().multiply(this.desk).transformPoint(target);
  }

  // Ori's 1024px overlay contains two stationary shoulders. During a reach
  // rotate just the mouse-side shoulder with the arm, above the base coat.
  drawShoulders(ctx: CanvasRenderingContext2D, overlay: HTMLImageElement, size: number, blend: number) {
    const half = size / 2;
    ctx.drawImage(overlay, 512, 0, 512, 1024, 0, -half, half, size);
    ctx.save();
    ctx.translate(size * (-.245 + .012 * blend), size * (.13 - .009 * blend));
    const local = this.mousePoint(ctx, 0);
    const angle = local ? -Math.atan2(local.x, local.y) : 0;
    ctx.rotate(clamp(angle * .78, -.45, .9) * blend);
    ctx.drawImage(overlay, 0, 0, 512, 1024, -.255 * size, -.63 * size, half, size);
    ctx.restore();
  }

  drawMousePaw(ctx: CanvasRenderingContext2D, image: HTMLImageElement, size: number, blend: number, press: number) {
    const local = this.mousePoint(ctx, press);
    if (local) drawOriMousePaw(ctx, image, size, local, blend);
  }

  drawPaw(
    ctx: CanvasRenderingContext2D,
    image: HTMLImageElement,
    size: number,
    side: Side,
    restDeg = 0,
  ): void {
    const pad = this[side];
    if (!pad || !this.desk) return;
    const local = ctx.getTransform().inverse().multiply(this.desk).transformPoint(pad);
    drawOriReach(ctx, image, size, side === 'left', local, pad.reach, restDeg);
  }
}
