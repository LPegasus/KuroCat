import * as THREE from 'three';
import type { Character3DFrameState } from '../../customCharacterTypes';

// UVs of the two eye sockets on the curved OliFace mesh. This pass follows its
// ordinary skin transform, regardless of camera orbit or the scruff tilt.
const eyeFragment = `
  if (oliDizzy > 0.001) {
    vec2 px = vMapUv * 1254.0;
    float side = px.x < 627.0 ? -1.0 : 1.0;
    vec2 eye = side < 0.0 ? vec2(466.0,477.0) : vec2(795.0,484.0);
    vec2 st = (px - eye) / vec2(65.0,57.0);
    st.y += side * 0.072 * st.x;
    float r = length(st);
    float aa = clamp(fwidth(r)*0.65,0.009,0.17);
    float ang = atan(st.y,st.x+0.00001);
    float wave = r*2.43 + (side*ang-oliPhase)*0.159154943;
    float fromLine = abs(fract(wave+0.5)-0.5);
    float lineAA = min(0.18,aa*1.9);
    float ink = 1.0-smoothstep(0.134-lineAA,0.155+lineAA,fromLine);
    ink = max(ink,1.0-smoothstep(0.06,0.145,r));
    ink = max(ink,smoothstep(0.87-aa,0.9+aa,r));
    vec3 paper = mix(vec3(1.0,0.965,0.81),vec3(0.86,0.94,0.63),smoothstep(-0.8,1.0,st.y));
    vec3 comic = mix(paper,vec3(0.009,0.006,0.024),ink);
    float gleam = 1.0-smoothstep(0.044,0.13,length(st-vec2(-0.46,-0.55)));
    comic=mix(comic,vec3(1.0),0.92*gleam);
    outgoingLight=mix(outgoingLight,comic,oliDizzy*(1.0-smoothstep(0.98-aa,1.0+aa,r)));
  }
`;

export class OliExpressions {
  private readonly strength = { value: 0 };
  private readonly phase = { value: 0 };
  private readonly lids: THREE.Object3D[] = [];
  private tongue?: THREE.Object3D;
  private licking = 0;
  private petted = false;
  private readonly ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1.79, 1.64),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { strength: { value: 0.25 } },
      vertexShader: 'varying vec2 p; void main(){p=uv*2.0-1.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'varying vec2 p; uniform float strength; void main(){float d=dot(p,p); gl_FragColor=vec4(0.08,0.055,0.033, strength*exp(-3.0*d)*(1.0-smoothstep(0.58,1.0,d)));}',
    }),
  );

  constructor(scene: THREE.Object3D) {
    // The asymmetrical tail should not shift the shoulders off the keyboard.
    scene.position.x = 0;
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, 0.002, -0.14);
    this.ground.name = 'OliContact';
    this.ground.renderOrder = -5;
    scene.add(this.ground);
    scene.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const m = node.material;
      if (!(m instanceof THREE.MeshStandardMaterial)) return;
      if (m.name === 'OliFace' && m.map) {
        m.onBeforeCompile = (program) => {
          program.uniforms.oliDizzy = this.strength;
          program.uniforms.oliPhase = this.phase;
          program.fragmentShader =
            'uniform float oliDizzy;\nuniform float oliPhase;\n' + program.fragmentShader
              .replace('#include <opaque_fragment>', eyeFragment + '\n#include <opaque_fragment>');
        };
        m.customProgramCacheKey = () => 'oli-socket-spiral-1';
        m.needsUpdate = true;
      } else if (m.name === 'OliClosed' || m.name === 'OliHappy') {
        // Auxiliary curved patches are collapsed in the portable GLB, where
        // there are no pet events. In KuroCat they're rigid children of Head.
        node.scale.setScalar(1);
        node.visible = false;
        if (m.name === 'OliClosed') this.lids.push(node);
        else this.tongue = node;
      }
    });
  }

  update(state: Character3DFrameState): void {
    this.ground.material.uniforms.strength.value = 0.32 * (1 - THREE.MathUtils.smoothstep(state.scruffAmt, 0.02, 0.42));
    const hidden = state.privacyAmt > 0.32 || state.sleepAmt > 0.45;
    const dizzy = hidden ? 0 : THREE.MathUtils.smoothstep(state.dizzyAmt, 0.055, 0.85);
    this.strength.value = dizzy;
    this.phase.value = (this.phase.value + state.dt * (5.3 + 2.2 * dizzy)) % (2 * Math.PI);
    const eyesClosed = hidden || (dizzy < 0.025 && state.blinkAmt > 0.44);
    for (const n of this.lids) n.visible = eyesClosed;
    const pet = state.petEnergy > 0.3;
    if (pet && !this.petted && !hidden && dizzy < 0.05) this.licking = 0.38;
    this.petted = pet;
    this.licking = Math.max(0, this.licking - state.dt);
    if (this.tongue) this.tongue.visible = this.licking > 0 && !hidden && dizzy < 0.05;
  }
}
