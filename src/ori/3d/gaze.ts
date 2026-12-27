import { MathUtils } from 'three';

/** Follow a cursor over the cat even when the screen anchor is far away. */
export function overheadBlend(dx: number, dy: number): number {
  if (dy <= 0) return 0;
  return MathUtils.smoothstep(dy, 0.04, 0.64)
    * (1 - MathUtils.smoothstep(Math.abs(dx) / (1 + dy * 0.5), 0.8, 2.6));
}

/** Ease into the neck limit, compensating for both forward mouse leans. */
export function liftChin(basePitch: number, lookY: number, sleep: number, mouse: number): number {
  const up = MathUtils.clamp(lookY, 0, 1) * (1 - sleep);
  const lift = Math.tanh(1.44 * up) / Math.tanh(1.44);
  return Math.max(-0.60, basePitch + up * 0.22 - lift * (0.565 + mouse * 0.08));
}
