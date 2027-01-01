import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const vite = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false },
});
after(() => vite.close());
const { getKeyboardLayout } = await vite.ssrLoadModule('/src/keyboardLayout.ts');
const { OriRig2D } = await vite.ssrLoadModule('/src/ori/2d/rig.ts');
const { OriFinger2D } = await vite.ssrLoadModule('/src/ori/2d/paws.ts');

const { isOri, isOri2d, isOri3d } = await vite.ssrLoadModule('/src/ori/identity.ts');

test('the New Year skin uses Ori 2D interactions and shift scenes', () => {
  for (const id of ['ori-new-year-2d', 'ori-devon-rex-2d', 'oli-devon-rex-2d']) {
    assert.ok(isOri(id) && isOri2d(id) && !isOri3d(id));
  }
  assert.ok(!isOri2d('ori-devon-rex-3d') && !isOri2d('other-2d'));
});

function keyboard(id = '108') {
  return {
    now: 60, layout: getKeyboardLayout(id), tilt: .08, yOffset: 2,
    visible: true, peek: 0, rgb: false, animations: new Map(),
    held: () => undefined, project: (u, r) => ({ x: u * 16, y: r * 12 }),
  };
}

const state = { privacyMode: false, scruffAmount: 0, sleepAmount: 0 };
const dizzy = { amount: 1, phase: .2, halo: 1.7 };
const idle = { amount: 0, phase: 0, halo: 0 };

// Record the actual wrist-to-toe transform. Use an identity viewport so that
// its output and the computed key face can be compared in logical pixels.
function recorder() {
  const identity = { inverse() { return this; }, multiply() { return this; }, transformPoint: p => p };
  return {
    getTransform: () => identity,
    save() {}, restore() {}, drawImage() {},
    transform(a, b, c, d, e, f) {
      this.pad = (x, y) => ({ x: a * x + c * y + e, y: b * x + d * y + f });
    },
  };
}

for (const layout of ['65', '98', '108', 'macbook']) {
  test(layout + ' aligns the pad with the pressed cap, including fractional and tall keys', () => {
    const ctx = recorder();
    const frame = keyboard(layout);
    for (const key of frame.layout.keys) {
      if (!key.vkCodes.length) continue;
      const rig = new OriRig2D();
      const u = key.uStart + key.uWidth / 2;
      const row = (key.rowY ?? key.row) + (key.rowSpan ?? 1) / 2;
      const side = rig.hit(key, 0, layout, false, (u - frame.layout.totalUnits / 2) * 16);
      const anim = { pressAmount: 0 };
      frame.animations.set(key.id, anim);
      rig.beginFrame(ctx, { ...state }, frame, idle);
      assert.equal(rig[side].reach, 1, key.id);
      assert.ok(anim.pressAmount > .14, key.id);
      rig.drawPaw(ctx, {}, 256, side);
      const pad = side === 'left' ? ctx.pad(268, 922) : ctx.pad(752, 931);
      const travel = anim.pressAmount * 2 - .85;
      assert.ok(Math.abs(pad.x - (16 * u - Math.sin(frame.tilt) * travel)) < 1e-6, key.id);
      assert.ok(Math.abs(pad.y - (12 * row + frame.yOffset + Math.cos(frame.tilt) * travel)) < 1e-6, key.id);
    }
  });
}

test('a stalled renderer keeps the currently held pad down and discards stale taps', () => {
  const arm = new OriFinger2D();
  const [key, tap] = keyboard().layout.keys;
  arm.hit(key, 0);
  assert.equal(arm.sample(83, key).reach, 1);
  assert.equal(arm.sample(367, key).reach, 1);
  assert.equal(arm.sample(1800, key).reach, 1);
  assert.equal(arm.sample(2000, undefined), undefined);
  arm.hit(key, 2200);
  arm.hit(tap, 2205);
  assert.equal(arm.sample(2900, key).reach, 1);
  assert.equal(arm.sample(2960, key).key, key);
  assert.equal(arm.sample(3600, undefined), undefined);
});

