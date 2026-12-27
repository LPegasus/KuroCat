import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

function embedded(value, type) {
  const prefix = 'data:' + type + ';base64,';
  assert.ok(value?.startsWith(prefix), 'Missing embedded ' + type);
  return Buffer.from(value.slice(prefix.length), 'base64');
}

for (const dimension of ['2D', '3D']) {
  test('Ori ' + dimension + ' is self-contained and matches its renderer', () => {
    const file = new URL('../skins/Ori-' + dimension + '.kurocat.json', import.meta.url);
    const pack = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(pack.kind, 'kurocat_skin_package');
    assert.equal(pack.id, 'ori-devon-rex-' + dimension.toLowerCase());
    assert.equal(pack.id, pack.skin.id);
    assert.equal(pack.shortCode, 'KC' + dimension + '-ORIREX');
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
