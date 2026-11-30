/**
 * contract.js — Shared Bicycle Physics, Rider Attachment & Camera State Contract.
 *
 * Coordinate & Heading Convention (Right-Handed Three.js Y-Up):
 *   - `-Z` = Forward (`forwardX = Math.sin(headingYaw)`, `forwardZ = -Math.cos(headingYaw)`)
 *   - `+Y` = Up (`y = 0.0` flat empty white ground plane)
 *   - `+X` = Right (unilateral drivetrain at `x = +0.068m`)
 */

export const DEFAULT_GBIKE_VARIANT = "priority_v9"; // "priority_v9" | "classic_v6"

export const GBIKE_COLORS = {
  frameRed: "#EA4335",
  forkBlue: "#4285F4",
  fenderRimYellow: "#FBBC05",
  rearFenderGreen: "#34A853",
  basketCharcoal: "#1E2229",
  chrome: "#E2E8F0",
  tireRubber: "#1F2328",
  whitewall: "#F4F1EA",
};

export const BIKE_CONSTANTS = {
  wheelRadiusM: 0.335,
  wheelbaseM: 1.085,
  crankRadiusM: 0.170,
  driveSideX: 0.068,
  chainringTeeth: 44,
  rearCogTeeth: 16,
  chainLinks: 98,
  baseSpeedMps: 9.0,
  sprintSpeedMps: 11.8,
  maxReverseMps: -2.2,
  maxSteerRad: 0.56,
  gravityMps2: 9.81,
  legL1: 0.395,
  legL2: 0.320,
  legL1M: 0.395,
  legL2M: 0.320,
  armL1M: 0.285,
  armL2M: 0.275,
  anklingAmpRad: 0.24,
};

export const CAMERA_MODES = ["chase", "orbit", "drivetrain", "overhead"];

export const DEMO_ACTIONS = Object.freeze({
  SET_CAMERA: "SET_CAMERA",
  TOGGLE_XRAY: "TOGGLE_XRAY",
  TOGGLE_GRID: "TOGGLE_GRID",
  TOGGLE_AUDIO: "TOGGLE_AUDIO",
  TRIGGER_RESET: "TRIGGER_RESET",
  RING_BELL: "RING_BELL",
  BUNNY_HOP: "BUNNY_HOP",
  SET_QUALITY: "SET_QUALITY",
  TICK_FRAME: "TICK_FRAME",
});

export const DEMO_EVENTS = Object.freeze({
  STATE_CHANGED: "demo:state-changed",
  CAMERA_CHANGED: "demo:camera-changed",
  XRAY_TOGGLED: "demo:xray-toggled",
  GRID_TOGGLED: "demo:grid-toggled",
  AUDIO_TOGGLED: "demo:audio-toggled",
  BELL_RUNG: "demo:bell-rung",
  BUNNY_HOPPED: "demo:bunny-hopped",
  QUALITY_CHANGED: "demo:quality-changed",
  STATS_UPDATED: "demo:stats-updated",
});

