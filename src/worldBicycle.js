// Priority Campus GBike builder & drivetrain/steering kinematics for Messenger
// Uses App3D's Three.js primitives + baseMaterial cel shader so it matches world lighting & outlines seamlessly.

import {
  KIN_CONSTANTS,
  CHAIN_LOOP_SPEC,
  getChainLinkPose,
  solveDrivetrainKinematics,
  stepBikeDynamicsSpring,
  createBikeDynamicsState,
} from "../byciclee/bycicle/rig/kin.js";

export { solveDrivetrainKinematics, stepBikeDynamicsSpring, createBikeDynamicsState };

export const BIKE_SCALE = 1.06;
export const BIKE_WHEEL_RADIUS = KIN_CONSTANTS.wheelRadiusM * BIKE_SCALE; // ~0.355m
export const BIKE_WHEELBASE = KIN_CONSTANTS.wheelbaseM * BIKE_SCALE; // ~1.150m

const COLORS = Object.freeze({
  blueTire: "#2B74D8",
  greenFender: "#2E9E4B",
  yellowFrame: "#F7B018",
  redPaint: "#DF3C30",
  redSaddle: "#D4382D",
  blueGrip: "#267AE0",
  silver: "#DFE4EA",
  chrome: "#EDF1F5",
  matteBlack: "#2D353E",
  darkAlloy: "#434D59",
  reflectorWhite: "#F5F2EC",
  reflectorRuby: "#E03B34",
  reflectorAmber: "#F5A623",
});

const BIKE_TRIPLANAR_GLSL = `
vec4 sampleBikeTriplanar(sampler2D tex, vec3 nrm, vec3 pos, float scale) {
  vec3 bf = max(abs(nrm), vec3(0.0001));
  bf /= (bf.x + bf.y + bf.z);
  vec4 cx = texture2D(tex, pos.yz * scale) * bf.x;
  vec4 cy = texture2D(tex, pos.zx * scale) * bf.y;
  vec4 cz = texture2D(tex, pos.xy * scale) * bf.z;
  return cx + cy + cz;
}
`;

function createCelDecalMaterial(deps, mapTexture, { outline = 1.0, doubleSided = false } = {}) {
  const { baseMaterial, DoubleSide, FrontSide } = deps;
  const mat = new baseMaterial({ isGive: true });
  mat.name = "cel-bike-decal";
  mat.side = doubleSided ? DoubleSide : FrontSide;
  if (FrontSide !== undefined) mat.shadowSide = FrontSide;
  mat.uniforms.tDecal = { value: mapTexture };
  mat.uniforms.uOutlineFactor = { value: outline };
  mat.defines.HARD_CUT_SHADOW = true;

  mat.vertexShader = mat.vertexShader
    .replace(
      "attribute float surfaceId;",
      "attribute float surfaceId;\nvarying vec3 vBikeLocalPos;\nvarying vec3 vBikeLocalNorm;",
    )
    .replace(
      "vSurfaceId = surfaceId;",
      "vSurfaceId = surfaceId;\nvBikeLocalPos = position;\nvBikeLocalNorm = normal;",
    );

  mat.fragmentShader = mat.fragmentShader
    .replace(
      "flat varying float vSurfaceId;",
      `flat varying float vSurfaceId;\nvarying vec3 vBikeLocalPos;\nvarying vec3 vBikeLocalNorm;\nuniform sampler2D tDecal;\nuniform float uOutlineFactor;\n${BIKE_TRIPLANAR_GLSL}`,
    )
    .replaceAll(
      "baseColor = texture2D(tColors, vUv).rgb;",
      "baseColor = texture2D(tDecal, vUv).rgb;\n                vec4 decalNoise = sampleBikeTriplanar(tNoise, vBikeLocalNorm, vBikeLocalPos, 3.2);\n                vec3 decalHsv = rgb2hsv(baseColor);\n                decalHsv.b = clamp(decalHsv.b + (decalNoise.r - 0.5) * 0.04, 0.05, 1.0);\n                baseColor = hsv2rgb(decalHsv);",
    )
    .replace(
      "gInfo = vec4(1.0 - (0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5), encodeNormalSpheremap(geometryNormal), outlineContribution);",
      "float bikeOutlineNoise = sinenoise1(vBikeLocalPos * 10.5 + vec3(3.324, 34.2, 56.343) * surfaceId) * 0.5 + 0.5;\n        float bikeOutlineMask = mix(0.45, 1.0, step(0.22, bikeOutlineNoise));\n        gInfo = vec4(1.0 - (0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5), encodeNormalSpheremap(geometryNormal), outlineContribution * uOutlineFactor * bikeOutlineMask);",
    );

  mat.needsUpdate = true;
  return mat;
}

