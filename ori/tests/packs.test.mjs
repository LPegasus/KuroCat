import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

function embedded(value, type) {
  const prefix = 'data:' + type + ';base64,';
  assert.ok(value?.startsWith(prefix), 'Missing embedded ' + type);
  return Buffer.from(value.slice(prefix.length), 'base64');
}

function loadPack(name) {
  const file = new URL('../skins/Ori-' + name + '.kurocat.json', import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8'));
}

for (const [name, dimension, id, code] of [
  ['2D', '2D', 'ori-devon-rex-2d', 'KC2D-ORIREX'],
  ['3D', '3D', 'ori-devon-rex-3d', 'KC3D-ORIREX'],
  ['NewYear-2D', '2D', 'ori-new-year-2d', 'KC2D-ORINYR'],
]) {
  test('Ori ' + name + ' is self-contained and matches its renderer', () => {
    const pack = loadPack(name);
    assert.equal(pack.kind, 'kurocat_skin_package');
    assert.equal(pack.id, id);
    assert.equal(pack.id, pack.skin.id);
    assert.equal(pack.shortCode, code);
    assert.equal(pack.preferredMode, dimension.toLowerCase());
    assert.equal(pack.title, pack.skin.name);
    assert.match(pack.title, /Ori/);
    assert.equal(embedded(pack.thumbnail, 'image/webp').toString('ascii', 8, 12), 'WEBP');
    if (dimension === '2D') {
      const layers = pack.sprite2d.layers;
      for (const key of ['base', 'overlay', 'leftPaw', 'rightPaw', 'tail', 'leftPawMouse', 'blink', 'sleep', 'privacy', 'happy']) {
        const data = embedded(layers[key].dataUrl, 'image/webp');
        assert.equal(data.toString('ascii', 8, 12), 'WEBP', key);
        assert.equal(data.readUInt32LE(4) + 8, data.length, key);
      }
    } else {
      const glb = embedded(pack.glb3d.dataUrl, 'model/gltf-binary');
      assert.equal(glb.toString('ascii', 0, 4), 'glTF');
      assert.equal(glb.readUInt32LE(8), glb.length);
      const model = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
      for (const asset of [...model.images, ...model.buffers]) assert.ok(!asset.uri);
      for (const name of ['OriPinnaL', 'OriPinnaR', 'OriLidL', 'OriLidR', 'OriLick']) {
        assert.ok(model.nodes.some(n => n.name === name), name);
      }
      for (const name of ['OriClosed', 'OriFace', 'OriHappy']) {
        assert.ok(model.materials.some(m => m.name === name), name);
      }
    }
  });
}

test('New Year keeps the original rig, tail and expressions with its own clothed layers', () => {
  const original = loadPack('2D'), festive = loadPack('NewYear-2D');
  const {layers, ...rig} = festive.sprite2d;
  const {layers: plain, ...originalRig} = original.sprite2d;
  assert.deepEqual(rig, originalRig);
  assert.notEqual(festive.thumbnail, original.thumbnail);
  for (const [key, {assetId, dataUrl, ...placement}] of Object.entries(plain)) {
    const {assetId: nextId, dataUrl: nextUrl, ...nextPlacement} = layers[key];
    assert.deepEqual(nextPlacement, placement, key);
    if (['base', 'overlay', 'leftPaw', 'rightPaw', 'leftPawMouse'].includes(key)) {
      assert.ok(nextUrl !== dataUrl && nextId !== assetId, key);
    } else {
      assert.ok(nextUrl === dataUrl, key);
    }
  }
});
