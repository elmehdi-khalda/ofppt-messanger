/**
 * rider_attachment.js — Character-to-Bicycle Attachment, Hand/Leg Placement & Pedaling IK Solver.
 *
 * Preserves exact biomechanical placement & pedaling rules so any 3D character rig can attach cleanly:
 *   1. Saddle & Hips:
 *      - Seated torso/pelvis base anchored to `gbike.saddleTopPos` (`y + 0.081m, z + 0.066m`),
 *        with subtle pedaling hip roll (`sin(crankRad)`), vertical cadence bob (`cos(2*crankRad)`),
 *        and speed-responsive forward lean (`0 -> 11 deg`).
 *      - Left/Right hip sockets offset at `(±0.082, -0.073, -0.046)` relative to torso base.
 *   2. Hands on Handlebars:
 *      - Left/Right hand grip targets follow `gbike.leftGripWorld` / `gbike.rightGripWorld`
 *        (attached inside the tilted steering fork assembly so hands turn with the handlebars),
 *        offset `+0.016m` Y and `+0.008m` Z so palms/fingers wrap cleanly over the rubber grips.
 *      - 2-Bone Arm IK (`shoulder -> elbow -> handTarget`) solved with outward-downward elbow pole hints.
 *   3. Legs & Feet on Pedals (Pedaling Kinematics):
 *      - Feet lock rigidly onto `gbike.leftPedalGroup.userData.topAnchor` / `rightPedalGroup.userData.topAnchor`,
 *        inheriting pedal rotation + natural biomechanical ankling tilt (`sin(crankRad + phase) * 0.24 rad`).
 *      - 2-Bone `+alpha` Leg IK (`hip -> knee -> ankle`) solved with forward-bending knee hint
 *        `(sideSign * 0.012, -0.18, -0.98)` so knees stay clear of the downtube & basket.
 *   4. Optional Visual IK / Socket Guide:
 *      - Toggleable via X-Ray / IK Guide (`[X]`) to inspect live hand grips, shoulder/hip sockets,
 *        2-bone arm & leg IK limbs, and pedal/foot orientation directly on the drivable bicycle.
 */

import * as THREE from "../vendor/three.module.js";
import { BIKE_CONSTANTS } from "../contract.js";
import { solveTwoBoneIK, orientTaperedLimb } from "./ik_solver.js";
import { KIN_CONSTANTS } from "./kin.js";

const _upVec = new THREE.Vector3(0, 1, 0);
const _mat4Inv = new THREE.Matrix4();
const _qRootInv = new THREE.Quaternion();
const _pedalWorldPos = new THREE.Vector3();
const _pedalWorldQuat = new THREE.Quaternion();
const _ankleLocalPos = new THREE.Vector3();
const _hipLocalPos = new THREE.Vector3();
const _shoulderLocalPos = new THREE.Vector3();
const _handTargetLocal = new THREE.Vector3();
const _qToeYaw = new THREE.Quaternion();
const _qGripWorld = new THREE.Quaternion();
const _vWorldTmp = new THREE.Vector3();
const _elbowBendTmp = new THREE.Vector3();
const _kneeBendTmp = new THREE.Vector3();

export const RIDER_ATTACHMENT_SPEC = Object.freeze({
  torsoSaddleOffset: Object.freeze({ x: 0.0, y: 0.081, z: 0.066 }),
  hipOffsetFromTorso: Object.freeze({ x: 0.082, y: -0.073, z: -0.046 }),
  shoulderOffsetFromTorso: Object.freeze({ x: 0.165, y: 0.345, z: -0.045 }),
  gripPalmOffset: Object.freeze({ x: 0.0, y: 0.016, z: 0.008 }),
  ankleFromPedalTopOffset: Object.freeze({ x: 0.0, y: 0.038, z: 0.032 }),
  legL1: BIKE_CONSTANTS.legL1M || KIN_CONSTANTS.legL1M || 0.395,
  legL2: BIKE_CONSTANTS.legL2M || KIN_CONSTANTS.legL2M || 0.320,
  armL1: BIKE_CONSTANTS.armL1M || KIN_CONSTANTS.armL1M || 0.285,
  armL2: BIKE_CONSTANTS.armL2M || KIN_CONSTANTS.armL2M || 0.275,
  anklingAmpRad: BIKE_CONSTANTS.anklingAmpRad || KIN_CONSTANTS.anklingAmpRad || 0.24,
});

