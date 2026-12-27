import { normalizeOriRig } from './rigNames';
import { Euler, MathUtils, Quaternion, type Object3D, type Vector3 } from 'three';
import type { Character3DFrameState } from '../../customCharacterTypes';
import type { ArmChainRig, GlbHumanoidRig } from '../../glbCharacter3d';
import { OriExpressions } from './expressions';
import { liftChin } from './gaze';

/** Vertical distance from the rig's Hand joint to the bottom of its pads. */
const PAD_HEIGHT = 0.084;

export class OriPose {
  private readonly face: OriExpressions;
  private readonly pinnae: Object3D[] = [];
  private readonly padAngle = new Euler();
  private readonly padRotation = new Quaternion();
  private readonly elbowRotation = new Quaternion();
  private leanX = 0;
  private leanZ = 0;
  private leftContact = false;
  private rightContact = false;

  constructor(scene: Object3D) {
    normalizeOriRig(scene);
    this.face = new OriExpressions(scene);
    for (const name of ['OriPinnaL', 'OriPinnaR']) {
      const ear = scene.getObjectByName(name);
      if (ear) this.pinnae.push(ear);
    }
  }

  /** Undo the previous frame's extension before the mixer samples the clip. */
  beginFrame(state: Character3DFrameState, rig: GlbHumanoidRig | null): void {
    this.face.update(state);
    if (!rig) return;
    for (const arm of [rig.viewerLeftArm, rig.viewerRightArm]) {
      if (!arm) continue;
      const forearm = rig.restPoses.get(arm.lowerArm);
      const hand = rig.restPoses.get(arm.hand);
      if (forearm) arm.lowerArm.position.copy(forearm.restPos);
      if (hand) {
        arm.hand.position.copy(hand.restPos);
        arm.hand.quaternion.copy(hand.restQuat);
      }
    }
  }

  lean(holder: Object3D, state: Character3DFrameState, dt: number): void {
    const left = state.leftPawMode === 'key';
    const right = state.rightPawMode === 'key';
    const l = state.leftPawWorld;
    const r = state.rightPawWorld;
    // Average both reaches for a chord so one arm never pulls the other off target.
    const reachL = left ? l.x - state.rootPos.x + 0.35 : 0;
    const reachR = right ? r.x - state.rootPos.x - 0.35 : 0;
    const reachX = (reachL + reachR) * (left && right ? 0.26 : 0.51);
    const forward = Math.max(left ? l.z : 0, right ? r.z : 0) - state.rootPos.z;
    const rate = 1 - Math.exp(-(left || right ? 38 : 13) * dt);
    this.leanX += (MathUtils.clamp(reachX, -0.36, 0.55) - this.leanX) * rate;
    this.leanZ += (MathUtils.clamp((forward - 0.8) * 0.29, 0, 0.21) - this.leanZ) * rate;
    holder.position.x += this.leanX;
    holder.position.z += this.leanZ;
    holder.rotation.x += this.leanZ * 0.46;
    holder.rotation.z -= this.leanX * 0.17;
    if (left || right) {
      // Anisotropic scale introduces shear in the world-space bone rotations.
      holder.scale.setScalar(1);
      holder.rotation.y *= 0.20;
    }
  }

  headPitch(state: Character3DFrameState, mouse: number, pitch: number, yaw: number, roll: number): number {
    const raised = liftChin(pitch, state.lookY, state.sleepAmt, mouse);
    // Only the upper cartilage counter-rotates. The roots follow the skull.
    for (const ear of this.pinnae) ear.rotation.set(-0.49 * raised, -0.13 * yaw, -0.18 * roll, 'YXZ');
    return raised;
  }

  /**
   * The engine already interpolates the stroke in world space. A second
   * low-pass would miss short taps. Keep the free paw above the keys as
   * the body leans, unless it is busy with the mouse or a thinking pose.
   */
  pin(
    side: -1 | 1,
    state: Character3DFrameState,
    rig: GlbHumanoidRig,
    arm: ArmChainRig,
    target: Vector3,
    wanted: boolean,
  ): boolean {
    const left = side < 0;
    const typing = (left ? state.leftPawMode : state.rightPawMode) === 'key';
    const hover = !wanted && (left ? state.rightPawMode : state.leftPawMode) === 'key';
    // Retain the contact pose as the engine fades its IK weight back to rest.
    if (wanted || hover) {
      if (left) this.leftContact = typing || hover;
      else this.rightContact = typing || hover;
    }
    if (!typing && !hover) return false;
    const padHeight = PAD_HEIGHT * state.rootScale * (rig.scene.scale.x || 1);
    if (typing) {
      target.copy(left ? state.leftPawWorld : state.rightPawWorld);
      target.y += padHeight;
    } else {
      arm.hand.getWorldPosition(target);
      target.y = Math.max(0.15 + 1.7 * padHeight, target.y);
    }
    return true;
  }

  contact(side: -1 | 1): boolean {
    return side < 0 ? this.leftContact : this.rightContact;
  }

  /** Extend joint offsets only as needed for distant caps. Never enlarge the paw. */
  reach(arm: ArmChainRig, distance: number, maxReach: number, weight: number): void {
    const stretch = MathUtils.clamp(distance / (0.973 * maxReach), 1, 1.48);
    const extension = 1 + (stretch - 1) * weight;
    arm.lowerArm.position.multiplyScalar(extension);
    arm.hand.position.multiplyScalar(extension);
  }

  alignPad(arm: ArmChainRig, deltaX: number, weight: number): void {
    const yaw = MathUtils.clamp(deltaX * 0.34, -0.34, 0.34);
    this.padRotation.setFromEuler(this.padAngle.set(0.06, yaw, 0));
    arm.lowerArm.getWorldQuaternion(this.elbowRotation);
    arm.hand.quaternion.slerp(this.elbowRotation.invert().multiply(this.padRotation), weight);
    arm.hand.updateMatrixWorld(true);
  }
}
