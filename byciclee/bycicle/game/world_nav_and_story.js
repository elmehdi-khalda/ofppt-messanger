/**
 * world_nav_and_story.js — Pure Drivable Bicycle Physics & Drivetrain Controller.
 *
 * Operates in an open, flat empty white world (`y = 0.0`):
 *   - WASD / Arrow Keys: Pedal forward, brake/reverse, steer left/right
 *   - Shift: Sprint cadence boost
 *   - Space: Bunny-hop (`g = 9.81 m/s^2`) with suspension landing compression
 *   - B: Ring spun-brass handlebar bell
 *   - R: Reset bicycle to `(0, 0, 0)` facing `-Z`
 */

import {
  BIKE_CONSTANTS,
  DEMO_ACTIONS,
  DEMO_EVENTS,
  bus,
  state,
  dispatchAction,
} from "../contract.js";
import {
  KIN_CONSTANTS,
  clamp,
  createBikeDynamicsState,
  solveDrivetrainKinematics,
  stepBikeDynamicsSpring,
} from "../rig/kin.js";

const TWO_PI = Math.PI * 2.0;
const RAD_TO_DEG = 180.0 / Math.PI;
const GEAR_RATIO = BIKE_CONSTANTS.chainringTeeth / BIKE_CONSTANTS.rearCogTeeth;
const SUB_STEPS = 8;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function wrapAngleSigned(rad) {
  let d = (rad + Math.PI) % TWO_PI;
  if (d < 0.0) d += TWO_PI;
  return d - Math.PI;
}