function createGoogleSleeveTexture(deps) {
  const { Texture, SRGBColorSpace } = deps;
  if (typeof document === "undefined" || !Texture) return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 512, 0, 0);
  grad.addColorStop(0.0, "#F7B018");
  grad.addColorStop(0.16, "#F7B018");
  grad.addColorStop(0.35, "#F7F4EC");
  grad.addColorStop(0.65, "#F7F4EC");
  grad.addColorStop(0.84, "#F7B018");
  grad.addColorStop(1.0, "#F7B018");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const drawWordmark = (uCenter, flipDir) => {
    ctx.save();
    ctx.translate(uCenter * 512, 256);
    ctx.rotate(flipDir > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    ctx.font = '700 54px "Google Sans", "Product Sans", system-ui, sans-serif';
    ctx.textBaseline = "middle";
    const letters = [
      ["G", "#4285F4"],
      ["o", "#EA4335"],
      ["o", "#FBBC05"],
      ["g", "#4285F4"],
      ["l", "#34A853"],
      ["e", "#EA4335"],
    ];
    let totalW = 0;
    const widths = letters.map(([ch]) => {
      const w = ctx.measureText(ch).width;
      totalW += w;
      return w;
    });
    let x = -totalW * 0.5;
    letters.forEach(([ch, col], idx) => {
      ctx.fillStyle = col;
      ctx.fillText(ch, x, 0);
      x += widths[idx];
    });
    ctx.restore();
  };
  drawWordmark(0.72, +1);
  drawWordmark(0.28, -1);

  const tex = new Texture(c);
  if (SRGBColorSpace) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

class BikeGeoBuilder {
  constructor(deps) {
    this.BufferGeometry = deps.BufferGeometry;
    this.BufferAttribute = deps.BufferAttribute;
    this.Color = deps.Color;
    this.Vector3 = deps.Vector3;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.surfaceIds = [];
    this.indices = [];
    this.vertCount = 0;
    this._tmpColor = new deps.Color();
    this._v0 = new deps.Vector3();
    this._v1 = new deps.Vector3();
    this._v2 = new deps.Vector3();
    this._e1 = new deps.Vector3();
    this._e2 = new deps.Vector3();
    this._n = new deps.Vector3();
  }

  _pushVert(p, n, u, v, col, surfId) {
    const idx = this.vertCount++;
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(u, v);
    this.colors.push(col.r, col.g, col.b);
    this.surfaceIds.push(surfId);
    return idx;
  }

  addTriangle(p0, p1, p2, hex, surfId = 0.25) {
    this._tmpColor.set(hex);
    this._v0.fromArray(p0);
    this._v1.fromArray(p1);
    this._v2.fromArray(p2);
    this._e1.subVectors(this._v1, this._v0);
    this._e2.subVectors(this._v2, this._v0);
    this._n.crossVectors(this._e1, this._e2).normalize();
    if (this._n.lengthSq() < 1e-8) this._n.set(0, 1, 0);
    const nArr = [this._n.x, this._n.y, this._n.z];
    const i0 = this._pushVert(p0, nArr, 0, 0, this._tmpColor, surfId);
    const i1 = this._pushVert(p1, nArr, 1, 0, this._tmpColor, surfId);
    const i2 = this._pushVert(p2, nArr, 0, 1, this._tmpColor, surfId);
    this.indices.push(i0, i1, i2);
  }

  addQuad(p0, p1, p2, p3, hex, surfId = 0.25) {
    this.addTriangle(p0, p1, p2, hex, surfId);
    this.addTriangle(p0, p2, p3, hex, surfId);
  }

  addTransformedBox(cx, cy, cz, sx, sy, sz, hex, surfId = 0.35, rotX = 0, rotY = 0, rotZ = 0) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const cxCos = Math.cos(rotX), cxSin = Math.sin(rotX);
    const cyCos = Math.cos(rotY), cySin = Math.sin(rotY);
    const czCos = Math.cos(rotZ), czSin = Math.sin(rotZ);

    const xf = (lx, ly, lz) => {
      // Z -> X -> Y Euler transform
      const x1 = lx * czCos - ly * czSin;
      const y1 = lx * czSin + ly * czCos;
      const z1 = lz;
      const y2 = y1 * cxCos - z1 * cxSin;
      const z2 = y1 * cxSin + z1 * cxCos;
      const x3 = x1 * cyCos + z2 * cySin;
      const z3 = -x1 * cySin + z2 * cyCos;
      return [cx + x3, cy + y2, cz + z3];
    };

    const v = [
      xf(-hx, -hy, -hz),
      xf(+hx, -hy, -hz),
      xf(+hx, +hy, -hz),
      xf(-hx, +hy, -hz),
      xf(-hx, -hy, +hz),
      xf(+hx, -hy, +hz),
      xf(+hx, +hy, +hz),
      xf(-hx, +hy, +hz),
    ];
    this.addQuad(v[4], v[5], v[6], v[7], hex, surfId);
    this.addQuad(v[1], v[0], v[3], v[2], hex, surfId);
    this.addQuad(v[5], v[1], v[2], v[6], hex, surfId);
    this.addQuad(v[0], v[4], v[7], v[3], hex, surfId);
    this.addQuad(v[3], v[2], v[6], v[7], hex, surfId);
    this.addQuad(v[0], v[1], v[5], v[4], hex, surfId);
  }

  addCylinder(pStart, pEnd, rStart, rEnd, hex, radialSegs = 12, surfId = 0.4, capEnds = true) {
    const dir = new this.Vector3(pEnd[0] - pStart[0], pEnd[1] - pStart[1], pEnd[2] - pStart[2]);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.divideScalar(len);
    const ref = Math.abs(dir.y) < 0.9 ? new this.Vector3(0, 1, 0) : new this.Vector3(1, 0, 0);
    const side1 = new this.Vector3().crossVectors(dir, ref).normalize();
    const side2 = new this.Vector3().crossVectors(dir, side1).normalize();

    this._tmpColor.set(hex);
    const base = this.vertCount;
    for (let i = 0; i <= radialSegs; i++) {
      const ang = (i / radialSegs) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const nx = cs * side1.x + sn * side2.x;
      const ny = cs * side1.y + sn * side2.y;
      const nz = cs * side1.z + sn * side2.z;
      const nArr = [nx, ny, nz];
      this._pushVert(
        [pStart[0] + nx * rStart, pStart[1] + ny * rStart, pStart[2] + nz * rStart],
        nArr,
        i / radialSegs,
        0,
        this._tmpColor,
        surfId,
      );
      this._pushVert(
        [pEnd[0] + nx * rEnd, pEnd[1] + ny * rEnd, pEnd[2] + nz * rEnd],
        nArr,
        i / radialSegs,
        1,
        this._tmpColor,
        surfId,
      );
    }
    for (let i = 0; i < radialSegs; i++) {
      const a = base + i * 2;
      const b = a + 1;
      const c = base + (i + 1) * 2;
      const d = c + 1;
      this.indices.push(a, c, d, a, d, b);
    }
    if (capEnds) {
      const nStart = [-dir.x, -dir.y, -dir.z];
      const nEnd = [dir.x, dir.y, dir.z];
      const cStart = this._pushVert(pStart, nStart, 0.5, 0.5, this._tmpColor, surfId);
      const cEnd = this._pushVert(pEnd, nEnd, 0.5, 0.5, this._tmpColor, surfId);
      for (let i = 0; i < radialSegs; i++) {
        const ang0 = (i / radialSegs) * Math.PI * 2;
        const ang1 = ((i + 1) / radialSegs) * Math.PI * 2;
        const p0s = [
          pStart[0] + (Math.cos(ang0) * side1.x + Math.sin(ang0) * side2.x) * rStart,
          pStart[1] + (Math.cos(ang0) * side1.y + Math.sin(ang0) * side2.y) * rStart,
          pStart[2] + (Math.cos(ang0) * side1.z + Math.sin(ang0) * side2.z) * rStart,
        ];
        const p1s = [
          pStart[0] + (Math.cos(ang1) * side1.x + Math.sin(ang1) * side2.x) * rStart,
          pStart[1] + (Math.cos(ang1) * side1.y + Math.sin(ang1) * side2.y) * rStart,
          pStart[2] + (Math.cos(ang1) * side1.z + Math.sin(ang1) * side2.z) * rStart,
        ];
        const s0 = this._pushVert(p0s, nStart, 0, 0, this._tmpColor, surfId);
        const s1 = this._pushVert(p1s, nStart, 1, 0, this._tmpColor, surfId);
        this.indices.push(cStart, s1, s0);

        const p0e = [
          pEnd[0] + (Math.cos(ang0) * side1.x + Math.sin(ang0) * side2.x) * rEnd,
          pEnd[1] + (Math.cos(ang0) * side1.y + Math.sin(ang0) * side2.y) * rEnd,
          pEnd[2] + (Math.cos(ang0) * side1.z + Math.sin(ang0) * side2.z) * rEnd,
        ];
        const p1e = [
          pEnd[0] + (Math.cos(ang1) * side1.x + Math.sin(ang1) * side2.x) * rEnd,
          pEnd[1] + (Math.cos(ang1) * side1.y + Math.sin(ang1) * side2.y) * rEnd,
          pEnd[2] + (Math.cos(ang1) * side1.z + Math.sin(ang1) * side2.z) * rEnd,
        ];
        const e0 = this._pushVert(p0e, nEnd, 0, 1, this._tmpColor, surfId);
        const e1 = this._pushVert(p1e, nEnd, 1, 1, this._tmpColor, surfId);
        this.indices.push(cEnd, e0, e1);
      }
    }
  }

  addTube(points, radius, tubularSegs, radialSegs, hex, closed = false, surfId = 0.45) {
    if (!points || points.length < 2) return;
    // Sample smooth Catmull-Rom spline points
    const pts = points.map((p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]));
    const sampleSpline = (u) => {
      const n = pts.length;
      const maxSeg = closed ? n : n - 1;
      const tScaled = Math.max(0, Math.min(maxSeg - 1e-6, u * maxSeg));
      const idx = Math.floor(tScaled);
      const t = tScaled - idx;
      const getP = (k) => {
        if (closed) return pts[((k % n) + n) % n];
        return pts[Math.max(0, Math.min(n - 1, k))];
      };
      const p0 = getP(idx - 1);
      const p1 = getP(idx);
      const p2 = getP(idx + 1);
      const p3 = getP(idx + 2);
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a, b, c, d) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2])];
    };

    const centers = [];
    for (let i = 0; i <= tubularSegs; i++) {
      const u = closed && i === tubularSegs ? 0 : i / tubularSegs;
      centers.push(sampleSpline(u));
    }

    const tangents = [];
    for (let i = 0; i <= tubularSegs; i++) {
      const prev = centers[i === 0 ? (closed ? tubularSegs - 1 : 0) : i - 1];
      const next = centers[i === tubularSegs ? (closed ? 1 : tubularSegs) : i + 1];
      const tx = next[0] - prev[0];
      const ty = next[1] - prev[1];
      const tz = next[2] - prev[2];
      const l = Math.hypot(tx, ty, tz) || 1;
      tangents.push([tx / l, ty / l, tz / l]);
    }

    // Parallel-transport frame for twist-free smooth tubes
    const t0 = tangents[0];
    const ref = Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let nX = t0[1] * ref[2] - t0[2] * ref[1];
    let nY = t0[2] * ref[0] - t0[0] * ref[2];
    let nZ = t0[0] * ref[1] - t0[1] * ref[0];
    let nLen = Math.hypot(nX, nY, nZ) || 1;
    nX /= nLen; nY /= nLen; nZ /= nLen;

    this._tmpColor.set(hex);
    const base = this.vertCount;
    for (let i = 0; i <= tubularSegs; i++) {
      const c = centers[i];
      const tg = tangents[i];
      // Re-orthogonalize normal against current tangent
      const dot = nX * tg[0] + nY * tg[1] + nZ * tg[2];
      nX -= tg[0] * dot; nY -= tg[1] * dot; nZ -= tg[2] * dot;
      nLen = Math.hypot(nX, nY, nZ) || 1;
      nX /= nLen; nY /= nLen; nZ /= nLen;
      // Binormal = tangent x normal
      const bX = tg[1] * nZ - tg[2] * nY;
      const bY = tg[2] * nX - tg[0] * nZ;
      const bZ = tg[0] * nY - tg[1] * nX;

      for (let j = 0; j <= radialSegs; j++) {
        const phi = (j / radialSegs) * Math.PI * 2;
        const cs = Math.cos(phi);
        const sn = Math.sin(phi);
        const rx = cs * nX + sn * bX;
        const ry = cs * nY + sn * bY;
        const rz = cs * nZ + sn * bZ;
        this._pushVert(
          [c[0] + rx * radius, c[1] + ry * radius, c[2] + rz * radius],
          [rx, ry, rz],
          i / tubularSegs,
          j / radialSegs,
          this._tmpColor,
          surfId,
        );
      }
    }

    const ringStride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = base + i * ringStride + j;
        const b = a + ringStride;
        const c = b + 1;
        const d = a + 1;
        this.indices.push(a, b, d, b, c, d);
      }
    }
  }

  addTorusYZ(cx, cy, cz, majorR, minorR, radialSegs, tubularSegs, hex, surfId = 0.35) {
    // Torus in YZ plane (wheel / rim axis along X)
    this._tmpColor.set(hex);
    const base = this.vertCount;
    for (let i = 0; i <= tubularSegs; i++) {
      const u = (i / tubularSegs) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      for (let j = 0; j <= radialSegs; j++) {
        const v = (j / radialSegs) * Math.PI * 2;
        const cv = Math.cos(v);
        const sv = Math.sin(v);
        const x = minorR * sv;
        const r = majorR + minorR * cv;
        const y = r * su;
        const z = r * cu;
        this._pushVert(
          [cx + x, cy + y, cz + z],
          [sv, cv * su, cv * cu],
          i / tubularSegs,
          j / radialSegs,
          this._tmpColor,
          surfId,
        );
      }
    }
    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = base + i * stride + j;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        this.indices.push(a, d, b, b, d, c);
      }
    }
  }

  addUChannelFender(cx, cy, cz, { rMid = 0.350, halfW = 0.0325, wallThick = 0.004, lipDrop = 0.014, thetaStart = -1.34, thetaEnd = 1.06, arcSegs = 28 }, hex, surfId = 0.55) {
    const baseProfile = [];
    for (let k = 0; k <= 8; k++) {
      const s = (k / 8) * 2 - 1;
      baseProfile.push([s * halfW, 0.002 - s * s * lipDrop]);
    }
    for (let k = 6; k >= 0; k--) {
      const s = ((k / 6) * 2 - 1) * 0.9;
      baseProfile.push([s * halfW, 0.002 - s * s * lipDrop - wallThick]);
    }
    baseProfile.push([baseProfile[0][0], baseProfile[0][1]]);

    const m = baseProfile.length;
    this._tmpColor.set(hex);
    const base = this.vertCount;
    for (let i = 0; i <= arcSegs; i++) {
      const u = i / arcSegs;
      const theta = thetaStart + (thetaEnd - thetaStart) * u;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const endDist = Math.min(u, 1 - u);
      const widthScale = endDist < 0.09 ? 0.76 + 0.24 * Math.sin((endDist / 0.09) * Math.PI * 0.5) : 1.0;
      for (let j = 0; j < m; j++) {
        const [bx, bdr] = baseProfile[j];
        const x = bx * widthScale;
        const r = rMid + bdr;
        const isInner = j > 8 && j < m - 1;
        const sgn = isInner ? -1 : 1;
        this._pushVert(
          [cx + x, cy + cosT * r, cz + sinT * r],
          [bx * 0.35 * sgn, cosT * sgn, sinT * sgn],
          j / (m - 1),
          u,
          this._tmpColor,
          surfId,
        );
      }
    }
    for (let i = 0; i < arcSegs; i++) {
      for (let j = 0; j < m - 1; j++) {
        const a = base + i * m + j;
        const b = a + 1;
        const c = base + (i + 1) * m + j;
        const d = c + 1;
        this.indices.push(a, c, b, b, c, d);
      }
    }
  }

  addEllipsoid(cx, cy, cz, rx, ry, rz, widthSegs, heightSegs, hex, surfId = 0.65) {
    this._tmpColor.set(hex);
    const base = this.vertCount;
    for (let iy = 0; iy <= heightSegs; iy++) {
      const v = iy / heightSegs;
      const phi = v * Math.PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let ix = 0; ix <= widthSegs; ix++) {
        const u = ix / widthSegs;
        const th = u * Math.PI * 2;
        const ct = Math.cos(th);
        const st = Math.sin(th);
        const nx = sp * ct;
        const ny = cp;
        const nz = sp * st;
        const nLen = Math.hypot(nx / rx, ny / ry, nz / rz) || 1;
        this._pushVert(
          [cx + nx * rx, cy + ny * ry, cz + nz * rz],
          [(nx / rx) / nLen, (ny / ry) / nLen, (nz / rz) / nLen],
          u,
          v,
          this._tmpColor,
          surfId,
        );
      }
    }
    const stride = widthSegs + 1;
    for (let iy = 0; iy < heightSegs; iy++) {
      for (let ix = 0; ix < widthSegs; ix++) {
        const a = base + iy * stride + ix;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        this.indices.push(a, b, d, b, c, d);
      }
    }
  }

  addSprocketDisc(cx, cy, cz, teeth, pitchR, thickness, hex, surfId = 0.72) {
    // 2D toothed sprocket profile extruded along X
    const steps = teeth * 4;
    const outerPts = [];
    const innerR = Math.max(0.015, pitchR - 0.016);
    const rootR = pitchR - 0.0024;
    const tipR = pitchR + 0.0024;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const phase = i % 4;
      const r = phase === 1 || phase === 2 ? tipR : rootR;
      outerPts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const hx = thickness * 0.5;
    this._tmpColor.set(hex);
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      const a0 = (i / steps) * Math.PI * 2;
      const a1 = (j / steps) * Math.PI * 2;
      const o0 = outerPts[i];
      const o1 = outerPts[j];
      const in0 = [Math.cos(a0) * innerR, Math.sin(a0) * innerR];
      const in1 = [Math.cos(a1) * innerR, Math.sin(a1) * innerR];
      // Left & right ring faces (in YZ plane)
      this.addQuad(
        [cx + hx, cy + in0[1], cz + in0[0]],
        [cx + hx, cy + o0[1], cz + o0[0]],
        [cx + hx, cy + o1[1], cz + o1[0]],
        [cx + hx, cy + in1[1], cz + in1[0]],
        hex,
        surfId,
      );
      this.addQuad(
        [cx - hx, cy + in1[1], cz + in1[0]],
        [cx - hx, cy + o1[1], cz + o1[0]],
        [cx - hx, cy + o0[1], cz + o0[0]],
        [cx - hx, cy + in0[1], cz + in0[0]],
        hex,
        surfId,
      );
      // Outer rim face
      this.addQuad(
        [cx - hx, cy + o0[1], cz + o0[0]],
        [cx - hx, cy + o1[1], cz + o1[0]],
        [cx + hx, cy + o1[1], cz + o1[0]],
        [cx + hx, cy + o0[1], cz + o0[0]],
        hex,
        surfId,
      );
    }
  }

  addChainguard(cx, cy, cz, hex, surfId = 0.62) {
    // Seamless Google Yellow hockey-stick chainguard swept in YZ along X
    const profile = [];
    const rFront = 0.108;
    const arcSteps = 18;
    const aStart = -Math.PI * 0.96;
    const aEnd = Math.PI * 0.5;
    for (let i = 0; i <= arcSteps; i++) {
      const a = aStart + ((aEnd - aStart) * i) / arcSteps;
      profile.push([Math.cos(a) * rFront, Math.sin(a) * rFront]);
    }
    profile.push([0.416, 0.096], [0.425, 0.082], [0.416, 0.068], [0.107, 0.012]);

    const hx = 0.008;
    const n = profile.length;
    const holeR = 0.028;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const p0 = profile[i];
      const p1 = profile[j];
      const l0 = Math.hypot(p0[0], p0[1]) || 1;
      const l1 = Math.hypot(p1[0], p1[1]) || 1;
      const q0 = [(p0[0] / l0) * holeR, (p0[1] / l0) * holeR];
      const q1 = [(p1[0] / l1) * holeR, (p1[1] / l1) * holeR];
      // Outer side (+X)
      this.addQuad(
        [cx + hx, cy + q0[1], cz + q0[0]],
        [cx + hx, cy + p0[1], cz + p0[0]],
        [cx + hx, cy + p1[1], cz + p1[0]],
        [cx + hx, cy + q1[1], cz + q1[0]],
        hex,
        surfId,
      );
      // Inner side (-X)
      this.addQuad(
        [cx - hx, cy + q1[1], cz + q1[0]],
        [cx - hx, cy + p1[1], cz + p1[0]],
        [cx - hx, cy + p0[1], cz + p0[0]],
        [cx - hx, cy + q0[1], cz + q0[0]],
        hex,
        surfId,
      );
      // Edge thickness
      this.addQuad(
        [cx - hx, cy + p0[1], cz + p0[0]],
        [cx - hx, cy + p1[1], cz + p1[0]],
        [cx + hx, cy + p1[1], cz + p1[0]],
        [cx + hx, cy + p0[1], cz + p0[0]],
        hex,
        surfId,
      );
    }
  }

  build() {
    const geom = new this.BufferGeometry();
    geom.setAttribute("position", new this.BufferAttribute(new Float32Array(this.positions), 3));
    geom.setAttribute("normal", new this.BufferAttribute(new Float32Array(this.normals), 3));
    geom.setAttribute("uv", new this.BufferAttribute(new Float32Array(this.uvs), 2));
    geom.setAttribute("aColor", new this.BufferAttribute(new Float32Array(this.colors), 3));
    geom.setAttribute("surfaceId", new this.BufferAttribute(new Float32Array(this.surfaceIds), 1));
    const IndexCtor = this.vertCount > 65535 ? Uint32Array : Uint16Array;
    geom.setIndex(new this.BufferAttribute(new IndexCtor(this.indices), 1));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }
}