test('rapid taps on one side land in order, then a held key stays down until released', () => {
  const arm = new OriFinger2D();
  const [a, b, c] = keyboard().layout.keys;
  arm.hit(a, 0);
  arm.hit(b, 12);
  arm.hit(c, 24);
  for (const [t, key] of [[40, a], [70, b], [100, c]]) {
    const sample = arm.sample(t, c);
    if (sample.reach < 1) assert.equal(arm.sample(t + 15, c).reach, 1);
    assert.equal(sample.key, key);
  }
  for (let t = 150; t < 1200; t += 50) assert.equal(arm.sample(t, c).reach, 1);
  assert.equal(arm.sample(1300, undefined), undefined);
});

test('privacy and reset suppress the spiral and discard queued paw contacts', () => {
  const rig = new OriRig2D(), frame = keyboard(), ctx = recorder();
  const key = frame.layout.keys[0];
  rig.hit(key, 0, '108', true, 130);
  rig.hit(key, 10, '108', true, 130);
  rig.beginFrame(ctx, { ...state }, frame, dizzy);
  assert.ok(rig.right && rig.dizzy);
  rig.beginFrame(ctx, { ...state, privacyMode: true }, frame, dizzy);
  assert.ok(!rig.left && !rig.right && !rig.dizzy);
  rig.clear();
  rig.beginFrame(ctx, { ...state }, { ...frame, now: 95 }, idle);
  assert.ok(!rig.left && !rig.right && !rig.dizzy);
});

test('the photographed lower edge stays behind the keyboard during pickup', () => {
  for (const rot of [-.9, -.5, 0, .5, .9]) {
    const rig = new OriRig2D();
    const body = { cx: 270, cy: 208, boxSize: 260, sx: .95, sy: 1.09, rot };
    rig.adjustBody({ ...state, scruffAmount: 1, dt: 1 / 60, kbCenterY: 340, kbHeight: 80 }, body, true);
    const seam = body.boxSize * (.341 * body.sy * Math.cos(body.rot) - .306 * body.sx * Math.abs(Math.sin(body.rot)));
    assert.ok(body.cy + seam >= 300);
  }
});

test('mouse foreleg covers the chest, keeps the paw rigid and lands on the moving mouse', () => {
  const ctx = recorder();
  const rig = new OriRig2D();
  const frame = keyboard();
  for (const x of [-192, -168, -134]) {
    for (const press of [0, 1]) {
      const mouseTarget = { x, y: 109 };
      const input = { ...state, mouseActive: true, mouseTarget };
      rig.beginFrame(ctx, input, frame, idle);
      assert.equal(input.mouseActive, true);
      const draws = [];
      ctx.drawImage = (img) => draws.push([img, ctx.pad]);
      ctx.translate = ctx.rotate = ctx.beginPath = ctx.moveTo = ctx.lineTo = () => {};
      ctx.bezierCurveTo = ctx.closePath = ctx.clip = () => {};
      rig.drawShoulders(ctx, 'shoulder', 256, 1);
      rig.drawMousePaw(ctx, 'paw', 256, 1, press);
      assert.deepEqual(draws.map(d => d[0]), ['shoulder', 'shoulder', 'paw', 'paw']);
      const root = draws[2][1](253, 507);
      assert.ok(Math.abs(root.x - (269 - 512) / 4) < 1e-6);
      assert.ok(Math.abs(root.y - (629 - 512) / 4) < 1e-6);
      const tip = ctx.pad(253, 948), wrist = ctx.pad(253, 864);
      assert.ok(Math.abs(tip.x - x) < 1e-6);
      assert.ok(Math.abs(tip.y - 104 - press * 5) < 1e-6);
      assert.ok(Math.abs(Math.hypot(tip.x - wrist.x, tip.y - wrist.y) - 21) < 1e-6);
    }
  }
  rig.beginFrame(ctx, { ...state, privacyMode: true, mouseTarget: { x: 0, y: 0 } }, frame, idle);
  assert.equal(rig.mouse, undefined);
});