export class BikeDriveController {
  constructor() {
    this.bikeDyn = createBikeDynamicsState();
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      sprint: false,
    };
    this.virtualInput = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      sprint: false,
      throttle: 0.0,
      steer: 0.0,
    };
    this._listeners = [];
    this.resetToOrigin();
  }

  resetToOrigin() {
    this.x = 0.0;
    this.y = 0.0;
    this.z = 0.0;
    this.headingYaw = 0.0;
    this.speedMps = 0.0;
    this.steerRad = 0.0;
    this.bankRad = 0.0;
    this.wheelRad = 0.0;
    this.crankRad = 0.45;
    this.chainDistM = this.crankRad * KIN_CONSTANTS.chainringRadiusM;
    this.totalArcDistM = 0.0;
    this.coastFactor = 1.0;
    this.isAirborne = false;
    this.jumpHeightM = 0.0;
    this.verticalVelMps = 0.0;
    this.cameraTrauma = 0.0;
    this.cruiseClock = 0.0;
    this.bikeDyn = createBikeDynamicsState();

    state.playerX = 0.0;
    state.playerY = 0.0;
    state.playerZ = 0.0;
    state.headingYaw = 0.0;
    state.speedMps = 0.0;
    state.isAirborne = false;
    state.jumpHeightM = 0.0;

    return this.getSnapshot();
  }

  resetToState(_mode, _t) {
    return this.resetToOrigin();
  }

  bindInputListeners(targetWindow = typeof window !== "undefined" ? window : null) {
    if (!targetWindow || this._listeners.length > 0) return;

    const onKeyDown = (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      const code = e.code;
      if (code === "KeyW" || code === "ArrowUp") {
        this.keys.forward = true;
      } else if (code === "KeyS" || code === "ArrowDown") {
        this.keys.backward = true;
      } else if (code === "KeyA" || code === "ArrowLeft") {
        this.keys.left = true;
      } else if (code === "KeyD" || code === "ArrowRight") {
        this.keys.right = true;
      } else if (code === "ShiftLeft" || code === "ShiftRight") {
        this.keys.sprint = true;
      } else if (code === "Space" && !e.repeat) {
        e.preventDefault?.();
        this.triggerBunnyHop(4.6);
      } else if (code === "KeyB" && !e.repeat) {
        dispatchAction(DEMO_ACTIONS.RING_BELL, { source: "keyboard" });
      }
    };

    const onKeyUp = (e) => {
      const code = e.code;
      if (code === "KeyW" || code === "ArrowUp") this.keys.forward = false;
      else if (code === "KeyS" || code === "ArrowDown") this.keys.backward = false;
      else if (code === "KeyA" || code === "ArrowLeft") this.keys.left = false;
      else if (code === "KeyD" || code === "ArrowRight") this.keys.right = false;
      else if (code === "ShiftLeft" || code === "ShiftRight") this.keys.sprint = false;
    };

    const onBlur = () => {
      this.keys.forward = false;
      this.keys.backward = false;
      this.keys.left = false;
      this.keys.right = false;
      this.keys.sprint = false;
    };

    targetWindow.addEventListener("keydown", onKeyDown);
    targetWindow.addEventListener("keyup", onKeyUp);
    targetWindow.addEventListener("blur", onBlur);

    const onHop = (ev) => {
      if (ev.detail?.source !== "controller_internal") {
        this.triggerBunnyHop(ev.detail?.impulse || 4.6);
      }
    };
    bus.addEventListener(DEMO_EVENTS.BUNNY_HOPPED, onHop);

    this._listeners.push(
      () => targetWindow.removeEventListener("keydown", onKeyDown),
      () => targetWindow.removeEventListener("keyup", onKeyUp),
      () => targetWindow.removeEventListener("blur", onBlur),
      () => bus.removeEventListener(DEMO_EVENTS.BUNNY_HOPPED, onHop)
    );
  }

  dispose() {
    for (const off of this._listeners) off();
    this._listeners.length = 0;
  }

  triggerBunnyHop(impulse = 4.6) {
    if (this.isAirborne) return false;
    this.isAirborne = true;
    this.verticalVelMps = impulse;
    this.bikeDyn.suspVel = Math.max(this.bikeDyn.suspVel, 0.04);
    state.isAirborne = true;
    state.lastHopTime = state.elapsedTime;
    return true;
  }

  step(dt) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0.0, 0.1);
    if (safeDt <= 1e-7) {
      return this.getSnapshot();
    }

    state.elapsedTime += safeDt;
    this.cameraTrauma = Math.max(0.0, this.cameraTrauma - safeDt * 1.8);

    // 1. Throttle & Steering Inputs
    let throttleCmd = this.virtualInput.throttle;
    if (this.keys.forward || this.virtualInput.forward) throttleCmd = 1.0;
    else if (this.keys.backward || this.virtualInput.backward) throttleCmd = -1.0;

    let steerCmd = this.virtualInput.steer;
    if (this.keys.left || this.virtualInput.left) steerCmd -= 1.0;
    if (this.keys.right || this.virtualInput.right) steerCmd += 1.0;
    steerCmd = clamp(steerCmd, -1.0, 1.0);

    const isSprint = this.keys.sprint || this.virtualInput.sprint;
    const topSpeed = isSprint ? BIKE_CONSTANTS.sprintSpeedMps : BIKE_CONSTANTS.baseSpeedMps;
    let targetCoast = 1.0;

    if (throttleCmd > 0.02) {
      if (!isSprint && Math.abs(steerCmd) < 0.15 && this.speedMps >= topSpeed * 0.85) {
        this.cruiseClock += safeDt;
      } else {
        this.cruiseClock = 0.0;
      }
      // Subtle natural pedal-then-coast rhythm on flat straightaways while actively driving
      const inGlideRest = (this.cruiseClock % 4.6) >= 3.2;
      targetCoast = inGlideRest ? 0.0 : 1.0;
      const accel = isSprint ? 15.0 : 11.5;
      this.speedMps = Math.min(topSpeed, this.speedMps + throttleCmd * accel * safeDt);
    } else if (throttleCmd < -0.02) {
      this.cruiseClock = 0.0;
      targetCoast = this.speedMps > 0.25 ? 0.0 : 1.0;
      const decel = this.speedMps > 0.2 ? 17.5 : 4.5;
      this.speedMps = Math.max(BIKE_CONSTANTS.maxReverseMps, this.speedMps + throttleCmd * decel * safeDt);
    } else {
      this.cruiseClock = 0.0;
      targetCoast = 0.0; // Freewheel coasting when pedals are not driven
      this.speedMps *= Math.exp(-1.05 * safeDt);
      if (Math.abs(this.speedMps) < 0.025) this.speedMps = 0.0;
    }

    this.coastFactor = lerp(this.coastFactor, targetCoast, 1.0 - Math.exp(-10.0 * safeDt));

    const speedNorm = clamp(Math.abs(this.speedMps) / BIKE_CONSTANTS.sprintSpeedMps, 0.0, 1.0);
    const maxSteer = BIKE_CONSTANTS.maxSteerRad * (1.0 - 0.50 * speedNorm);
    const targetSteer = steerCmd * maxSteer;
    this.steerRad = lerp(this.steerRad, targetSteer, 1.0 - Math.exp(-12.0 * safeDt));

    // 2. Sub-step Bicycle Kinematics & Jump Physics on `y = 0` Empty White Ground
    const subH = safeDt / SUB_STEPS;
    const wb = BIKE_CONSTANTS.wheelbaseM;
    let totalDs = 0.0;

    for (let s = 0; s < SUB_STEPS; s++) {
      const yawRate = (this.speedMps / wb) * Math.tan(this.steerRad);
      this.headingYaw = wrapAngleSigned(this.headingYaw + yawRate * subH);

      const fwdX = Math.sin(this.headingYaw);
      const fwdZ = -Math.cos(this.headingYaw);
      this.x += fwdX * this.speedMps * subH;
      this.z += fwdZ * this.speedMps * subH;
      totalDs += Math.abs(this.speedMps) * subH;

      if (this.isAirborne) {
        this.jumpHeightM += this.verticalVelMps * subH;
        this.verticalVelMps -= BIKE_CONSTANTS.gravityMps2 * subH;
        if (this.jumpHeightM <= 0.0 && this.verticalVelMps <= 0.0) {
          const impact = Math.abs(this.verticalVelMps);
          this.jumpHeightM = 0.0;
          this.verticalVelMps = 0.0;
          this.isAirborne = false;
          if (impact > 1.5) {
            this.cameraTrauma = Math.max(this.cameraTrauma, clamp(impact * 0.045, 0.06, 0.25));
            this.bikeDyn.suspVel += 0.055;
          }
        }
      }
    }

    this.y = this.jumpHeightM;
    this.totalArcDistM += totalDs;

    // 3. Drivetrain & Corner Bank Spring
    const signedDs = this.speedMps >= 0 ? totalDs : -totalDs;
    const effCoast = this.speedMps >= 0 ? this.coastFactor : 1.0;
    const dWheel = signedDs / BIKE_CONSTANTS.wheelRadiusM;
    this.wheelRad += dWheel;
    this.crankRad += dWheel * (1.0 / GEAR_RATIO) * effCoast;
    this.chainDistM = this.crankRad * KIN_CONSTANTS.chainringRadiusM;

    const kappa = Math.tan(this.steerRad) / wb;
    const dynOut = stepBikeDynamicsSpring(this.bikeDyn, {
      kappa,
      speedMps: Math.abs(this.speedMps),
      dt: safeDt,
    });
    this.bankRad = dynOut.bankRad;

    return this.getSnapshot(dynOut.suspensionCompressionMm);
  }

  getSnapshot(suspensionCompressionMm = 0.0) {
    const fwdX = Math.sin(this.headingYaw);
    const fwdZ = -Math.cos(this.headingYaw);
    const rightX = Math.cos(this.headingYaw);
    const rightZ = Math.sin(this.headingYaw);
    const effCoast = this.speedMps >= 0 ? this.coastFactor : 1.0;
    const absSpeed = Math.abs(this.speedMps);

    const dtKin = solveDrivetrainKinematics({
      speedMps: absSpeed,
      ds: 0.0,
      prevWheelRad: this.wheelRad,
      prevCrankRad: this.crankRad,
      prevChainDistM: this.chainDistM,
      cadenceScale: clamp(absSpeed / 4.5, 0.4, 1.8),
      slopePitchDeg: 0.0,
    });

    const omegaCrank = dtKin.omegaCrank * effCoast;
    const cadenceRpm = (omegaCrank * 60.0) / TWO_PI;
    const isCoasting = effCoast < 0.25 && absSpeed > 0.25;

    state.playerX = this.x;
    state.playerY = this.y;
    state.playerZ = this.z;
    state.headingYaw = this.headingYaw;
    state.speedMps = this.speedMps;
    state.isAirborne = this.isAirborne;
    state.jumpHeightM = this.jumpHeightM;

    state.kinematics.wheelRad = this.wheelRad;
    state.kinematics.crankRad = this.crankRad;
    state.kinematics.omegaWheel = dtKin.omegaWheel;
    state.kinematics.omegaCrank = omegaCrank;
    state.kinematics.cadenceRpm = cadenceRpm;
    state.kinematics.steerDeg = this.steerRad * RAD_TO_DEG;
    state.kinematics.bankDeg = this.bankRad * RAD_TO_DEG;
    state.kinematics.slopePitchDeg = 0.0;
    state.kinematics.suspensionCompressionMm = suspensionCompressionMm;
    state.kinematics.chainSpeedMps = omegaCrank * KIN_CONSTANTS.chainringRadiusM;
    state.kinematics.pedalTorqueNm = isCoasting ? 0.0 : dtKin.pedalTorqueNm;
    state.kinematics.powerWatts = isCoasting ? 0.0 : dtKin.pedalTorqueNm * omegaCrank;
    state.kinematics.isCoasting = isCoasting;
    state.kinematics.coastFactor = effCoast;

    return {
      x: this.x,
      y: this.y,
      groundY: 0.0,
      centerY: this.y,
      z: this.z,
      headingYaw: this.headingYaw,
      threeRotationY: -this.headingYaw,
      forwardX: fwdX,
      forwardZ: fwdZ,
      rightX,
      rightZ,
      speedMps: this.speedMps,
      steerRad: this.steerRad,
      rigSteerRad: -this.steerRad,
      bankRad: this.bankRad,
      slopePitchRad: 0.0,
      wheelRad: this.wheelRad,
      rearWheelRad: this.wheelRad,
      frontWheelRad: this.wheelRad,
      crankRad: this.crankRad,
      omegaWheel: dtKin.omegaWheel,
      omegaCrank,
      cadenceRpm,
      pedalTorqueNm: state.kinematics.pedalTorqueNm,
      powerWatts: state.kinematics.powerWatts,
      coastFactor: effCoast,
      isCoasting,
      arcDistanceM: this.totalArcDistM,
      surfaceType: "asphalt",
      suspensionCompressionMm,
      isAirborne: this.isAirborne,
      jumpHeightM: this.jumpHeightM,
      verticalVelMps: this.verticalVelMps,
      cameraTrauma: this.cameraTrauma,
    };
  }
}

export { BikeDriveController as OpenWorldGameController };
