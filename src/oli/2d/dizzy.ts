import type { Sprite2DSpec } from '../../wardrobeTypes';

export interface DizzyState {
  amount: number;
  phase: number;
  halo: number;
}

// Calibrated against Oli's 1024px base sprite. This pass runs in the body's
// local coordinate system, including pickup, sway, blink and mouse transforms.
export function drawOliDizzy(
  ctx: CanvasRenderingContext2D,
  size: number,
  base: Sprite2DSpec['layers']['base'],
  { amount, phase, halo }: DizzyState,
): void {
  const k = Math.max(0, Math.min(1, (amount - .035) / .82));
  if (!k) return;
  ctx.save();
  ctx.globalAlpha *= k * k * (3 - 2 * k);
  // Match the base layer's pivot, translation and scale before entering its atlas.
  const scale = base?.scale ?? 1;
  const offset = (v = 0, pivot = .5) => size * (v * .5 + (pivot - .5) * (1 - scale));
  ctx.translate(offset(base?.x, base?.pivotX), offset(base?.y, base?.pivotY));
  ctx.scale(size * scale / 1024, size * scale / 1024);
  ctx.translate(-512, -512);
  const tau = 2 * Math.PI;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side < 0 ? 380 : 649, side < 0 ? 390 : 396);
    ctx.rotate(-side * .084);
    ctx.scale(55, 47);
    const iris = ctx.createLinearGradient(0, -1, 0, 1);
    iris.addColorStop(0, '#fffde2');
    iris.addColorStop(.64, '#fff6c9');
    iris.addColorStop(1, '#d0db85');
    ctx.beginPath();
    ctx.arc(0, 0, .985, 0, tau);
    ctx.fillStyle = iris;
    ctx.fill();
    ctx.lineWidth = .111;
    ctx.strokeStyle = '#1b1523';
    ctx.stroke();
    ctx.clip();
    ctx.lineWidth = .175;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 108; ++i) {
      const r = i / 98, a = side * (r * 2.18 * tau - phase);
      ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    ctx.stroke();
    ctx.fillStyle = '#171225';
    ctx.beginPath(); ctx.arc(0, 0, .13, 0, tau); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-.41, -.53, .092, 0, tau); ctx.fill();
    ctx.restore();
  }

  // Three small stars orbit inside the gap between the ears, clear of the
  // viewport edge even at the top of a pickup.
  for (let i = 0; i < 3; ++i) {
    const a = halo + i * tau / 3, depth = Math.sin(a);
    const radius = 31 + 6 * depth;
    ctx.save();
    ctx.translate(512 + 180 * Math.cos(a), 112 + depth * 49 - Math.cos(2*a)*7);
    ctx.rotate(a * 1.4);
    ctx.beginPath();
    for (let j = 0; j < 10; ++j) {
      const r = j % 2 ? radius * .51 : radius;
      ctx.lineTo(Math.sin(j * Math.PI / 5) * r, -Math.cos(j * Math.PI / 5) * r);
    }
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#763d1d';
    ctx.stroke();
    ctx.fillStyle = depth < -.2 ? '#ffbf35' : '#ffe15e';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
