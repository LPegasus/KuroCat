import { normalizeOriRig } from '../3d/rigNames';
import * as T from 'three';
import { createScopedAnimeLights, disposeGlbObject, loadGlbModel, TwoBoneIKSolver } from '../../glbCharacter3d';

const ease = (i: number, a: number, b: number) =>
  .5 - .5 * Math.cos(Math.PI * Math.max(0, Math.min(1, (i-a)/(b-a))));

// Use the user's local rig. A temporary renderer must never mutate the main
// engine's scene, even when the outgoing scene is being torn down.
export async function buildFrames(dataUrl: string, valid: () => boolean) {
  const { gltf, rig } = await loadGlbModel(dataUrl, {
    isCancelled: () => !valid(),
    materialTuning: { emissiveFill: .20, faceEmissiveFill: .24, minRoughness: .55, maxMetalness: .65 },
  });
  const pet = gltf.scene;
  normalizeOriRig(pet);
  let renderer: T.WebGLRenderer | undefined;
  try {
    const {viewerLeftArm: left, viewerRightArm: right} = rig;
    if (!left || !right || !valid()) throw new Error('Inactive or missing Ori rig');
    const scene = new T.Scene(), lights = createScopedAnimeLights(1.05);
    lights.setEnabled(true);
    scene.add(lights.group, pet);
    const bone = (name: string) => {
      const node = pet.getObjectByName(name);
      if (!node) throw new Error('Missing handover bone ' + name);
      return node;
    };
    for (const n of ['SinuousTail','OriLick','OriLidL','OriLidR']) bone(n).visible = false;
    const scowl = {value: 0};
    const brow = (bone('OriLidL') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material;
    brow.onBeforeCompile = shader => {
      shader.uniforms.scowl = scowl;
      shader.fragmentShader = 'uniform float scowl;\n' + shader.fragmentShader.replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'vec2 px = vMapUv * 1254.;',
        'float dx = abs(px.x-627.) - (px.x<627.?162.:168.);',
        'float dy = px.y-(px.x<627.?479.:483.);',
        'if(dy > -101. + scowl*(99.-.39*dx)) discard;',
      ].join('\n'));
    };
    const cam = new T.OrthographicCamera(-.805,.805,.805,-.805,.01,15);
    cam.position.set(0,1.458+5*Math.sin(.235),.4+5*Math.cos(.235));
    cam.lookAt(0,1.458,.4);
    renderer = new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setSize(320,320,false);
    renderer.setClearColor(0,0);
    const solver = new TwoBoneIKSolver(), frames: HTMLCanvasElement[] = [];
    for (const arm of [left, right]) {
      arm.hand.position.multiplyScalar(.70);
      arm.lowerArm.position.multiplyScalar(.71);
    }
    for (let i=0;i<24;i++) {
      if (!valid()) throw new Error('Handover cancelled');
      const turn = ease(i,0,6)*(1-ease(i,20,23));
      const fierce = ease(i,7,14)*(1-ease(i,15,20));
      const lift = ease(i,7,12)*(1-ease(i,14,19));
      const swipe = ease(i,11,14)*(1-ease(i,14,18));
      scowl.value = fierce;
      pet.position.x = -.065*turn;
      bone('Chest').rotation.set(.04*fierce,.10*turn,-.018*turn-.05*fierce);
      bone('Head').rotation.set(.04*turn+.14*fierce,.4*turn+.12*fierce,-.045*turn+.08*fierce,'YXZ');
      for (const side of [-1,1]) {
        const arm = side===1 ? right : left;
        const suffix = side===1 ? 'R' : 'L';
        const lid = bone('OriLid'+suffix);
        lid.visible = fierce>0;
        lid.scale.setScalar(1);
        bone('OriPinna'+suffix).rotation.set(-.25*fierce,side*.14*fierce,-side*.40*fierce);
        const up = side===1 ? lift : 0, reach = side===1 ? swipe : 0;
        const target = new T.Vector3(.34*side+.055*up+.255*reach,.838+.61*up-.11*reach,.92+.075*up-.25*reach);
        solver.solve(rig,arm,target,new T.Vector3(.39*side-.36*reach,.18,.09),.995,true);
        arm.hand.quaternion.copy(arm.lowerArm.getWorldQuaternion(new T.Quaternion())).invert()
          .multiply(new T.Quaternion().setFromEuler(new T.Euler(-.70*up,.22*up+.91*reach,.12*up)));
      }
      pet.updateMatrixWorld(true);
      renderer.render(scene,cam);
      const frame = document.createElement('canvas');
      frame.width = frame.height = 320;
      frame.getContext('2d')!.drawImage(renderer.domElement,0,0);
      frames.push(frame);
      if (i%6===5 && i<23) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    return frames;
  } finally {
    disposeGlbObject(pet);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
