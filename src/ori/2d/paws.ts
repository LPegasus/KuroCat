import type { KeySpec } from '../../keyboardLayout';

function ease(t: number) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

// Separate contact clocks keep short taps visible even if keyup arrives before
// the next animation frame. Keep a bounded burst on each side, never an input log.
export class OriFinger2D {
  private current?: KeySpec;
  private next: KeySpec[] = [];
  private start = 0;
  private releaseAt = 0;
  private landed = false;

  clear() {
    this.current = undefined;
    this.next.length = 0;
    this.landed = false;
  }

  private begin(key: KeySpec, now: number) {
    this.current = key;
    this.start = now;
    this.releaseAt = now + 121;
    this.landed = false;
  }

  hit(key: KeySpec, now: number) {
    if (!this.current || now > this.releaseAt + 95 || (this.landed && !this.next.length)) {
      this.next.length = 0;
      this.begin(key, now);
    } else {
      if (this.next.length >= 4) this.next.shift();
      this.next.push(key);
    }
  }

  sample(now: number, held: KeySpec | undefined) {
    if (this.current && now - this.releaseAt > 230) {
      // A suspended canvas loses the intervening frames, not the held key.
      this.clear();
      if (held) this.begin(held, now - 39);
    }
    if (this.landed && this.next.length && now - this.start >= 46) {
      this.begin(this.next.shift()!, now - 24);
    }
    if (held && !this.next.length && (!this.current || (now >= this.releaseAt && held !== this.current))) {
      this.begin(held, now);
    }
    if (!this.current) return;
    if (this.current === held) this.releaseAt = Math.max(this.releaseAt, now + 12);
    const u = ease((now - this.start) / 39);
    if (u === 1) this.landed = true;
    const reach = u * (1 - ease((now - this.releaseAt) / 100));
    if (reach <= 0 && now > this.releaseAt) this.clear();
    else return { key: this.current, reach };
  }
}

// The two measured toe pads differ in height in the original 1024px layers.
// Preserve the paw from wrist to toes; only the fur above the wrist stretches.
// Both pieces share their seam, with a subpixel overlap to hide raster cracks.
export function drawOriReach(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, size: number,
  left: boolean, point: DOMPoint, reach: number, restDeg: number,
) {
  const k = size / 1024;
  const tx = left ? 268 : 752, ty = left ? 922 : 931;
  const wrist = left ? 834 : 843, root = left ? 631 : 635;
  const px = left ? 255 : 769;
  const r = restDeg * Math.PI / 180;
  const cs = Math.cos(r), sn = Math.sin(r);
  const atX = (x: number, y: number) => (px - 512 + (x - px) * cs - (y - root) * sn) * k;
  const atY = (x: number, y: number) => (root - 512 + (x - px) * sn + (y - root) * cs) * k;
  const sx = atX(tx, root), sy = atY(tx, root);
  const x = atX(tx, ty) * (1 - reach) + point.x * reach;
  const y = atY(tx, ty) * (1 - reach) + point.y * reach - 5 * Math.sin(Math.PI * reach);
  const angle = r + (-Math.atan2(x - sx, y - sy) * .68 - r) * reach;
  const ax = Math.cos(angle) * k, ay = Math.sin(angle) * k;
  const wx = x + (ty - wrist) * ay, wy = y - (ty - wrist) * ax;
  const bx = (wx - sx) / (wrist - root), by = (wy - sy) / (wrist - root);
  const cropX = left ? 145 : 635, width = 245, top = 568;
  ctx.save();
  ctx.transform(ax, ay, bx, by, wx - ax * tx - bx * wrist, wy - ay * tx - by * wrist);
  ctx.drawImage(image, cropX, top, width, wrist - top + 2, cropX, top, width, wrist - top + 2);
  ctx.restore();
  ctx.save();
  ctx.transform(ax, ay, -ay, ax, x - ax * tx + ay * ty, y - ay * tx - ax * ty);
  ctx.drawImage(image, cropX, wrist, width, 1024 - wrist, cropX, wrist, width, 1024 - wrist);
  ctx.restore();
}

// The extended mouse pose has a different shoulder, wrist and toe from the
// typing pose. Anchor its upper arm inside the chest and keep the paw rigid.
export function drawOriMousePaw(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, size: number,
  point: DOMPoint, blend: number,
) {
  const k = size / 1024;
  const t = ease(blend);
  const sx = (269 - 512) * k, sy = (629 - 512) * k;
  const x = (288 - 512) * k * (1 - t) + point.x * t;
  const y = (909 - 512) * k * (1 - t) + point.y * t
    - 12 * Math.sin(t * Math.PI);
  const angle = -Math.atan2(x - sx, y - sy);
  const toeAngle = angle * .74;
  const ax = Math.cos(toeAngle) * k, ay = Math.sin(toeAngle) * k;
  const tx = 253, ty = 948, wrist = 864, shoulder = 507;
  const wx = x + (ty - wrist) * ay, wy = y - (ty - wrist) * ax;
  const bx = (wx - sx) / (wrist - shoulder), by = (wy - sy) / (wrist - shoulder);

  ctx.save();
  ctx.transform(ax, ay, bx, by, wx - ax * tx - bx * wrist, wy - ay * tx - by * wrist);
  // Taper the top corners into the shoulder fur on short reaches.
  ctx.beginPath();
  ctx.moveTo(161, wrist + 2);
  ctx.lineTo(161, 744);
  ctx.bezierCurveTo(194, 586, 209, 507, 254, 487);
  ctx.bezierCurveTo(304, 482, 343, 536, 344, 607);
  ctx.lineTo(348, wrist + 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(image, 161, 480, 187, wrist - 478, 161, 480, 187, wrist - 478);
  ctx.restore();
  ctx.save();
  ctx.transform(ax, ay, -ay, ax, x - ax * tx + ay * ty, y - ay * tx - ax * ty);
  ctx.drawImage(image, 161, wrist, 187, 1024 - wrist, 161, wrist, 187, 1024 - wrist);
  ctx.restore();
}