class DemoEventBus extends EventTarget {
  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

export const bus = new DemoEventBus();

export const state = {
  gameMode: "free_roam",
  cameraMode: "chase",
  xrayEnabled: false,
  showGrid: true,
  audioEnabled: false,
  qualityTier: "high",
  bikeVariant: DEFAULT_GBIKE_VARIANT,
  elapsedTime: 0.0,
  frameCount: 0,
  fps: 60.0,

  playerX: 0.0,
  playerY: 0.0,
  playerZ: 0.0,
  headingYaw: 0.0,
  speedMps: 0.0,
  isAirborne: false,
  jumpHeightM: 0.0,
  lastBellTime: -99.0,
  lastHopTime: -99.0,
  surfaceType: "asphalt",

  kinematics: {
    wheelRad: 0.0,
    crankRad: 0.0,
    omegaWheel: 0.0,
    omegaCrank: 0.0,
    cadenceRpm: 0.0,
    steerDeg: 0.0,
    bankDeg: 0.0,
    slopePitchDeg: 0.0,
    suspensionCompressionMm: 0.0,
    chainSpeedMps: 0.0,
    pedalTorqueNm: 0.0,
    powerWatts: 0.0,
    isCoasting: false,
    coastFactor: 1.0,
    leftKneeAngleDeg: 0.0,
    rightKneeAngleDeg: 0.0,
    ikSoleErrorM: 0.0,
    hipLocal: { x: 0, y: 0, z: 0 },
    rightKneeLocal: { x: 0, y: 0, z: 0 },
    rightAnkleLocal: { x: 0, y: 0, z: 0 },
    rightPedalLocal: { x: 0, y: 0, z: 0 },
  },
};

export function normalizeStateKey(raw) {
  return String(raw || "free_roam").trim().toLowerCase() || "free_roam";
}

export function parseInitialUrlFlags(searchStr) {
  const rawSearch =
    typeof searchStr === "string"
      ? searchStr
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  const params = new URLSearchParams(rawSearch || "");
  const camParam = (params.get("cam") || params.get("camera") || "").toLowerCase();
  const bikeParam = (params.get("bike") || params.get("gbike") || "").toLowerCase();
  const xrayParam = params.get("xray");
  const gridParam = params.get("grid");
  const audioParam = params.get("audio");

  return {
    cameraMode: CAMERA_MODES.includes(camParam) ? camParam : null,
    bikeVariant: bikeParam === "classic" || bikeParam === "classic_v6" ? "classic_v6" : DEFAULT_GBIKE_VARIANT,
    xrayEnabled: xrayParam === "1" || xrayParam === "true" ? true : xrayParam === "0" || xrayParam === "false" ? false : null,
    showGrid: gridParam === "0" || gridParam === "false" ? false : gridParam === "1" || gridParam === "true" ? true : null,
    audioEnabled: audioParam === "1" || audioParam === "true" ? true : audioParam === "0" || audioParam === "false" ? false : null,
    qualityTier: params.get("quality") || null,
  };
}

export function dispatchAction(actionType, payload = {}) {
  switch (actionType) {
    case DEMO_ACTIONS.SET_CAMERA: {
      const next = CAMERA_MODES.includes(payload.cameraMode) ? payload.cameraMode : "chase";
      if (state.cameraMode !== next) {
        state.cameraMode = next;
        bus.emit(DEMO_EVENTS.CAMERA_CHANGED, { cameraMode: next, source: payload.source || "user" });
      }
      break;
    }

    case DEMO_ACTIONS.TOGGLE_XRAY: {
      const next = typeof payload.enabled === "boolean" ? payload.enabled : !state.xrayEnabled;
      state.xrayEnabled = next;
      bus.emit(DEMO_EVENTS.XRAY_TOGGLED, { enabled: next, source: payload.source || "user" });
      break;
    }

    case DEMO_ACTIONS.TOGGLE_GRID: {
      const next = typeof payload.enabled === "boolean" ? payload.enabled : !state.showGrid;
      state.showGrid = next;
      bus.emit(DEMO_EVENTS.GRID_TOGGLED, { enabled: next, source: payload.source || "user" });
      break;
    }

    case DEMO_ACTIONS.TOGGLE_AUDIO: {
      const next = typeof payload.enabled === "boolean" ? payload.enabled : !state.audioEnabled;
      state.audioEnabled = next;
      bus.emit(DEMO_EVENTS.AUDIO_TOGGLED, { enabled: next, source: payload.source || "user" });
      break;
    }

    case DEMO_ACTIONS.RING_BELL: {
      state.lastBellTime = state.elapsedTime;
      bus.emit(DEMO_EVENTS.BELL_RUNG, { time: state.elapsedTime, source: payload.source || "user" });
      break;
    }

    case DEMO_ACTIONS.BUNNY_HOP: {
      state.lastHopTime = state.elapsedTime;
      bus.emit(DEMO_EVENTS.BUNNY_HOPPED, {
        time: state.elapsedTime,
        impulse: payload.impulse || 4.6,
        source: payload.source || "user",
      });
      break;
    }

    case DEMO_ACTIONS.TRIGGER_RESET: {
      state.elapsedTime = 0.0;
      state.frameCount = 0;
      state.playerX = 0.0;
      state.playerY = 0.0;
      state.playerZ = 0.0;
      state.headingYaw = 0.0;
      state.speedMps = 0.0;
      state.isAirborne = false;
      state.jumpHeightM = 0.0;
      bus.emit(DEMO_EVENTS.STATE_CHANGED, { reset: true, source: payload.source || "user" });
      break;
    }

    case DEMO_ACTIONS.SET_QUALITY: {
      const q = ["high", "medium", "low"].includes(payload.qualityTier) ? payload.qualityTier : "high";
      state.qualityTier = q;
      bus.emit(DEMO_EVENTS.QUALITY_CHANGED, { qualityTier: q });
      break;
    }

    case DEMO_ACTIONS.TICK_FRAME: {
      const dt = Number.isFinite(payload.dt) ? payload.dt : 0.0;
      if (dt > 0) state.elapsedTime += dt;
      state.frameCount += 1;
      if (Number.isFinite(payload.fps)) state.fps = payload.fps;
      bus.emit(DEMO_EVENTS.STATS_UPDATED, {
        elapsedTime: state.elapsedTime,
        frameCount: state.frameCount,
        fps: state.fps,
        kinematics: state.kinematics,
      });
      break;
    }

    default:
      break;
  }
}

export default {
  DEFAULT_GBIKE_VARIANT,
  GBIKE_COLORS,
  BIKE_CONSTANTS,
  CAMERA_MODES,
  DEMO_ACTIONS,
  DEMO_EVENTS,
  bus,
  state,
  dispatchAction,
  parseInitialUrlFlags,
  normalizeStateKey,
};