function createLimbGuideRod(radiusTop, radiusBot, length, material) {
  const geom = new THREE.CylinderGeometry(radiusTop, radiusBot, length, 10);
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function createJointDot(radius, material) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export class RiderAttachmentRig {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = "RiderAttachmentRig";

    // Torso / pelvis coordinate carrier (moves with saddle & pedaling bob)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.name = "RiderTorsoAnchor";
    this.root.add(this.torsoGroup);

    this.pelvisAnchor = new THREE.Object3D();
    this.pelvisAnchor.position.set(0, -0.06, -0.02);
    this.torsoGroup.add(this.pelvisAnchor);

    this.leftHipAnchor = new THREE.Object3D();
    this.leftHipAnchor.position.set(
      -RIDER_ATTACHMENT_SPEC.hipOffsetFromTorso.x,
      RIDER_ATTACHMENT_SPEC.hipOffsetFromTorso.y,
      RIDER_ATTACHMENT_SPEC.hipOffsetFromTorso.z
    );
    this.torsoGroup.add(this.leftHipAnchor);

    this.rightHipAnchor = new THREE.Object3D();
    this.rightHipAnchor.position.set(
      +RIDER_ATTACHMENT_SPEC.hipOffsetFromTorso.x,
      RIDER_ATTACHMENT_SPEC.hipOffsetFromTorso.y,
      RIDER_ATTACHMENT_SPEC.hipOffsetFromTorso.z
    );
    this.torsoGroup.add(this.rightHipAnchor);

    this.leftShoulderAnchor = new THREE.Object3D();
    this.leftShoulderAnchor.position.set(
      -RIDER_ATTACHMENT_SPEC.shoulderOffsetFromTorso.x,
      RIDER_ATTACHMENT_SPEC.shoulderOffsetFromTorso.y,
      RIDER_ATTACHMENT_SPEC.shoulderOffsetFromTorso.z
    );
    this.torsoGroup.add(this.leftShoulderAnchor);

    this.rightShoulderAnchor = new THREE.Object3D();
    this.rightShoulderAnchor.position.set(
      +RIDER_ATTACHMENT_SPEC.shoulderOffsetFromTorso.x,
      RIDER_ATTACHMENT_SPEC.shoulderOffsetFromTorso.y,
      RIDER_ATTACHMENT_SPEC.shoulderOffsetFromTorso.z
    );
    this.torsoGroup.add(this.rightShoulderAnchor);

    // Foot carriers locked onto left/right pedal tops
    this.feet = {
      left: { footGroup: new THREE.Group(), ankleProbe: new THREE.Object3D(), soleProbe: new THREE.Object3D() },
      right: { footGroup: new THREE.Group(), ankleProbe: new THREE.Object3D(), soleProbe: new THREE.Object3D() },
    };
    for (const side of ["left", "right"]) {
      const f = this.feet[side];
      f.footGroup.name = `RiderFootTarget_${side}`;
      f.ankleProbe.position.set(
        0,
        RIDER_ATTACHMENT_SPEC.ankleFromPedalTopOffset.y,
        RIDER_ATTACHMENT_SPEC.ankleFromPedalTopOffset.z
      );
      f.soleProbe.position.set(0, 0, 0);
      f.footGroup.add(f.ankleProbe, f.soleProbe);
      this.root.add(f.footGroup);
    }

    // Visual X-Ray / IK Guide group (toggled on with `[X]` so user can inspect hand/hip/leg/pedal placement!)
    this.guideGroup = new THREE.Group();
    this.guideGroup.name = "RiderIKGuideVisuals";
    this.guideGroup.visible = false;
    this.root.add(this.guideGroup);

    const matLimbCyan = new THREE.MeshStandardMaterial({
      color: "#0284c7",
      emissive: "#0369a1",
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.25,
      transparent: true,
      opacity: 0.88,
    });
    const matSpineSlate = new THREE.MeshStandardMaterial({
      color: "#334155",
      emissive: "#0f172a",
      emissiveIntensity: 0.15,
      roughness: 0.4,
      metalness: 0.3,
      transparent: true,
      opacity: 0.85,
    });
    const matHandAmber = new THREE.MeshStandardMaterial({
      color: "#f59e0b",
      emissive: "#d97706",
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.2,
    });
    const matFootEmerald = new THREE.MeshStandardMaterial({
      color: "#10b981",
      emissive: "#059669",
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.2,
    });
    const matSocketBlue = new THREE.MeshStandardMaterial({
      color: "#38bdf8",
      emissive: "#0284c7",
      emissiveIntensity: 0.4,
      roughness: 0.25,
      metalness: 0.25,
    });

    this.guides = {
      spineRod: createLimbGuideRod(0.014, 0.016, 0.44, matSpineSlate),
      hipBar: createLimbGuideRod(0.011, 0.011, 0.164, matSpineSlate),
      shoulderBar: createLimbGuideRod(0.011, 0.011, 0.33, matSpineSlate),
      left: {
        thigh: createLimbGuideRod(0.016, 0.013, RIDER_ATTACHMENT_SPEC.legL1, matLimbCyan),
        shin: createLimbGuideRod(0.013, 0.010, RIDER_ATTACHMENT_SPEC.legL2, matLimbCyan),
        upperArm: createLimbGuideRod(0.013, 0.011, RIDER_ATTACHMENT_SPEC.armL1, matLimbCyan),
        foreArm: createLimbGuideRod(0.011, 0.009, RIDER_ATTACHMENT_SPEC.armL2, matLimbCyan),
        hipDot: createJointDot(0.022, matSocketBlue),
        kneeDot: createJointDot(0.024, matSocketBlue),
        ankleDot: createJointDot(0.020, matFootEmerald),
        footPlate: new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.145), matFootEmerald),
        shoulderDot: createJointDot(0.021, matSocketBlue),
        elbowDot: createJointDot(0.019, matSocketBlue),
        handDot: createJointDot(0.024, matHandAmber),
      },
      right: {
        thigh: createLimbGuideRod(0.016, 0.013, RIDER_ATTACHMENT_SPEC.legL1, matLimbCyan),
        shin: createLimbGuideRod(0.013, 0.010, RIDER_ATTACHMENT_SPEC.legL2, matLimbCyan),
        upperArm: createLimbGuideRod(0.013, 0.011, RIDER_ATTACHMENT_SPEC.armL1, matLimbCyan),
        foreArm: createLimbGuideRod(0.011, 0.009, RIDER_ATTACHMENT_SPEC.armL2, matLimbCyan),
        hipDot: createJointDot(0.022, matSocketBlue),
        kneeDot: createJointDot(0.024, matSocketBlue),
        ankleDot: createJointDot(0.020, matFootEmerald),
        footPlate: new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.145), matFootEmerald),
        shoulderDot: createJointDot(0.021, matSocketBlue),
        elbowDot: createJointDot(0.019, matSocketBlue),
        handDot: createJointDot(0.024, matHandAmber),
      },
    };

    this.guideGroup.add(this.guides.spineRod, this.guides.hipBar, this.guides.shoulderBar);
    for (const side of ["left", "right"]) {
      const g = this.guides[side];
      g.footPlate.position.set(0, 0.012, -0.024);
      this.feet[side].footGroup.add(g.footPlate);
      g.footPlate.visible = false;
      this.guideGroup.add(
        g.thigh,
        g.shin,
        g.upperArm,
        g.foreArm,
        g.hipDot,
        g.kneeDot,
        g.ankleDot,
        g.shoulderDot,
        g.elbowDot,
        g.handDot
      );
    }

    // Live output diagnostics & character attachment pose data (both bike-local & world space)
    this.ikDiagnostics = {
      leftLeg: { rootPos: new THREE.Vector3(), jointPos: new THREE.Vector3(), endPos: new THREE.Vector3(), upperDir: new THREE.Vector3(), lowerDir: new THREE.Vector3(), kneeAngleDeg: 0, gapError: 0, reachRatio: 0, clamped: false },
      rightLeg: { rootPos: new THREE.Vector3(), jointPos: new THREE.Vector3(), endPos: new THREE.Vector3(), upperDir: new THREE.Vector3(), lowerDir: new THREE.Vector3(), kneeAngleDeg: 0, gapError: 0, reachRatio: 0, clamped: false },
      leftArm: { rootPos: new THREE.Vector3(), jointPos: new THREE.Vector3(), endPos: new THREE.Vector3(), upperDir: new THREE.Vector3(), lowerDir: new THREE.Vector3(), kneeAngleDeg: 0, gapError: 0, reachRatio: 0, clamped: false },
      rightArm: { rootPos: new THREE.Vector3(), jointPos: new THREE.Vector3(), endPos: new THREE.Vector3(), upperDir: new THREE.Vector3(), lowerDir: new THREE.Vector3(), kneeAngleDeg: 0, gapError: 0, reachRatio: 0, clamped: false },
    };

    this.kinematicsLocal = {
      hipLocal: { x: 0, y: 0, z: 0 },
      rightKneeLocal: { x: 0, y: 0, z: 0 },
      rightAnkleLocal: { x: 0, y: 0, z: 0 },
      rightPedalLocal: { x: 0, y: 0, z: 0 },
      leftKneeAngleDeg: 0,
      rightKneeAngleDeg: 0,
      ikSoleErrorM: 0,
    };

    this.attachmentPose = {
      saddle: { local: new THREE.Vector3(), world: new THREE.Vector3() },
      pelvis: { local: new THREE.Vector3(), world: new THREE.Vector3(), quaternionWorld: new THREE.Quaternion() },
      hips: {
        left: { local: new THREE.Vector3(), world: new THREE.Vector3() },
        right: { local: new THREE.Vector3(), world: new THREE.Vector3() },
      },
      shoulders: {
        left: { local: new THREE.Vector3(), world: new THREE.Vector3() },
        right: { local: new THREE.Vector3(), world: new THREE.Vector3() },
      },
      hands: {
        left: { local: new THREE.Vector3(), world: new THREE.Vector3(), quaternionWorld: new THREE.Quaternion(), elbowLocal: new THREE.Vector3(), elbowWorld: new THREE.Vector3() },
        right: { local: new THREE.Vector3(), world: new THREE.Vector3(), quaternionWorld: new THREE.Quaternion(), elbowLocal: new THREE.Vector3(), elbowWorld: new THREE.Vector3() },
      },
      feet: {
        left: { local: new THREE.Vector3(), world: new THREE.Vector3(), quaternionWorld: new THREE.Quaternion(), pitchRad: 0, kneeLocal: new THREE.Vector3(), kneeWorld: new THREE.Vector3() },
        right: { local: new THREE.Vector3(), world: new THREE.Vector3(), quaternionWorld: new THREE.Quaternion(), pitchRad: 0, kneeLocal: new THREE.Vector3(), kneeWorld: new THREE.Vector3() },
      },
      drivetrain: {
        crankRad: 0,
        gearRatio: KIN_CONSTANTS.gearRatio,
        anklingAmpRad: RIDER_ATTACHMENT_SPEC.anklingAmpRad,
      },
    };
  }

  setGuideVisible(visible) {
    const on = Boolean(visible);
    this.guideGroup.visible = on;
    this.guides.left.footPlate.visible = on;
    this.guides.right.footPlate.visible = on;
  }

  /**
   * Computes exact hand, hip, shoulder, leg IK, and pedal/foot placement for the current frame.
   */
  update({
    gbike,
    crankRad = 0.0,
    omegaCrank = 0.0,
    steerRad = 0.0,
    speedMps = 0.0,
    suspensionCompressionMm = 0.0,
  } = {}) {
    if (!gbike) return;

    const absSpeed = Math.abs(Number(speedMps) || 0);
    const speedNorm = THREE.MathUtils.clamp(absSpeed / 11.5, 0.0, 1.0);
    const activePedalBlend = THREE.MathUtils.clamp(Math.abs(omegaCrank) / 3.0, 0.0, 1.0);

    // 1. Seated Saddle & Torso Motion (forward aero lean + subtle pedaling cadence bob & hip rock)
    const saddleTop = gbike.saddleTopPos || { x: 0, y: 0.752, z: 0.238 };
    const suspY = -THREE.MathUtils.clamp((Number(suspensionCompressionMm) || 0) * 0.001, 0, 0.01);
    const cadenceBobY = 0.006 * Math.cos(2.0 * crankRad) * activePedalBlend;
    const hipRockZ = 0.028 * Math.sin(crankRad) * activePedalBlend;
    const forwardLeanPitch = -(0.14 + 0.14 * speedNorm); // Lean torso slightly forward toward handlebars (-Z)
    const steerYaw = THREE.MathUtils.clamp(steerRad * 0.18, -0.14, 0.14);

    this.torsoGroup.position.set(
      0.0,
      saddleTop.y + RIDER_ATTACHMENT_SPEC.torsoSaddleOffset.y + suspY + cadenceBobY,
      saddleTop.z + RIDER_ATTACHMENT_SPEC.torsoSaddleOffset.z - 0.014 * speedNorm
    );
    this.torsoGroup.rotation.set(forwardLeanPitch, steerYaw, hipRockZ, "YXZ");

    this.root.updateWorldMatrix(true, true);
    _mat4Inv.copy(this.root.matrixWorld).invert();
    this.root.getWorldQuaternion(_qRootInv).invert();

    // Record saddle & pelvis world/local coordinates
    this.attachmentPose.saddle.local.set(saddleTop.x, saddleTop.y, saddleTop.z);
    this.attachmentPose.saddle.world.copy(this.attachmentPose.saddle.local).applyMatrix4(this.root.matrixWorld);
    this.pelvisAnchor.getWorldPosition(this.attachmentPose.pelvis.world);
    this.attachmentPose.pelvis.local.copy(this.attachmentPose.pelvis.world).applyMatrix4(_mat4Inv);
    this.torsoGroup.getWorldQuaternion(this.attachmentPose.pelvis.quaternionWorld);

    // 2. Legs & Feet Placement (`+alpha` 2-Bone Leg IK + Ankling Pedal Lock)
    for (const side of ["left", "right"]) {
      const sideSign = side === "right" ? 1 : -1;
      const footObj = this.feet[side];
      const hipAnchor = side === "right" ? this.rightHipAnchor : this.leftHipAnchor;
      const pedalGroup = side === "right" ? gbike.rightPedalGroup : gbike.leftPedalGroup;
      const pedalTopAnchor = pedalGroup?.userData?.topAnchor;
      if (!pedalTopAnchor) continue;

      pedalTopAnchor.getWorldPosition(_pedalWorldPos);
      pedalGroup.getWorldQuaternion(_pedalWorldQuat);
      _qToeYaw.setFromAxisAngle(_upVec, sideSign * -0.03);
      _pedalWorldQuat.multiply(_qToeYaw);

      // Lock foot frame directly onto pedal top (inherits ankling tilt `Math.sin(crankRad + phase) * 0.24`)
      footObj.footGroup.position.copy(_pedalWorldPos).applyMatrix4(_mat4Inv);
      footObj.footGroup.quaternion.copy(_qRootInv).multiply(_pedalWorldQuat);
      footObj.footGroup.updateWorldMatrix(false, true);

      hipAnchor.getWorldPosition(_hipLocalPos).applyMatrix4(_mat4Inv);
      footObj.ankleProbe.getWorldPosition(_ankleLocalPos).applyMatrix4(_mat4Inv);

      // Femoral reach envelope keeps knee forward and sole locked (`0.000mm` pedal lift)
      const hipToAnkle = _hipLocalPos.distanceTo(_ankleLocalPos);
      const effLegSpan = Math.min(
        RIDER_ATTACHMENT_SPEC.legL1 + RIDER_ATTACHMENT_SPEC.legL2,
        Math.max(0.485, hipToAnkle * 1.045)
      );
      const effL1 = effLegSpan * (RIDER_ATTACHMENT_SPEC.legL1 / (RIDER_ATTACHMENT_SPEC.legL1 + RIDER_ATTACHMENT_SPEC.legL2));
      const effL2 = effLegSpan - effL1;

      _kneeBendTmp.set(sideSign * 0.012, -0.18, -0.98).normalize();
      const legIkOut = this.ikDiagnostics[side === "right" ? "rightLeg" : "leftLeg"];
      solveTwoBoneIK(_hipLocalPos, _ankleLocalPos, effL1, effL2, _kneeBendTmp, legIkOut);

      // Update visual IK guide limbs
      const g = this.guides[side];
      orientTaperedLimb(g.thigh, legIkOut.rootPos, legIkOut.jointPos, RIDER_ATTACHMENT_SPEC.legL1);
      orientTaperedLimb(g.shin, legIkOut.jointPos, legIkOut.endPos, RIDER_ATTACHMENT_SPEC.legL2);
      g.hipDot.position.copy(legIkOut.rootPos);
      g.kneeDot.position.copy(legIkOut.jointPos);
      g.ankleDot.position.copy(legIkOut.endPos);

      // Export attachment data
      this.attachmentPose.hips[side].local.copy(legIkOut.rootPos);
      this.attachmentPose.hips[side].world.copy(legIkOut.rootPos).applyMatrix4(this.root.matrixWorld);
      this.attachmentPose.feet[side].local.copy(footObj.footGroup.position);
      this.attachmentPose.feet[side].world.copy(_pedalWorldPos);
      this.attachmentPose.feet[side].quaternionWorld.copy(_pedalWorldQuat);
      this.attachmentPose.feet[side].pitchRad = side === "right" ? gbike.rightFootPitch : gbike.leftFootPitch;
      this.attachmentPose.feet[side].kneeLocal.copy(legIkOut.jointPos);
      this.attachmentPose.feet[side].kneeWorld.copy(legIkOut.jointPos).applyMatrix4(this.root.matrixWorld);

      if (side === "right") {
        this.kinematicsLocal.hipLocal = { x: legIkOut.rootPos.x, y: legIkOut.rootPos.y, z: legIkOut.rootPos.z };
        this.kinematicsLocal.rightKneeLocal = { x: legIkOut.jointPos.x, y: legIkOut.jointPos.y, z: legIkOut.jointPos.z };
        this.kinematicsLocal.rightAnkleLocal = { x: legIkOut.endPos.x, y: legIkOut.endPos.y, z: legIkOut.endPos.z };
        this.kinematicsLocal.rightPedalLocal = {
          x: footObj.footGroup.position.x,
          y: footObj.footGroup.position.y,
          z: footObj.footGroup.position.z,
        };
        this.kinematicsLocal.rightKneeAngleDeg = legIkOut.kneeAngleDeg || 0;
      } else {
        this.kinematicsLocal.leftKneeAngleDeg = legIkOut.kneeAngleDeg || 0;
      }
    }

    this.kinematicsLocal.ikSoleErrorM = Math.max(
      this.ikDiagnostics.leftLeg.gapError || 0,
      this.ikDiagnostics.rightLeg.gapError || 0
    );

    // 3. Hands on Handlebars Placement (`steerGroup -> gripAnchor` + 2-Bone Arm IK)
    for (const side of ["left", "right"]) {
      const sideSign = side === "right" ? 1 : -1;
      const shoulderAnchor = side === "right" ? this.rightShoulderAnchor : this.leftShoulderAnchor;
      const gripAnchor = side === "right" ? gbike.rightGripAnchor : gbike.leftGripAnchor;
      const gripWorld = side === "right" ? gbike.rightGripWorld : gbike.leftGripWorld;
      const gripLocalFallback = side === "right" ? gbike.rightGripLocal : gbike.leftGripLocal;

      shoulderAnchor.getWorldPosition(_shoulderLocalPos).applyMatrix4(_mat4Inv);
      if (gripWorld) {
        _handTargetLocal.copy(gripWorld).applyMatrix4(_mat4Inv);
      } else {
        _handTargetLocal.copy(gripLocalFallback);
      }
      // Wrap palm/wrist slightly above & aft of rubber handlebar grip cylinder
      _handTargetLocal.y += RIDER_ATTACHMENT_SPEC.gripPalmOffset.y;
      _handTargetLocal.z += RIDER_ATTACHMENT_SPEC.gripPalmOffset.z;

      if (gripAnchor) {
        gripAnchor.getWorldQuaternion(_qGripWorld);
      } else {
        this.root.getWorldQuaternion(_qGripWorld);
      }

      _elbowBendTmp.set(sideSign * 0.72, -0.58, 0.38).normalize();
      const armIkOut = this.ikDiagnostics[side === "right" ? "rightArm" : "leftArm"];
      solveTwoBoneIK(
        _shoulderLocalPos,
        _handTargetLocal,
        RIDER_ATTACHMENT_SPEC.armL1,
        RIDER_ATTACHMENT_SPEC.armL2,
        _elbowBendTmp,
        armIkOut
      );

      const g = this.guides[side];
      orientTaperedLimb(g.upperArm, armIkOut.rootPos, armIkOut.jointPos, RIDER_ATTACHMENT_SPEC.armL1);
      orientTaperedLimb(g.foreArm, armIkOut.jointPos, armIkOut.endPos, RIDER_ATTACHMENT_SPEC.armL2);
      g.shoulderDot.position.copy(armIkOut.rootPos);
      g.elbowDot.position.copy(armIkOut.jointPos);
      g.handDot.position.copy(armIkOut.endPos);

      this.attachmentPose.shoulders[side].local.copy(armIkOut.rootPos);
      this.attachmentPose.shoulders[side].world.copy(armIkOut.rootPos).applyMatrix4(this.root.matrixWorld);
      this.attachmentPose.hands[side].local.copy(armIkOut.endPos);
      this.attachmentPose.hands[side].world.copy(armIkOut.endPos).applyMatrix4(this.root.matrixWorld);
      this.attachmentPose.hands[side].quaternionWorld.copy(_qGripWorld);
      this.attachmentPose.hands[side].elbowLocal.copy(armIkOut.jointPos);
      this.attachmentPose.hands[side].elbowWorld.copy(armIkOut.jointPos).applyMatrix4(this.root.matrixWorld);
    }

    // 4. Visual Spine / Pelvis / Shoulder bars for X-Ray guide
    const hipMidLocal = _vWorldTmp
      .copy(this.attachmentPose.hips.left.local)
      .add(this.attachmentPose.hips.right.local)
      .multiplyScalar(0.5);
    const shoulderMidLocal = _shoulderLocalPos
      .copy(this.attachmentPose.shoulders.left.local)
      .add(this.attachmentPose.shoulders.right.local)
      .multiplyScalar(0.5);

    orientTaperedLimb(this.guides.spineRod, shoulderMidLocal, hipMidLocal, 0.44);
    orientTaperedLimb(
      this.guides.hipBar,
      this.attachmentPose.hips.left.local,
      this.attachmentPose.hips.right.local,
      0.164
    );
    orientTaperedLimb(
      this.guides.shoulderBar,
      this.attachmentPose.shoulders.left.local,
      this.attachmentPose.shoulders.right.local,
      0.33
    );

    this.attachmentPose.drivetrain.crankRad = crankRad;
  }

  /**
   * Returns a structured snapshot of all character attachment sockets, hands, legs, feet & IK targets.
   */
  getAttachmentData() {
    const p = this.attachmentPose;
    const toPlain = (v) => ({ x: Number(v.x.toFixed(4)), y: Number(v.y.toFixed(4)), z: Number(v.z.toFixed(4)) });
    const toQuat = (q) => ({ x: Number(q.x.toFixed(4)), y: Number(q.y.toFixed(4)), z: Number(q.z.toFixed(4)), w: Number(q.w.toFixed(4)) });
    return {
      spec: RIDER_ATTACHMENT_SPEC,
      saddle: { local: toPlain(p.saddle.local), world: toPlain(p.saddle.world) },
      pelvis: {
        local: toPlain(p.pelvis.local),
        world: toPlain(p.pelvis.world),
        quaternionWorld: toQuat(p.pelvis.quaternionWorld),
      },
      hips: {
        left: { local: toPlain(p.hips.left.local), world: toPlain(p.hips.left.world) },
        right: { local: toPlain(p.hips.right.local), world: toPlain(p.hips.right.world) },
      },
      shoulders: {
        left: { local: toPlain(p.shoulders.left.local), world: toPlain(p.shoulders.left.world) },
        right: { local: toPlain(p.shoulders.right.local), world: toPlain(p.shoulders.right.world) },
      },
      hands: {
        left: {
          local: toPlain(p.hands.left.local),
          world: toPlain(p.hands.left.world),
          quaternionWorld: toQuat(p.hands.left.quaternionWorld),
          elbowLocal: toPlain(p.hands.left.elbowLocal),
          elbowWorld: toPlain(p.hands.left.elbowWorld),
        },
        right: {
          local: toPlain(p.hands.right.local),
          world: toPlain(p.hands.right.world),
          quaternionWorld: toQuat(p.hands.right.quaternionWorld),
          elbowLocal: toPlain(p.hands.right.elbowLocal),
          elbowWorld: toPlain(p.hands.right.elbowWorld),
        },
      },
      feet: {
        left: {
          local: toPlain(p.feet.left.local),
          world: toPlain(p.feet.left.world),
          quaternionWorld: toQuat(p.feet.left.quaternionWorld),
          anklingPitchRad: Number((p.feet.left.pitchRad || 0).toFixed(4)),
          kneeLocal: toPlain(p.feet.left.kneeLocal),
          kneeWorld: toPlain(p.feet.left.kneeWorld),
        },
        right: {
          local: toPlain(p.feet.right.local),
          world: toPlain(p.feet.right.world),
          quaternionWorld: toQuat(p.feet.right.quaternionWorld),
          anklingPitchRad: Number((p.feet.right.pitchRad || 0).toFixed(4)),
          kneeLocal: toPlain(p.feet.right.kneeLocal),
          kneeWorld: toPlain(p.feet.right.kneeWorld),
        },
      },
      drivetrain: { ...p.drivetrain },
    };
  }
}