function addWheelParts(builder, includeRearCog) {
  const tireR = 0.3045;
  const tubeR = 0.0295; // outer radius = 0.3340m

  // Vivid Google Blue Cruiser Tire
  builder.addTorusYZ(0, 0, 0, tireR, tubeR, 14, 42, COLORS.blueTire, 0.16);
  // Brushed Silver Aluminum Rim
  builder.addTorusYZ(0, 0, 0, 0.268, 0.0125, 10, 36, COLORS.silver, 0.26);
  // Hub
  builder.addCylinder([-0.034, 0, 0], [0.034, 0, 0], 0.028, 0.028, COLORS.silver, 14, 0.32);
  if (!includeRearCog) {
    builder.addCylinder([-0.017, 0, 0], [0.017, 0, 0], 0.030, 0.030, COLORS.matteBlack, 14, 0.36);
  }
  // 36 Stainless Cross-3 Spokes
  for (let i = 0; i < 36; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const crossDir = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
    const rimAng = (i / 36) * Math.PI * 2;
    const hubAng = rimAng + crossDir * 0.56;
    builder.addCylinder(
      [side * 0.03, Math.sin(hubAng) * 0.03, Math.cos(hubAng) * 0.03],
      [side * 0.0025, Math.sin(rimAng) * 0.258, Math.cos(rimAng) * 0.258],
      0.0014,
      0.0014,
      COLORS.chrome,
      5,
      0.42,
      false,
    );
  }
  // Clear oval spoke reflector
  builder.addTransformedBox(0, 0.175, 0.105, 0.007, 0.024, 0.068, COLORS.reflectorWhite, 0.48, -0.52, 0, 0);

  if (includeRearCog) {
    builder.addSprocketDisc(
      KIN_CONSTANTS.driveSideX,
      0,
      0,
      KIN_CONSTANTS.rearCogTeeth,
      KIN_CONSTANTS.rearCogRadiusM,
      0.007,
      COLORS.darkAlloy,
      0.52,
    );
  }
}

