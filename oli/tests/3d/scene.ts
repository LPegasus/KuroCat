import { Vector3 } from 'three';
import { KuroCatEngine3D } from '../../../src/catEngine3d';
import { OLI_3D } from '../../../src/oli/identity';

function check(ok: unknown, message: string) {
  if (!ok) throw Error(message);
}

async function verify() {
  const pet: any = new KuroCatEngine3D(document.querySelector('canvas')!, { embedded: true });
  pet.maxDprCap = 1;
  pet.setCatSkin({ name: 'Oli', id: OLI_3D, pattern: 'tuxedo', furColor: '#202020', eyeColorTop: '#6d8050', pawColor: '#fff', builtin: false });
  pet.setKeyboardConfig('108', 'cat');
  pet.setTailKeyConfig('smart', []);
  pet.showKeyBubbles = false;
  pet.resize();
  async function mount(id: string) {
    await new Promise<void>((resolve, reject) => {
      pet.setOnCustomCharacterLoaded(resolve);
      pet.setPlazaCustomCharacter({ kind: 'glb_3d', id, glb3d: (window as any).input }, { onError: reject });
    });
  }
  await mount(OLI_3D);
  let now = performance.now();
  Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
  const tick = (frames = 1) => {
    for (let i = 0; i < frames; i++) {
      now += 1000 / 60;
      pet.update(1 / 60);
    }
  };
  const adapter = pet.getActiveCustomAdapter();
  const scene = adapter.loadedScene;
  const rig = adapter.humanoidRig;
  const node = (name: string) => scene.getObjectByName(name);
  tick(25);
  adapter.update({ ...pet.customFrameState, blinkAmt: 1 });
  check(node('OliLidL').visible && node('OliLidR').visible, 'Blink');
  adapter.update({ ...pet.customFrameState, blinkAmt: 0 });
  check(!node('OliLidL').visible && !node('OliLidR').visible, 'Reopen');
  pet.onWindowCursor(0.49, -1.2, false);
  tick(60);
  check(rig.bones.head.rotation.x < -0.35, 'Cursor above head');
  for (const ear of ['OliPinnaL', 'OliPinnaR']) {
    check(node(ear).rotation.x > 0.1 && node(ear).rotation.x < 0.31, ear + ' pitch');
  }
  pet.onWindowCursor(0.49, 0.37, false);
  pet.triggerHappyDemo();
  tick(5);
  check(node('OliLick').visible, 'Lick');
  tick(30);
  check(!node('OliLick').visible, 'Lick reset');
  pet.setDragging(true);
  for (const velocity of [1.5, -1.5, 1.5, -1.5]) {
    pet.updateDragVelocity(velocity, 0);
    tick(8);
  }
  pet.setDragging(false);
  tick(25);
  check(pet.customFrameState.dizzyAmt > 0.8 && adapter.oli.face.strength.value > 0.8, 'Shake');
  pet.renderer.debug.onShaderError = () => { throw Error('GLSL failed to compile'); };
  pet.renderer.render(pet.scene, pet.camera);
  tick(285);
  check(adapter.oli.face.strength.value === 0, 'Dizzy recovered');

  const gap = (key: string, side: string) => {
    const arm = side === 'L' ? rig.viewerLeftArm : rig.viewerRightArm;
    const position = arm.hand.getWorldPosition(new Vector3());
    position.y -= 0.084 * scene.scale.x * adapter.root.scale.x;
    return position.distanceTo(pet.desk.keyTopWorld(key));
  };
  let worst = 0;
  const keys = pet.desk.keys;
  check(keys.size === 108, 'Layout');
  for (const { spec } of keys.values()) {
    const id = spec.id;
    const vk = spec.vkCodes.find((code: number) => pet.desk.resolveKey(code)?.spec.id === id);
    check(vk !== undefined, id + ' mapping');
    pet.onKeyDown(vk);
    const side = pet.paws.L.keyId === id ? 'L' : 'R';
    check(pet.paws[side].keyId === id, id + ' assigned to a paw');
    check(id !== 'space' || side === 'R', 'Space bar crossing');
    const measure = (n: number) => {
      tick(n);
      const error = gap(id, side);
      check(error < 0.003, id + ' pad error ' + error);
      worst = Math.max(worst, error);
    };
    measure(6);
    measure(12);
    pet.onKeyUp(vk);
    tick(12);
    pet.onKeyDown(vk);
    tick();
    pet.onKeyUp(vk);
    measure(4);
    measure(1);
    measure(1);
    tick(12);
  }
  for (const burst of ['AJSK', 'AQZX']) {
    tick(54);
    const expected = [...burst].map(c => pet.desk.resolveKey(c.charCodeAt(0)).spec.id);
    for (let i = 0; i < 52 && expected.length; i++) {
      if (i < burst.length * 3) {
        const vk = burst.charCodeAt(Math.floor(i / 3));
        if (i % 3 === 0) pet.onKeyDown(vk);
        if (i % 3 === 1) pet.onKeyUp(vk);
      }
      tick();
      if (Math.min(gap(expected[0], 'L'), gap(expected[0], 'R')) < 0.005) expected.shift();
    }
    check(!expected.length, 'Missed ' + expected.join(','));
  }
  pet.onKeyDown(65);
  pet.onKeyDown(81);
  pet.setPrivacyMode(true);
  tick(24);
  check(node('OliLidL').visible && !pet.paws.L.down && !pet.paws.R.down, 'Privacy clears strokes');
  pet.setPrivacyMode(false);
  tick(60);
  pet.onKeyDown(65);
  await mount('control-id');
  check(!pet.oli && !pet.paws.L.down && !pet.paws.R.down, 'Switch clears strokes');
  const other = pet.getActiveCustomAdapter();
  check(!other.oli && !other.loadedScene.getObjectByName('OliContact'), 'Other GLB remains unmodified');
  pet.onKeyDown(65);
  pet.onKeyUp(65);
  check(!pet.paws.L.down && !pet.paws.R.down, 'Other GLB releases immediately');
  return 'PASS 108 keys, 540 contacts, max error ' + worst.toExponential(3)
    + ', AJSK, AQZX, blink, gaze, ears, lick, shake, privacy, switch, independent control GLB';
}

const keepAlive = setInterval(() => {}, 5);
function finish(text: string) {
  clearInterval(keepAlive);
  const result = document.createElement('pre');
  result.textContent = text;
  document.body.replaceChildren(result);
}
verify().then(finish, e => finish(String(e.stack || e)));
