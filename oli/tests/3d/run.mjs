// node oli/tests/3d/run.mjs <Oli-3D.kurocat.json or oli.glb> <chromium executable> [GLB scale]
// Run against the production Three.js engine, without a desktop app or Tauri.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [model, browser, scale = '1.2977175920748327'] = process.argv.slice(2);
if (!model || !browser || !(Number(scale) > 0)) throw Error('Expected pack/GLB, Chromium executable and optional scale');
const input = model.toLowerCase().endsWith('.json')
  ? JSON.parse(readFileSync(model, 'utf8').replace(/^\uFEFF/, '')).glb3d
  : { scale: Number(scale), dataUrl: 'data:model/gltf-binary;base64,' + readFileSync(model).toString('base64') };
if (!input?.dataUrl?.startsWith('data:model/gltf-binary;base64,')) throw Error('Expected an embedded GLB');
const mocks = new Map([
  ['./audio', 'export const catAudio=new Proxy({}, {get:()=>()=>{}}); export const sampleTailYowlMouth=()=>({open:0,width:1});'],
  ['./i18n', 'export const t=k=>k;'],
  ['./siameseHandover', 'export class CastHandover{}; export function disposeSharedActorLayer(){}'],
  ['./handoverLite/cast', 'export const castContact=0, isCastSkin=()=>false;'],
  ['./handoverStage', 'export class HandoverStage{}'],
  ['@tauri-apps/api/core', 'export const invoke=()=>Promise.reject(Error("No Tauri"));'],
]);
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('./scene.ts', import.meta.url))],
  bundle: true, write: false, format: 'iife', platform: 'browser',
  plugins: [{
    name: 'headless',
    setup(b) {
      b.onResolve({ filter: /.*/ }, ({ path }) => {
        if (mocks.has(path) || /^\.\/(naiwaCharacter3d|sprite2dCharacter3d|fishingCatches3d|coopFishModelsB)$/.test(path)) {
          return { path, namespace: 'stub' };
        }
      });
      b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => ({ contents: mocks.get(path) ?? 'module.exports={};' }));
    },
  }],
});

const dir = mkdtempSync(join(tmpdir(), 'oli-test-'));
try {
  const page = join(dir, 'test.html');
  writeFileSync(join(dir, 'test.js'), 'window.input=' + JSON.stringify(input) + ';\n' + outputFiles[0].text);
  writeFileSync(page, '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; img-src data: blob:; connect-src data: blob:; style-src \'unsafe-inline\'"><body style="margin:0"><div style="width:540px;height:456px"><canvas></canvas></div><script src="test.js"></script>');
  const result = spawnSync(browser, [
    '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run',
    '--disable-background-networking', '--disable-sync', '--disable-extensions', '--no-default-browser-check',
    '--user-data-dir=' + join(dir, 'profile'), '--virtual-time-budget=1600000', '--dump-dom', pathToFileURL(page).href,
  ], { encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 4000000 });
  if (result.error) throw result.error;
  const text = result.stdout.match(/<pre>([^<]+)<\/pre>/)?.[1];
  if (!text?.startsWith('PASS ')) throw Error(text || result.stderr.slice(-500) || 'No test result');
  console.log(text);
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