export function createPriorityBikeRig(deps, createCelMaterial) {
  const { Group, Mesh, InstancedMesh, Vector3, Quaternion, Matrix4 } = deps;

  const root = new Group();
  root.name = "PriorityGBikeRoot";

  // Rotate bike root by 180° around Y so bike's -Z front aligns with Messenger's +Z forward,
  // and scale uniformly by BIKE_SCALE so saddle/handlebars/pedals fit the Messenger character!
  const mountGroup = new Group();
  mountGroup.name = "PriorityGBikeMount";
  mountGroup.rotation.y = Math.PI;
  mountGroup.scale.setScalar(BIKE_SCALE);
  root.add(mountGroup);

  const leanGroup = new Group();
  leanGroup.name = "GBikeLeanGroup";
  mountGroup.add(leanGroup);

  const axleY = KIN_CONSTANTS.axleHeightM; // 0.334
  const rearAxleZ = +KIN_CONSTANTS.wheelbaseM * 0.5; // +0.5425
  const frontAxleZ = -KIN_CONSTANTS.wheelbaseM * 0.5; // -0.5425
  const bbPos = new Vector3(0, 0.285, +0.085);
  const saddleTopPos = new Vector3(0, 0.752, +0.238);
  const headAxisOrigin = new Vector3(0, 0.755, -0.395);
  const headRakePitch = 0.335;

  const solidMat = createCelMaterial(deps, {
    doubleSided: false,
    outline: 0.95,
    hardCut: true,
    stylizedNoise: true,
  });
  const doubleMat = createCelMaterial(deps, {
    doubleSided: true,
    outline: 0.9,
    hardCut: true,
    stylizedNoise: true,
  });

  // --- 1. Main Frame, Rear Fender, Skewer Nuts, Chainguard, Wire Basket, Kickstand ---
  const frameB = new BikeGeoBuilder(deps);
  // Headtube & silver headset cups
  const htDir = new Vector3(0, 1, 0).applyAxisAngle(new Vector3(1, 0, 0), headRakePitch);
  frameB.addCylinder(
    [headAxisOrigin.x - htDir.x * 0.070, headAxisOrigin.y - htDir.y * 0.070, headAxisOrigin.z - htDir.z * 0.070],
    [headAxisOrigin.x + htDir.x * 0.070, headAxisOrigin.y + htDir.y * 0.070, headAxisOrigin.z + htDir.z * 0.070],
    0.022, 0.022, COLORS.yellowFrame, 16, 0.12,
  );
  for (const yCup of [-0.074, 0.074]) {
    frameB.addCylinder(
      [headAxisOrigin.x + htDir.x * (yCup - 0.0065), headAxisOrigin.y + htDir.y * (yCup - 0.0065), headAxisOrigin.z + htDir.z * (yCup - 0.0065)],
      [headAxisOrigin.x + htDir.x * (yCup + 0.0065), headAxisOrigin.y + htDir.y * (yCup + 0.0065), headAxisOrigin.z + htDir.z * (yCup + 0.0065)],
      0.025, 0.025, COLORS.silver, 16, 0.18,
    );
  }
  // Curved Google Yellow Down-Tube + Mid Step-Through Brace + Seat Tube + Seatpost
  frameB.addTube([[0, 0.742, -0.390], [0, 0.680, -0.342]], 0.0215, 6, 12, COLORS.yellowFrame, false, 0.12);
  frameB.addTube([[0, 0.388, -0.105], [0, 0.316, -0.032], [0, 0.289, 0.030], [0, 0.285, 0.085]], 0.021, 14, 12, COLORS.yellowFrame, false, 0.12);
  frameB.addTube([[0, 0.384, -0.098], [0, 0.379, 0.010], [0, 0.378, 0.118]], 0.0155, 8, 10, COLORS.yellowFrame, false, 0.12);
  frameB.addTube([[0, 0.285, 0.085], [0, 0.636, 0.200]], 0.0178, 8, 12, COLORS.yellowFrame, false, 0.12);
  frameB.addCylinder([0, 0.630, 0.199], [0, 0.650, 0.205], 0.021, 0.021, COLORS.silver, 14, 0.22);
  frameB.addTube([[0.019, 0.642, 0.184], [0.020, 0.610, 0.168], [0.016, 0.556, 0.146]], 0.0052, 6, 8, COLORS.silver, false, 0.22);
  frameB.addTube([[0, 0.646, 0.204], [0, 0.716, 0.234]], 0.0142, 6, 12, COLORS.silver, false, 0.26);
  frameB.addCylinder([-0.038, bbPos.y, bbPos.z], [0.038, bbPos.y, bbPos.z], 0.027, 0.027, COLORS.yellowFrame, 14, 0.30);

  // Chainstays & Seatstays
  for (const side of [-1, 1]) {
    frameB.addTube([[side * 0.028, 0.285, 0.095], [side * 0.046, 0.308, 0.320], [side * 0.056, axleY - 0.003, rearAxleZ - 0.024]], 0.0125, 10, 10, COLORS.yellowFrame, false, 0.12);
    frameB.addTube([[side * 0.018, 0.596, 0.188], [side * 0.042, 0.478, 0.345], [side * 0.055, axleY + 0.014, rearAxleZ - 0.018]], 0.0098, 10, 8, COLORS.yellowFrame, false, 0.12);
  }
  // Rear V-stays & rear ruby reflector
  for (const thStay of [0.16, 0.76]) {
    const fy = axleY + Math.cos(thStay) * 0.352;
    const fz = rearAxleZ + Math.sin(thStay) * 0.352;
    for (const side of [-1, 1]) {
      frameB.addCylinder([side * 0.056, axleY, rearAxleZ - 0.008], [side * 0.026, fy, fz], 0.0022, 0.0022, COLORS.chrome, 6, 0.4, false);
    }
  }
  const reflTheta = 0.58;
  const rrx = 0, rry = axleY + Math.cos(reflTheta) * 0.362, rrz = rearAxleZ + Math.sin(reflTheta) * 0.362;
  frameB.addTransformedBox(rrx, rry, rrz, 0.026, 0.042, 0.034, COLORS.matteBlack, 0.45, reflTheta, 0, 0);
  frameB.addTransformedBox(rrx, rry - Math.sin(reflTheta) * 0.018, rrz + Math.cos(reflTheta) * 0.018, 0.020, 0.030, 0.006, COLORS.reflectorRuby, 0.5, reflTheta, 0, 0);

  // Rear axle nuts & folded kickstand
  for (const side of [-1, 1]) {
    frameB.addCylinder([side * 0.060, axleY, rearAxleZ], [side * 0.104, axleY, rearAxleZ], 0.012, 0.007, COLORS.silver, 12, 0.35);
  }
  frameB.addCylinder([-0.046, 0.306, 0.358], [-0.054, 0.286, 0.512], 0.006, 0.006, COLORS.matteBlack, 8, 0.55);

  // Seamless Google Yellow Chainguard
  frameB.addChainguard(KIN_CONSTANTS.driveSideX + 0.002, bbPos.y, bbPos.z, COLORS.yellowFrame, 0.58);

  // Headtube-mounted Google Red Welded Wire Basket
  const bx = 0, by = 0.806, bz = -0.576;
  for (const [yHoop, sxy, rW] of [[0.088, 1.0, 0.0044], [0.024, 0.95, 0.0032], [-0.028, 0.9, 0.0032], [-0.080, 0.85, 0.0038]]) {
    const hw = 0.144 * sxy;
    const hd = 0.114 * sxy;
    frameB.addTube(
      [[-hw, by + yHoop, bz - hd], [hw, by + yHoop, bz - hd], [hw, by + yHoop, bz + hd], [-hw, by + yHoop, bz + hd]],
      rW, 20, 6, COLORS.redPaint, true, 0.65,
    );
  }
  frameB.addTransformedBox(bx, by - 0.036, bz + 0.146, 0.068, 0.094, 0.068, COLORS.redPaint, 0.68);
  frameB.addTransformedBox(bx, by - 0.080, bz - 0.004, 0.184, 0.006, 0.156, COLORS.matteBlack, 0.70);

  const frameMesh = new Mesh(frameB.build(), solidMat);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  frameMesh.frustumCulled = false;
  leanGroup.add(frameMesh);

  // Rear Green Full-Wrap U-Channel Fender (double-sided so inner lip renders cleanly)
  const fenderRearB = new BikeGeoBuilder(deps);
  fenderRearB.addUChannelFender(0, axleY, rearAxleZ, { rMid: 0.350, halfW: 0.0325, wallThick: 0.003, lipDrop: 0.014, thetaStart: -1.34, thetaEnd: 1.06, arcSegs: 28 }, COLORS.greenFender, 0.52);
  const rearFenderMesh = new Mesh(fenderRearB.build(), doubleMat);
  rearFenderMesh.castShadow = true;
  rearFenderMesh.receiveShadow = true;
  rearFenderMesh.frustumCulled = false;
  leanGroup.add(rearFenderMesh);

  // White/Yellow "Google" Downtube Sleeve
  const sleeveTex = createGoogleSleeveTexture(deps);
  if (sleeveTex) {
    const dtSleeveB = new BikeGeoBuilder(deps);
    dtSleeveB.addCylinder([0, 0.388, -0.105], [0, 0.680, -0.342], 0.0222, 0.0222, "#F7F4EC", 20, 0.22, false);
    const sleeveMat = createCelDecalMaterial(deps, sleeveTex, { outline: 0.95 });
    const sleeveMesh = new Mesh(dtSleeveB.build(), sleeveMat);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    sleeveMesh.frustumCulled = false;
    leanGroup.add(sleeveMesh);
  }

  // --- 2. Rear Wheel ---
  const rearWheel = new Group();
  rearWheel.position.set(0, axleY, rearAxleZ);
  const rWheelB = new BikeGeoBuilder(deps);
  addWheelParts(rWheelB, true);
  const rWheelMesh = new Mesh(rWheelB.build(), solidMat);
  rWheelMesh.castShadow = true;
  rWheelMesh.receiveShadow = true;
  rWheelMesh.frustumCulled = false;
  rearWheel.add(rWheelMesh);
  leanGroup.add(rearWheel);

  // --- 3. Steerable Front Fork, Green Fender, Front Wheel, Stem, Swept Bars, Blue Grips & Bell ---
  const steerAxisCarrier = new Group();
  steerAxisCarrier.position.copy(headAxisOrigin);
  steerAxisCarrier.rotation.x = headRakePitch;
  leanGroup.add(steerAxisCarrier);

  const steerGroup = new Group();
  steerAxisCarrier.add(steerGroup);

  const steerVisualAnchor = new Group();
  steerVisualAnchor.rotation.x = -headRakePitch;
  steerGroup.add(steerVisualAnchor);

  const hx = headAxisOrigin.x;
  const hy = headAxisOrigin.y;
  const hz = headAxisOrigin.z;

  const steerB = new BikeGeoBuilder(deps);
  // Google Red Fork Crown + Blades
  steerB.addTube([[-0.048, 0.648 - hy, -0.432 - hz], [0, 0.676 - hy, -0.424 - hz], [0.048, 0.648 - hy, -0.432 - hz]], 0.017, 8, 10, COLORS.redPaint, false, 0.60);
  for (const side of [-1, 1]) {
    steerB.addTube(
      [[side * 0.048, 0.648 - hy, -0.432 - hz], [side * 0.053, 0.515 - hy, -0.482 - hz], [side * 0.054, axleY - hy, frontAxleZ - hz]],
      0.0135, 10, 10, COLORS.redPaint, false, 0.60,
    );
  }
  // Silver Headset Spacers + Google Red 4-Bolt Stem
  steerB.addTube([[0, 0.830 - hy, -0.370 - hz], [0, 0.886 - hy, -0.350 - hz]], 0.0195, 6, 12, COLORS.silver, false, 0.62);
  steerB.addTransformedBox(0, 0.896 - hy, -0.372 - hz, 0.044, 0.040, 0.068, COLORS.redPaint, 0.64, 0.34, 0, 0);
  // Swept-back Cruiser Handlebars
  steerB.addTube(
    [
      [-0.276, 0.899 - hy, -0.132 - hz],
      [-0.214, 0.911 - hy, -0.224 - hz],
      [-0.145, 0.920 - hy, -0.320 - hz],
      [0, 0.902 - hy, -0.382 - hz],
      [0.145, 0.920 - hy, -0.320 - hz],
      [0.214, 0.911 - hy, -0.224 - hz],
      [0.276, 0.899 - hy, -0.132 - hz],
    ],
    0.0112, 24, 10, COLORS.chrome, false, 0.68,
  );
  // Google Blue Rubber Grips & Rotary Ring Bell
  for (const side of [-1, 1]) {
    steerB.addTube(
      [[side * 0.208, 0.912 - hy, -0.233 - hz], [side * 0.282, 0.898 - hy, -0.123 - hz]],
      0.0165, 8, 12, COLORS.blueGrip, false, 0.72,
    );
  }
  steerB.addCylinder([0.194 - 0.013, 0.914 - hy, -0.252 - hz], [0.194 + 0.013, 0.914 - hy, -0.252 - hz], 0.020, 0.020, COLORS.silver, 14, 0.76);
  steerB.addCylinder([0.194 - 0.006, 0.914 - hy, -0.252 - hz], [0.194 + 0.006, 0.914 - hy, -0.252 - hz], 0.024, 0.024, COLORS.redPaint, 16, 0.80);

  const steerMesh = new Mesh(steerB.build(), solidMat);
  steerMesh.castShadow = true;
  steerMesh.receiveShadow = true;
  steerMesh.frustumCulled = false;
  steerVisualAnchor.add(steerMesh);

  // Front Green Fender
  const fenderFrontB = new BikeGeoBuilder(deps);
  fenderFrontB.addUChannelFender(0, axleY - hy, frontAxleZ - hz, { rMid: 0.350, halfW: 0.0325, wallThick: 0.003, lipDrop: 0.014, thetaStart: -0.32, thetaEnd: 1.56, arcSegs: 26 }, COLORS.greenFender, 0.54);
  const frontFenderMesh = new Mesh(fenderFrontB.build(), doubleMat);
  frontFenderMesh.castShadow = true;
  frontFenderMesh.receiveShadow = true;
  frontFenderMesh.frustumCulled = false;
  steerVisualAnchor.add(frontFenderMesh);

  // Hand Grip Anchors (move automatically when steerGroup turns!)
  const leftGripAnchor = new Group();
  leftGripAnchor.position.set(-0.246, 0.905 - hy, -0.176 - hz);
  steerVisualAnchor.add(leftGripAnchor);

  const rightGripAnchor = new Group();
  rightGripAnchor.position.set(+0.246, 0.905 - hy, -0.176 - hz);
  steerVisualAnchor.add(rightGripAnchor);

  // Front Wheel
  const frontWheelAlign = new Group();
  frontWheelAlign.position.set(-hx, axleY - hy, frontAxleZ - hz);
  steerVisualAnchor.add(frontWheelAlign);

  const frontWheel = new Group();
  const fWheelB = new BikeGeoBuilder(deps);
  addWheelParts(fWheelB, false);
  const fWheelMesh = new Mesh(fWheelB.build(), solidMat);
  fWheelMesh.castShadow = true;
  fWheelMesh.receiveShadow = true;
  fWheelMesh.frustumCulled = false;
  frontWheel.add(fWheelMesh);
  frontWheelAlign.add(frontWheel);

  // --- 4. Plush Google Red Cruiser Saddle ---
  const saddleGroup = new Group();
  saddleGroup.position.copy(saddleTopPos);
  const saddleB = new BikeGeoBuilder(deps);
  saddleB.addEllipsoid(0, -0.018, 0.014, 0.114, 0.038, 0.138, 16, 12, COLORS.redSaddle, 0.84);
  saddleB.addEllipsoid(0, -0.016, -0.086, 0.030, 0.028, 0.072, 12, 10, COLORS.redSaddle, 0.84);
  saddleB.addTransformedBox(0, -0.046, -0.006, 0.044, 0.024, 0.048, COLORS.matteBlack, 0.86);
  const saddleMesh = new Mesh(saddleB.build(), solidMat);
  saddleMesh.castShadow = true;
  saddleMesh.receiveShadow = true;
  saddleMesh.frustumCulled = false;
  saddleGroup.add(saddleMesh);
  leanGroup.add(saddleGroup);

  // --- 5. Crankset, Counter-Rotating Pedals & Gates Toothed Drive Belt ---
  const crankGroup = new Group();
  crankGroup.position.copy(bbPos);
  leanGroup.add(crankGroup);

  const R_crank = KIN_CONSTANTS.crankRadiusM; // 0.170m
  const crankArmX = 0.096;
  const crankB = new BikeGeoBuilder(deps);
  crankB.addCylinder([-0.097, 0, 0], [0.097, 0, 0], 0.0095, 0.0095, COLORS.silver, 12, 0.88);
  crankB.addSprocketDisc(KIN_CONSTANTS.driveSideX, 0, 0, KIN_CONSTANTS.chainringTeeth, KIN_CONSTANTS.chainringRadiusM, 0.0072, COLORS.darkAlloy, 0.90);
  for (const side of [1, -1]) {
    crankB.addTransformedBox(side * crankArmX, (side > 0 ? 1 : -1) * R_crank * 0.5, 0, 0.012, R_crank + 0.028, 0.026, COLORS.silver, 0.88);
  }
  const crankMesh = new Mesh(crankB.build(), solidMat);
  crankMesh.castShadow = true;
  crankMesh.receiveShadow = true;
  crankMesh.frustumCulled = false;
  crankGroup.add(crankMesh);

  function buildPedalGroup(sideSign) {
    const pGrp = new Group();
    const pB = new BikeGeoBuilder(deps);
    pB.addCylinder([0, 0, 0], [sideSign * 0.058, 0, 0], 0.0055, 0.0055, COLORS.silver, 10, 0.92);
    const platX = sideSign * 0.060;
    pB.addTransformedBox(platX, 0, 0, 0.082, 0.022, 0.094, COLORS.matteBlack, 0.94);
    pB.addTransformedBox(platX, 0, 0.048, 0.044, 0.008, 0.004, COLORS.reflectorAmber, 0.97);
    pB.addTransformedBox(platX, 0, -0.048, 0.044, 0.008, 0.004, COLORS.reflectorAmber, 0.97);
    const pMesh = new Mesh(pB.build(), solidMat);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    pMesh.frustumCulled = false;
    pGrp.add(pMesh);

    const topAnchor = new Group();
    topAnchor.position.set(platX, 0.011, 0);
    pGrp.add(topAnchor);
    pGrp.userData = { topAnchor };
    return pGrp;
  }

  const rightPedalGroup = buildPedalGroup(+1);
  rightPedalGroup.position.set(+crankArmX, +R_crank, 0);
  crankGroup.add(rightPedalGroup);

  const leftPedalGroup = buildPedalGroup(-1);
  leftPedalGroup.position.set(-crankArmX, -R_crank, 0);
  crankGroup.add(leftPedalGroup);

  // Gates Toothed Carbon Drive Belt (98 instanced belt links using baseMaterial)
  const linkCount = KIN_CONSTANTS.chainLinks;
  const beltB = new BikeGeoBuilder(deps);
  beltB.addTransformedBox(0, 0, 0, 0.0112, 0.0044, 0.015, COLORS.matteBlack, 0.6);
  beltB.addTransformedBox(0, -0.0032, 0, 0.0106, 0.0034, 0.0052, COLORS.darkAlloy, 0.64);
  const chainInstanced = new InstancedMesh(beltB.build(), solidMat, linkCount);
  chainInstanced.castShadow = true;
  chainInstanced.frustumCulled = false;
  leanGroup.add(chainInstanced);

  // Scratch objects for zero-allocation belt & anchor updates
  const _pos = new Vector3();
  const _quat = new Quaternion();
  const _scl = new Vector3(1, 1, 1);
  const _mat4 = new Matrix4();
  const _upX = new Vector3(1, 0, 0);

  const rig = {
    root,
    mountGroup,
    leanGroup,
    steerGroup,
    rearWheel,
    frontWheel,
    crankGroup,
    leftPedalGroup,
    rightPedalGroup,
    saddleGroup,
    saddleTopPos,
    leftGripAnchor,
    rightGripAnchor,
    leftFootPitch: 0,
    rightFootPitch: 0,
    wheelRadiusWorld: BIKE_WHEEL_RADIUS,
    wheelbaseWorld: BIKE_WHEELBASE,
    update({
      wheelRad = 0,
      crankRad = 0,
      steerRad = 0,
      bankRad = 0,
      anklingAmpRad = 0.24,
    } = {}) {
      leanGroup.rotation.order = "ZXY";
      leanGroup.rotation.z = -bankRad;
      steerGroup.rotation.y = steerRad;

      rearWheel.rotation.x = -wheelRad;
      frontWheel.rotation.x = -wheelRad;
      crankGroup.rotation.x = -crankRad;

      const rightAnkleTilt = Math.sin(crankRad) * anklingAmpRad;
      const leftAnkleTilt = Math.sin(crankRad + Math.PI) * anklingAmpRad;
      rightPedalGroup.rotation.x = +crankRad + rightAnkleTilt;
      leftPedalGroup.rotation.x = +crankRad + leftAnkleTilt;

      rig.rightFootPitch = rightAnkleTilt;
      rig.leftFootPitch = leftAnkleTilt;

      const beltTravel = crankRad * KIN_CONSTANTS.chainringRadiusM;
      const beltNorm = beltTravel / CHAIN_LOOP_SPEC.totalLengthM;
      for (let i = 0; i < linkCount; i++) {
        const pose = getChainLinkPose((i + 0.5) / linkCount + beltNorm, KIN_CONSTANTS.driveSideX);
        _pos.set(pose.x, pose.y, pose.z);
        _quat.setFromAxisAngle(_upX, Math.atan2(-pose.ty, pose.tz));
        _mat4.compose(_pos, _quat, _scl);
        chainInstanced.setMatrixAt(i, _mat4);
      }
      chainInstanced.instanceMatrix.needsUpdate = true;
    },
  };

  rig.update({ wheelRad: 0, crankRad: 0, steerRad: 0, bankRad: 0 });
  return rig;
}
