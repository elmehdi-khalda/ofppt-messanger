/**
 * kin.js — Pure Closed-Form Mechanical & Biomechanical Bicycle Kinematics Engine.
 *
 * ZERO `three` imports (pure ES math on plain JS numbers/objects in SI units: m, rad, s, N*m, W).
 * Single source of truth driving BOTH the 3D bicycle & rider attachment rigs AND the 2D Pedal/IK diagram.
 */

export const CLIP5_PLANK_PITCH_M = 0.330776;

export function createMulberry32(seed = 0xdec0de42) {
  let a = (seed >>> 0) || 0xdec0de42;
  return function nextRandom() {
    let t = (a = (a + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const KIN_CONSTANTS = Object.freeze({
  wheelRadiusM: 0.335,
  tireSquishM: 0.001,
  axleHeightM: 0.334,
  wheelbaseM: 1.085,
  crankRadiusM: 0.170,
  chainPitchM: 0.0135,
  chainringTeeth: 44,
  rearCogTeeth: 16,
  gearRatio: 2.75,
  chainringRadiusM: (44 * 0.0135) / (2 * Math.PI),
  rearCogRadiusM: (16 * 0.0135) / (2 * Math.PI),
  chainLinks: 98,
  driveSideX: 0.068,
  pedalStanceX: 0.156,
  systemMassKg: 78.0,
  gravityMps2: 9.81,
  legL1M: 0.395,
  legL2M: 0.320,
  armL1M: 0.285,
  armL2M: 0.275,
  anklingAmpRad: 0.24,
  bbPos: Object.freeze({ x: 0.0, y: 0.285, z: 0.085 }),
  rearAxlePos: Object.freeze({ x: 0.0, y: 0.334, z: 0.5425 }),
});

const TWO_PI = Math.PI * 2.0;
const RAD_TO_DEG = 180.0 / Math.PI;

export function clamp(val, lo, hi) {
  if (!Number.isFinite(val)) return lo;
  return val < lo ? lo : val > hi ? hi : val;
}

export function wrapAnglePositive(rad) {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

export function getOpenWorldTerrainHeight(_x = 0, _z = 0) {
  return 0.0;
}

function toVec3(v) {
  if (Array.isArray(v)) {
    return { x: Number(v[0]) || 0, y: Number(v[1]) || 0, z: Number(v[2]) || 0 };
  }
  return { x: Number(v.x) || 0, y: Number(v.y) || 0, z: Number(v.z) || 0 };
}

function vecSub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vecAddScaled(a, b, s) {
  return { x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s };
}

function vecDot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function vecCross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vecLen(a) {
  return Math.hypot(a.x, a.y, a.z);
}

function vecNorm(a, fallback = { x: 1, y: 0, z: 0 }) {
  const l = vecLen(a);
  if (l < 1e-9) return { x: fallback.x, y: fallback.y, z: fallback.z };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

function rotateAroundAxis(v, k, theta) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const kv = vecCross(k, v);
  const kd = vecDot(k, v) * (1.0 - c);
  return {
    x: v.x * c + kv.x * s + k.x * kd,
    y: v.y * c + kv.y * s + k.y * kd,
    z: v.z * c + kv.z * s + k.z * kd,
  };
}

/**
 * Exact exterior bitangent + circular sprocket wrap geometry for the 44T:16T belt/chain loop.
 */
function buildChainLoopSpec() {
  const z1 = KIN_CONSTANTS.bbPos.z;
  const y1 = KIN_CONSTANTS.bbPos.y;
  const r1 = KIN_CONSTANTS.chainringRadiusM;

  const z2 = KIN_CONSTANTS.rearAxlePos.z;
  const y2 = KIN_CONSTANTS.rearAxlePos.y;
  const r2 = KIN_CONSTANTS.rearCogRadiusM;

  const dz = z2 - z1;
  const dy = y2 - y1;
  const centerDist = Math.hypot(dz, dy);
  const baseAngle = Math.atan2(dy, dz);
  const sinAlpha = clamp((r1 - r2) / centerDist, -0.99, 0.99);
  const alpha = Math.asin(sinAlpha);

  const phiTop = baseAngle + Math.PI * 0.5 - alpha;
  const phiBot = baseAngle - Math.PI * 0.5 + alpha;

  const topRearZ = z2 + r2 * Math.cos(phiTop);
  const topRearY = y2 + r2 * Math.sin(phiTop);
  const topFrontZ = z1 + r1 * Math.cos(phiTop);
  const topFrontY = y1 + r1 * Math.sin(phiTop);

  const botFrontZ = z1 + r1 * Math.cos(phiBot);
  const botFrontY = y1 + r1 * Math.sin(phiBot);
  const botRearZ = z2 + r2 * Math.cos(phiBot);
  const botRearY = y2 + r2 * Math.sin(phiBot);

  const topSpanLen = Math.hypot(topFrontZ - topRearZ, topFrontY - topRearY);
  const botSpanLen = Math.hypot(botRearZ - botFrontZ, botRearY - botFrontY);

  let frontArcSweep = phiBot - phiTop;
  while (frontArcSweep <= 0) frontArcSweep += TWO_PI;
  const frontArcLen = r1 * frontArcSweep;

  let rearArcSweep = phiTop - phiBot;
  while (rearArcSweep <= 0) rearArcSweep += TWO_PI;
  const rearArcLen = r2 * rearArcSweep;

  const totalLengthM = topSpanLen + frontArcLen + botSpanLen + rearArcLen;
  const linkPitchM = totalLengthM / KIN_CONSTANTS.chainLinks;

  return Object.freeze({
    z1,
    y1,
    r1,
    z2,
    y2,
    r2,
    phiTop,
    phiBot,
    topRearZ,
    topRearY,
    topFrontZ,
    topFrontY,
    botFrontZ,
    botFrontY,
    botRearZ,
    botRearY,
    topSpanLen,
    frontArcSweep,
    frontArcLen,
    botSpanLen,
    rearArcSweep,
    rearArcLen,
    totalLengthM,
    linkPitchM,
  });
}

export const CHAIN_LOOP_SPEC = buildChainLoopSpec();

export function getChainLinkPose(uNorm, driveSideX = KIN_CONSTANTS.driveSideX) {
  const C = CHAIN_LOOP_SPEC;
  const u = ((uNorm % 1.0) + 1.0) % 1.0;
  const s = u * C.totalLengthM;

  let z = 0;
  let y = 0;
  let tz = -1;
  let ty = 0;

  if (s < C.topSpanLen) {
    const f = s / C.topSpanLen;
    z = C.topRearZ + (C.topFrontZ - C.topRearZ) * f;
    y = C.topRearY + (C.topFrontY - C.topRearY) * f;
    tz = (C.topFrontZ - C.topRearZ) / C.topSpanLen;
    ty = (C.topFrontY - C.topRearY) / C.topSpanLen;
  } else if (s < C.topSpanLen + C.frontArcLen) {
    const f = (s - C.topSpanLen) / C.frontArcLen;
    const ang = C.phiTop + f * C.frontArcSweep;
    z = C.z1 + C.r1 * Math.cos(ang);
    y = C.y1 + C.r1 * Math.sin(ang);
    tz = -Math.sin(ang);
    ty = Math.cos(ang);
  } else if (s < C.topSpanLen + C.frontArcLen + C.botSpanLen) {
    const f = (s - C.topSpanLen - C.frontArcLen) / C.botSpanLen;
    z = C.botFrontZ + (C.botRearZ - C.botFrontZ) * f;
    y = C.botFrontY + (C.botRearY - C.botFrontY) * f;
    tz = (C.botRearZ - C.botFrontZ) / C.botSpanLen;
    ty = (C.botRearY - C.botFrontY) / C.botSpanLen;
  } else {
    const f = (s - C.topSpanLen - C.frontArcLen - C.botSpanLen) / C.rearArcLen;
    const ang = C.phiBot + f * C.rearArcSweep;
    z = C.z2 + C.r2 * Math.cos(ang);
    y = C.y2 + C.r2 * Math.sin(ang);
    tz = -Math.sin(ang);
    ty = Math.cos(ang);
  }

  return {
    x: driveSideX,
    y,
    z,
    tz,
    ty,
    tangentAngleZY: Math.atan2(ty, tz),
    totalLengthM: C.totalLengthM,
    linkPitchM: C.linkPitchM,
  };
}

/**
 * Two-lobe biomechanical pedal crank torque curve across 360° stroke (N*m).
 * Right crank arm is at TDC (+Y) at crankRad = 0 and maximum forward downstroke (-Z) at PI/2.
 */
export function computePedalTorqueNm(crankRad, cadenceScale = 1.0, slopePitchDeg = 0.0) {
  const safeCrank = Number.isFinite(crankRad) ? crankRad : 0.0;
  const cScale = clamp(Number.isFinite(cadenceScale) ? cadenceScale : 1.0, 0.35, 2.0);
  const phi0 = 0.16;
  const s = Math.sin(safeCrank - phi0);
  const tauBase = 4.4;
  const tauLobe = 21.6 * (s * s) * (0.55 + 0.45 * cScale * cScale);
  const tauAsym = 1.15 * Math.sin(2.0 * (safeCrank - phi0) - 0.35) * cScale;
  const slopeRad = clamp(Number.isFinite(slopePitchDeg) ? slopePitchDeg : 0.0, -18.0, 18.0) / RAD_TO_DEG;
  const tauGrade =
    KIN_CONSTANTS.systemMassKg *
    KIN_CONSTANTS.gravityMps2 *
    KIN_CONSTANTS.wheelRadiusM *
    KIN_CONSTANTS.gearRatio *
    Math.sin(slopeRad);
  const gradeFactor = tauGrade >= 0 ? 0.68 + 0.64 * (s * s) : 0.85;
  return Math.max(2.2, tauBase + tauLobe + tauAsym + tauGrade * gradeFactor);
}

/**
 * Closed-form 44T:16T (2.75:1) drivetrain, chain speed, crank torque & mechanical power solver.
 */
export function solveDrivetrainKinematics({
  speedMps = 0.0,
  ds = 0.0,
  prevWheelRad = 0.0,
  prevCrankRad = 0.0,
  prevChainDistM = 0.0,
  cadenceScale = 1.0,
  slopePitchDeg = 0.0,
} = {}) {
  const { wheelRadiusM, gearRatio, chainringRadiusM } = KIN_CONSTANTS;
  const v = Math.max(0.0, Number.isFinite(speedMps) ? speedMps : 0.0);
  const safeDs = Number.isFinite(ds) ? ds : 0.0;
  const safePrevWheel = Number.isFinite(prevWheelRad) ? prevWheelRad : 0.0;
  const safePrevCrank = Number.isFinite(prevCrankRad) ? prevCrankRad : 0.0;
  const safePrevChain = Number.isFinite(prevChainDistM) ? prevChainDistM : 0.0;

  const dWheelRad = safeDs / wheelRadiusM;
  const dCrankRad = dWheelRad / gearRatio;

  const wheelRad = safePrevWheel + dWheelRad;
  const crankRad = safePrevCrank + dCrankRad;

  const omegaWheel = v / wheelRadiusM;
  const omegaCrank = omegaWheel / gearRatio;

  const wheelRpm = (omegaWheel * 60.0) / TWO_PI;
  const cadenceRpm = (omegaCrank * 60.0) / TWO_PI;

  const chainSpeedMps = omegaCrank * chainringRadiusM;
  const dChainDistM = dCrankRad * chainringRadiusM;
  const chainDistM = safePrevChain + dChainDistM;

  const pedalTorqueNm = computePedalTorqueNm(crankRad, cadenceScale, slopePitchDeg);
  const powerWatts = Math.max(0.0, pedalTorqueNm * omegaCrank);

  return {
    gearRatio,
    wheelRad,
    crankRad,
    dWheelRad,
    dCrankRad,
    omegaWheel,
    omegaCrank,
    wheelRpm,
    cadenceRpm,
    chainSpeedMps,
    chainDistM,
    chainNormalizedOffset: ((chainDistM / CHAIN_LOOP_SPEC.totalLengthM) % 1.0 + 1.0) % 1.0,
    pedalTorqueNm,
    powerWatts,
  };
}

/**
 * Closed-Form `+alpha` 2-Bone IK Solver (Zero Three.js dependency).
 * Knees bend strictly FORWARD (`-Z`), elbows bend OUTWARD/DOWNWARD toward `bendHint`.
 */
export function solveTwoBoneAvianIK(root, target, l1, l2, bendHint = { x: 0, y: -0.46, z: -1 }) {
  const rootPos = toVec3(root);
  const rawTarget = toVec3(target);
  const hint = vecNorm(toVec3(bendHint), { x: 0, y: 0, z: -1 });

  const diff = vecSub(rawTarget, rootPos);
  const rawDist = vecLen(diff);

  const minReach = Math.abs(l1 - l2) + 1e-4;
  const maxReach = (l1 + l2) * 0.996;
  const clampedDist = clamp(rawDist, minReach, maxReach);
  const clamped = Math.abs(rawDist - clampedDist) > 1e-6;

  const dir = vecNorm(diff, { x: 0, y: -1, z: 0 });
  const endPos = vecAddScaled(rootPos, dir, clampedDist);

  const cosAlpha = clamp(
    (l1 * l1 + clampedDist * clampedDist - l2 * l2) / (2.0 * l1 * clampedDist),
    -1.0,
    1.0
  );
  const alpha = Math.acos(cosAlpha);

  let bendAxis = vecCross(dir, hint);
  if (vecLen(bendAxis) < 1e-6) {
    bendAxis = vecCross(dir, { x: 1, y: 0, z: 0 });
    if (vecLen(bendAxis) < 1e-6) {
      bendAxis = vecCross(dir, { x: 0, y: 0, z: -1 });
    }
  }
  bendAxis = vecNorm(bendAxis);

  const upperDir = vecNorm(rotateAroundAxis(dir, bendAxis, +alpha));
  const jointPos = vecAddScaled(rootPos, upperDir, l1);

  const lowerVec = vecSub(endPos, jointPos);
  const lowerLen = vecLen(lowerVec);
  const lowerDir = vecNorm(lowerVec, dir);

  const cosInterior = clamp(vecDot({ x: -upperDir.x, y: -upperDir.y, z: -upperDir.z }, lowerDir), -1.0, 1.0);
  const kneeAngleDeg = Math.acos(cosInterior) * RAD_TO_DEG;

  const errUpper = Math.abs(vecLen(vecSub(jointPos, rootPos)) - l1);
  const errLower = Math.abs(lowerLen - l2);
  const errTarget = vecLen(vecSub(endPos, rawTarget));

  return {
    rootPos,
    jointPos,
    midPos: jointPos,
    endPos,
    upperDir,
    lowerDir,
    upperLen: l1,
    lowerLen,
    rawDist,
    clampedDist,
    reachRatio: rawDist / (l1 + l2),
    kneeAngleDeg,
    interiorAngleDeg: kneeAngleDeg,
    jointGapErrorM: Math.max(errUpper, errLower),
    targetErrorM: errTarget,
    clamped,
  };
}

export function createBikeDynamicsState() {
  return {
    bankRad: 0.0,
    bankVel: 0.0,
    steerRad: 0.0,
    steerVel: 0.0,
    prevKappa: 0.0,
    suspM: 0.0,
    suspVel: 0.0,
  };
}

/**
 * 2nd-order critically damped counter-steer, centripetal turn-bank & tire/saddle suspension spring.
 */
export function stepBikeDynamicsSpring(
  dynState,
  {
    kappa = 0.0,
    speedMps = 0.0,
    dt = 1 / 60,
  } = {}
) {
  const safeKappa = Number.isFinite(kappa) ? kappa : 0.0;
  const safeSpeed = Number.isFinite(speedMps) ? speedMps : 0.0;

  dynState.bankRad = Number.isFinite(dynState.bankRad) ? dynState.bankRad : 0.0;
  dynState.bankVel = Number.isFinite(dynState.bankVel) ? dynState.bankVel : 0.0;
  dynState.steerRad = Number.isFinite(dynState.steerRad) ? dynState.steerRad : 0.0;
  dynState.steerVel = Number.isFinite(dynState.steerVel) ? dynState.steerVel : 0.0;
  dynState.prevKappa = Number.isFinite(dynState.prevKappa) ? dynState.prevKappa : safeKappa;
  dynState.suspM = Number.isFinite(dynState.suspM) ? dynState.suspM : 0.0;
  dynState.suspVel = Number.isFinite(dynState.suspVel) ? dynState.suspVel : 0.0;

  const h = clamp(dt, 0.0, 0.05);
  if (h <= 1e-7) {
    return {
      bankRad: dynState.bankRad,
      steerRad: dynState.steerRad,
      suspensionCompressionMm: clamp(dynState.suspM * 1000.0, 0.0, 8.0),
    };
  }

  const maxBank = 19.5 / RAD_TO_DEG;
  const maxSteer = 26.0 / RAD_TO_DEG;
  const targetBank = clamp(
    Math.atan((safeSpeed * safeSpeed * safeKappa) / KIN_CONSTANTS.gravityMps2),
    -maxBank,
    maxBank
  );
  const dKappaDt = clamp((safeKappa - dynState.prevKappa) / Math.max(h, 1 / 120), -2.5, 2.5);
  dynState.prevKappa = safeKappa;

  const kinematicSteer = Math.atan(
    (KIN_CONSTANTS.wheelbaseM * safeKappa) / Math.max(0.5, Math.cos(targetBank))
  );
  const targetSteer = clamp(kinematicSteer - 0.12 * dKappaDt, -maxSteer, maxSteer);

  const subSteps = 2;
  const subDt = h / subSteps;
  const wnBank = 11.5;
  const zetaBank = 0.92;
  const wnSusp = 28.0;
  const zetaSusp = 0.56;

  for (let i = 0; i < subSteps; i++) {
    const aBank =
      wnBank * wnBank * (targetBank - dynState.bankRad) -
      2.0 * zetaBank * wnBank * dynState.bankVel;
    dynState.bankVel += aBank * subDt;
    dynState.bankRad = clamp(dynState.bankRad + dynState.bankVel * subDt, -maxBank, maxBank);

    const aSteer =
      wnBank * wnBank * (targetSteer - dynState.steerRad) -
      2.0 * zetaBank * wnBank * dynState.steerVel;
    dynState.steerVel += aSteer * subDt;
    dynState.steerRad = clamp(dynState.steerRad + dynState.steerVel * subDt, -maxSteer, maxSteer);

    const aSusp =
      wnSusp * wnSusp * (0.0 - dynState.suspM) -
      2.0 * zetaSusp * wnSusp * dynState.suspVel;
    dynState.suspVel += aSusp * subDt;
    dynState.suspM = clamp(dynState.suspM + dynState.suspVel * subDt, 0.0, 0.008);
  }

  return {
    bankRad: dynState.bankRad,
    steerRad: dynState.steerRad,
    suspensionCompressionMm: clamp(dynState.suspM * 1000.0, 0.0, 8.0),
  };
}
