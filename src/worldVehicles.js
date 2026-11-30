// Map barrier unblocking, extracted/flyable UFO, usable Sea Boat, Priority Campus GBike, and Hang Glider
import { createPriorityBikeRig, BIKE_WHEEL_RADIUS, BIKE_WHEELBASE } from "./worldBicycle.js";

const UFO_PARKED_POS = [-27.25, -9.9, 8.55];
const UFO_PALETTE_CELLS = new Set(["7,3", "2,2", "3,1", "0,3"]);
const BOAT_SPAWN_DIR = [-16.4, 13.86, 5.01];
const WATER_RADIUS = 22.05;
const GLIDER_DEPLOY_CLEARANCE = 1.55;
const UFO_INTERACT_RADIUS = 4.3;
const BOAT_INTERACT_RADIUS = 3.9;
const BIKE_INTERACT_RADIUS = 3.3;

function isUfoAtlasCell(u, v) {
  const px = Math.floor(u * 16);
  const py = Math.floor((1 - v) * 16);
  return UFO_PALETTE_CELLS.has(`${px},${py}`);
}

export function filterHitMeshGeometry({ BufferGeometry, BufferAttribute }, geom) {
  if (!geom || !geom.attributes || !geom.attributes.position) return geom;
  const posAttr = geom.attributes.position;
  const normAttr = geom.attributes.normal || null;
  const skipAttr = geom.attributes.skipcollision || null;
  const idxAttr = geom.getIndex();

  const ufoCx = UFO_PARKED_POS[0];
  const ufoCy = UFO_PARKED_POS[1];
  const ufoCz = UFO_PARKED_POS[2];

  const srcCount = idxAttr ? idxAttr.count : posAttr.count;
  const keptVerts = new Int32Array(posAttr.count).fill(-1);
  const outPos = [];
  const outNorm = [];
  const outIdx = [];
  let nextVert = 0;

  const pushVert = (origIdx) => {
    const mapped = keptVerts[origIdx];
    if (mapped !== -1) return mapped;
    const ni = nextVert++;
    keptVerts[origIdx] = ni;
    outPos.push(posAttr.getX(origIdx), posAttr.getY(origIdx), posAttr.getZ(origIdx));
    if (normAttr) {
      outNorm.push(normAttr.getX(origIdx), normAttr.getY(origIdx), normAttr.getZ(origIdx));
    }
    return ni;
  };

  for (let t = 0; t + 2 < srcCount; t += 3) {
    const a = idxAttr ? idxAttr.getX(t) : t;
    const b = idxAttr ? idxAttr.getX(t + 1) : t + 1;
    const c = idxAttr ? idxAttr.getX(t + 2) : t + 2;

    // 1. Remove all invisible developer perimeter barriers (sea walls, mountains, cliff blockers)
    if (skipAttr) {
      if (skipAttr.getX(a) > 0 || skipAttr.getX(b) > 0 || skipAttr.getX(c) > 0) {
        continue;
      }
    }

    outIdx.push(pushVert(a), pushVert(b), pushVert(c));
  }

  const clean = new BufferGeometry();
  clean.setAttribute("position", new BufferAttribute(new Float32Array(outPos), 3));
  if (normAttr && outNorm.length === outPos.length) {
    clean.setAttribute("normal", new BufferAttribute(new Float32Array(outNorm), 3));
  }
  const IndexArray = nextVert > 65535 ? Uint32Array : Uint16Array;
  clean.setIndex(new BufferAttribute(new IndexArray(outIdx), 1));
  clean.computeBoundingBox();
  clean.computeBoundingSphere();
  return clean;
}

function isUfoTriangle(posAttr, uvAttr, elemAttr, a, b, c) {
  if (elemAttr && (elemAttr.getX(a) !== 0 || elemAttr.getX(b) !== 0 || elemAttr.getX(c) !== 0)) {
    return false;
  }
  if (!uvAttr) return false;
  const cx = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
  const cy = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
  const cz = (posAttr.getZ(a) + posAttr.getZ(b) + posAttr.getZ(c)) / 3;
  const dist = Math.hypot(cx - UFO_PARKED_POS[0], cy - UFO_PARKED_POS[1], cz - UFO_PARKED_POS[2]);
  if (dist > 2.85) return false;
  return (
    isUfoAtlasCell(uvAttr.getX(a), uvAttr.getY(a)) &&
    isUfoAtlasCell(uvAttr.getX(b), uvAttr.getY(b)) &&
    isUfoAtlasCell(uvAttr.getX(c), uvAttr.getY(c))
  );
}

function computeSmallestVarianceAxis(points, mean, Vector3) {
  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - mean.x;
    const dy = points[i].y - mean.y;
    const dz = points[i].z - mean.z;
    cxx += dx * dx;
    cxy += dx * dy;
    cxz += dx * dz;
    cyy += dy * dy;
    cyz += dy * dz;
    czz += dz * dz;
  }

  // Symmetric 3x3 Jacobi eigensolver to find the flying saucer's exact disk symmetry axis
  const A = [
    [cxx, cxy, cxz],
    [cxy, cyy, cyz],
    [cxz, cyz, czz],
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 25; iter++) {
    let p = 0, q = 1;
    let maxVal = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxVal) {
      maxVal = Math.abs(A[0][2]);
      p = 0;
      q = 2;
    }
    if (Math.abs(A[1][2]) > maxVal) {
      maxVal = Math.abs(A[1][2]);
      p = 1;
      q = 2;
    }
    if (maxVal < 1e-10) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0;
    A[q][p] = 0;
    for (let r = 0; r < 3; r++) {
      if (r !== p && r !== q) {
        const arp = A[r][p];
        const arq = A[r][q];
        A[r][p] = c * arp - s * arq;
        A[p][r] = A[r][p];
        A[r][q] = s * arp + c * arq;
        A[q][r] = A[r][q];
      }
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  let minCol = 0;
  if (A[1][1] < A[minCol][minCol]) minCol = 1;
  if (A[2][2] < A[minCol][minCol]) minCol = 2;
  return new Vector3(V[0][minCol], V[1][minCol], V[2][minCol]).normalize();
}

export function extractUfoFromTerrainChunkGeometries({ BufferGeometry, BufferAttribute, Vector3, Quaternion }, lod0Geoms) {
  if (!Array.isArray(lod0Geoms) || !lod0Geoms.length) return null;

  const ufoAnchor = new Vector3(UFO_PARKED_POS[0], UFO_PARKED_POS[1], UFO_PARKED_POS[2]);
  const radialUp = ufoAnchor.clone().normalize();

  const worldVerts = [];
  const outIdx = [];
  let vertCursor = 0;

  for (let gIdx = 0; gIdx < lod0Geoms.length; gIdx++) {
    const geom = lod0Geoms[gIdx];
    if (!geom || !geom.attributes || !geom.attributes.position) continue;
    geom.computeBoundingSphere();
    if (geom.boundingSphere && geom.boundingSphere.center.distanceTo(ufoAnchor) > geom.boundingSphere.radius + 4) {
      continue;
    }

    const posAttr = geom.attributes.position;
    const normAttr = geom.attributes.normal;
    const uvAttr = geom.attributes.uv;
    const elemAttr = geom.attributes.elementId;
    const surfAttr = geom.attributes.surfaceId;
    const idxAttr = geom.getIndex();
    const count = idxAttr ? idxAttr.count : posAttr.count;

    const keptIndices = [];
    const extractedMap = new Map();
    let changed = false;

    for (let t = 0; t + 2 < count; t += 3) {
      const a = idxAttr ? idxAttr.getX(t) : t;
      const b = idxAttr ? idxAttr.getX(t + 1) : t + 1;
      const c = idxAttr ? idxAttr.getX(t + 2) : t + 2;
      if (isUfoTriangle(posAttr, uvAttr, elemAttr, a, b, c)) {
        changed = true;
        const tri = [a, b, c];
        for (let k = 0; k < 3; k++) {
          const vi = tri[k];
          let mapped = extractedMap.get(vi);
          if (mapped === undefined) {
            mapped = vertCursor++;
            extractedMap.set(vi, mapped);
            const rawSid = surfAttr ? surfAttr.getX(vi) : 1;
            worldVerts.push({
              x: posAttr.getX(vi),
              y: posAttr.getY(vi),
              z: posAttr.getZ(vi),
              nx: normAttr ? normAttr.getX(vi) : radialUp.x,
              ny: normAttr ? normAttr.getY(vi) : radialUp.y,
              nz: normAttr ? normAttr.getZ(vi) : radialUp.z,
              u: uvAttr ? uvAttr.getX(vi) : 0,
              v: uvAttr ? uvAttr.getY(vi) : 0,
              sid: ((rawSid % 10000) + 10000) % 10000 / 10000,
            });
          }
          outIdx.push(mapped);
        }
      } else {
        keptIndices.push(a, b, c);
      }
    }

    if (changed && idxAttr) {
      const IndexCtor = idxAttr.array.constructor;
      geom.setIndex(new BufferAttribute(new IndexCtor(keptIndices), 1));
    }
  }

  if (outIdx.length === 0 || worldVerts.length === 0) return null;

  // Compute true geometric centroid & saucer symmetry axis so spinning has zero wobble
  const mean = new Vector3();
  for (let i = 0; i < worldVerts.length; i++) {
    mean.x += worldVerts[i].x;
    mean.y += worldVerts[i].y;
    mean.z += worldVerts[i].z;
  }
  mean.divideScalar(worldVerts.length);

  const trueAxis = computeSmallestVarianceAxis(worldVerts, mean, Vector3);
  if (trueAxis.dot(radialUp) < 0) trueAxis.negate();

  const toLocalQuat = new Quaternion().setFromUnitVectors(trueAxis, new Vector3(0, 1, 0));
  const localPositions = new Float32Array(worldVerts.length * 3);
  const localNormals = new Float32Array(worldVerts.length * 3);
  const outUv = new Float32Array(worldVerts.length * 2);
  const outSurf = new Float32Array(worldVerts.length);

  const vPos = new Vector3();
  const vNorm = new Vector3();
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (let i = 0; i < worldVerts.length; i++) {
    const w = worldVerts[i];
    vPos.set(w.x - mean.x, w.y - mean.y, w.z - mean.z).applyQuaternion(toLocalQuat);
    localPositions[i * 3] = vPos.x;
    localPositions[i * 3 + 1] = vPos.y;
    localPositions[i * 3 + 2] = vPos.z;
    if (vPos.x < minX) minX = vPos.x;
    if (vPos.x > maxX) maxX = vPos.x;
    if (vPos.y < minY) minY = vPos.y;
    if (vPos.y > maxY) maxY = vPos.y;
    if (vPos.z < minZ) minZ = vPos.z;
    if (vPos.z > maxZ) maxZ = vPos.z;

    vNorm.set(w.nx, w.ny, w.nz).applyQuaternion(toLocalQuat).normalize();
    localNormals[i * 3] = vNorm.x;
    localNormals[i * 3 + 1] = vNorm.y;
    localNormals[i * 3 + 2] = vNorm.z;

    outUv[i * 2] = w.u;
    outUv[i * 2 + 1] = w.v;
    outSurf[i] = w.sid;
  }

  // Center saucer rim symmetrically at (0, 0, 0) along XZ and midpoint Y
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  for (let i = 0; i < worldVerts.length; i++) {
    localPositions[i * 3] -= cx;
    localPositions[i * 3 + 1] -= cy;
    localPositions[i * 3 + 2] -= cz;
  }

  const worldOffset = new Vector3(cx, cy, cz).applyQuaternion(toLocalQuat.clone().invert());
  const parkedCenter = mean.clone().add(worldOffset);
  const height = maxY - minY;
  const rimRadius = Math.max(maxX - minX, maxZ - minZ) * 0.5;

  const ufoGeom = new BufferGeometry();
  ufoGeom.setAttribute("position", new BufferAttribute(localPositions, 3));
  ufoGeom.setAttribute("normal", new BufferAttribute(localNormals, 3));
  ufoGeom.setAttribute("uv", new BufferAttribute(outUv, 2));
  ufoGeom.setAttribute("surfaceId", new BufferAttribute(outSurf, 1));
  const UfoIdxCtor = vertCursor > 65535 ? Uint32Array : Uint16Array;
  ufoGeom.setIndex(new BufferAttribute(new UfoIdxCtor(outIdx), 1));
  ufoGeom.computeBoundingBox();
  ufoGeom.computeBoundingSphere();
  ufoGeom.userData.parkedPos = [parkedCenter.x, parkedCenter.y, parkedCenter.z];
  ufoGeom.userData.parkedUp = [trueAxis.x, trueAxis.y, trueAxis.z];
  ufoGeom.userData.ringY = minY - cy + height * 0.14;
  ufoGeom.userData.rimRadius = rimRadius;
  return ufoGeom;
}

export function stripUfoFromLodChunks(BufferAttribute, Vector3, lodGroups) {
  if (!Array.isArray(lodGroups)) return;
  const ufoAnchor = new Vector3(UFO_PARKED_POS[0], UFO_PARKED_POS[1], UFO_PARKED_POS[2]);

  for (const geoms of lodGroups) {
    if (!Array.isArray(geoms)) continue;
    for (let gIdx = 0; gIdx < geoms.length; gIdx++) {
      const geom = geoms[gIdx];
      if (!geom || !geom.attributes || !geom.attributes.position) continue;
      geom.computeBoundingSphere();
      if (geom.boundingSphere && geom.boundingSphere.center.distanceTo(ufoAnchor) > geom.boundingSphere.radius + 4) {
        continue;
      }
      const posAttr = geom.attributes.position;
      const uvAttr = geom.attributes.uv;
      const elemAttr = geom.attributes.elementId;
      const idxAttr = geom.getIndex();
      if (!idxAttr) continue;

      const kept = [];
      let changed = false;
      for (let t = 0; t + 2 < idxAttr.count; t += 3) {
        const a = idxAttr.getX(t);
        const b = idxAttr.getX(t + 1);
        const c = idxAttr.getX(t + 2);
        if (isUfoTriangle(posAttr, uvAttr, elemAttr, a, b, c)) {
          changed = true;
        } else {
          kept.push(a, b, c);
        }
      }
      if (changed) {
        const IndexCtor = idxAttr.array.constructor;
        geom.setIndex(new BufferAttribute(new IndexCtor(kept), 1));
      }
    }
  }
}

const VEHICLE_TRIPLANAR_GLSL = `
vec4 sampleVehicleTriplanar(sampler2D tex, vec3 nrm, vec3 pos, float scale) {
  vec3 bf = max(abs(nrm), vec3(0.0001));
  bf /= (bf.x + bf.y + bf.z);
  vec4 cx = texture2D(tex, pos.yz * scale) * bf.x;
  vec4 cy = texture2D(tex, pos.zx * scale) * bf.y;
  vec4 cz = texture2D(tex, pos.xy * scale) * bf.z;
  return cx + cy + cz;
}
`;

export function createCelVertexColorMaterial(
  { baseMaterial, DoubleSide, FrontSide },
  {
    doubleSided = false,
    outline = 1.0,
    emissiveStrength = 0.0,
    hardCut = true,
    stylizedNoise = false,
  } = {},
) {
  const mat = new baseMaterial({ isGive: true });
  mat.name = "cel-vertex-color";
  mat.side = doubleSided ? DoubleSide : FrontSide;
  if (FrontSide !== undefined) mat.shadowSide = FrontSide;
  mat.uniforms.uEmissiveStrength = { value: emissiveStrength };
  mat.uniforms.uOutlineFactor = { value: outline };
  if (hardCut) {
    mat.defines.HARD_CUT_SHADOW = true;
  }

  mat.vertexShader = mat.vertexShader
    .replace(
      "attribute float surfaceId;",
      stylizedNoise
        ? "attribute float surfaceId;\nattribute vec3 aColor;\nvarying vec3 vColor;\nvarying vec3 vBikeLocalPos;\nvarying vec3 vBikeLocalNorm;"
        : "attribute float surfaceId;\nattribute vec3 aColor;\nvarying vec3 vColor;",
    )
    .replace(
      "vSurfaceId = surfaceId;",
      stylizedNoise
        ? "vSurfaceId = surfaceId;\nvColor = aColor;\nvBikeLocalPos = position;\nvBikeLocalNorm = normal;"
        : "vSurfaceId = surfaceId;\nvColor = aColor;",
    );

  const fragHeader = stylizedNoise
    ? `flat varying float vSurfaceId;\nvarying vec3 vColor;\nvarying vec3 vBikeLocalPos;\nvarying vec3 vBikeLocalNorm;\nuniform float uEmissiveStrength;\nuniform float uOutlineFactor;\n${VEHICLE_TRIPLANAR_GLSL}`
    : "flat varying float vSurfaceId;\nvarying vec3 vColor;\nuniform float uEmissiveStrength;\nuniform float uOutlineFactor;";

  const fragBaseColor = stylizedNoise
    ? `baseColor = vColor;\n                vec4 vehNoise = sampleVehicleTriplanar(tNoise, vBikeLocalNorm, vBikeLocalPos, 2.4);\n                vec3 vehHsv = rgb2hsv(baseColor);\n                vehHsv.g = clamp(vehHsv.g + (vehNoise.r - 0.5) * 0.045, 0.0, 1.0);\n                vehHsv.b = clamp(vehHsv.b + (vehNoise.g - 0.5) * 0.06, 0.04, 1.0);\n                baseColor = hsv2rgb(vehHsv);`
    : "baseColor = vColor;";

  const fragOutline = stylizedNoise
    ? "float vehOutlineNoise = sinenoise1(vBikeLocalPos * 10.5 + vec3(3.324, 34.2, 56.343) * surfaceId) * 0.5 + 0.5;\n        float vehOutlineMask = mix(0.42, 1.0, step(0.22, vehOutlineNoise));\n        gInfo = vec4(1.0 - (0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5), encodeNormalSpheremap(geometryNormal), outlineContribution * uOutlineFactor * vehOutlineMask);"
    : "gInfo = vec4(1.0 - (0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5), encodeNormalSpheremap(geometryNormal), outlineContribution * uOutlineFactor);";

  mat.fragmentShader = mat.fragmentShader
    .replace("flat varying float vSurfaceId;", fragHeader)
    .replaceAll("baseColor = texture2D(tColors, vUv).rgb;", fragBaseColor)
    .replace(
      "outgoingLight += reflectedLight.indirectDiffuse;",
      "outgoingLight += reflectedLight.indirectDiffuse + baseColor * uEmissiveStrength;",
    )
    .replace(
      "gInfo = vec4(1.0 - (0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5), encodeNormalSpheremap(geometryNormal), outlineContribution);",
      fragOutline,
    );

  mat.needsUpdate = true;
  return mat;
}

class ColoredMeshBuilder {
  constructor({ BufferGeometry, BufferAttribute, Color, Vector3 }) {
    this.BufferGeometry = BufferGeometry;
    this.BufferAttribute = BufferAttribute;
    this.Color = Color;
    this.Vector3 = Vector3;
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.surfaceIds = [];
    this.indices = [];
    this.vertCount = 0;
    this._tmpColor = new Color();
    this._a = new Vector3();
    this._b = new Vector3();
    this._c = new Vector3();
    this._ab = new Vector3();
    this._ac = new Vector3();
    this._n = new Vector3();
  }

  addTriangle(p0, p1, p2, hex, surfId = 0.25) {
    this._tmpColor.set(hex);
    this._a.fromArray(p0);
    this._b.fromArray(p1);
    this._c.fromArray(p2);
    this._ab.subVectors(this._b, this._a);
    this._ac.subVectors(this._c, this._a);
    this._n.crossVectors(this._ab, this._ac).normalize();
    if (this._n.lengthSq() < 1e-8) this._n.set(0, 1, 0);

    const baseIdx = this.vertCount;
    const pts = [p0, p1, p2];
    for (let i = 0; i < 3; i++) {
      this.positions.push(pts[i][0], pts[i][1], pts[i][2]);
      this.normals.push(this._n.x, this._n.y, this._n.z);
      this.uvs.push(i === 1 ? 1 : 0, i === 2 ? 1 : 0);
      this.colors.push(this._tmpColor.r, this._tmpColor.g, this._tmpColor.b);
      this.surfaceIds.push(surfId);
      this.vertCount++;
    }
    this.indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
  }

  addQuad(p0, p1, p2, p3, hex, surfId = 0.25) {
    this.addTriangle(p0, p1, p2, hex, surfId);
    this.addTriangle(p0, p2, p3, hex, surfId);
  }

  addPrismTube(start, end, radius, hex, segments = 6, surfId = 0.5) {
    const dir = new this.Vector3(end[0] - start[0], end[1] - start[1], end[2] - start[2]);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.divideScalar(len);
    const ref = Math.abs(dir.y) < 0.9 ? new this.Vector3(0, 1, 0) : new this.Vector3(1, 0, 0);
    const side1 = new this.Vector3().crossVectors(dir, ref).normalize();
    const side2 = new this.Vector3().crossVectors(dir, side1).normalize();

    const ring0 = [];
    const ring1 = [];
    for (let i = 0; i < segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const ox = Math.cos(ang) * side1.x * radius + Math.sin(ang) * side2.x * radius;
      const oy = Math.cos(ang) * side1.y * radius + Math.sin(ang) * side2.y * radius;
      const oz = Math.cos(ang) * side1.z * radius + Math.sin(ang) * side2.z * radius;
      ring0.push([start[0] + ox, start[1] + oy, start[2] + oz]);
      ring1.push([end[0] + ox, end[1] + oy, end[2] + oz]);
    }
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      this.addQuad(ring0[i], ring0[j], ring1[j], ring1[i], hex, surfId);
    }
    for (let i = 1; i < segments - 1; i++) {
      this.addTriangle(ring0[0], ring0[i + 1], ring0[i], hex, surfId);
      this.addTriangle(ring1[0], ring1[i], ring1[i + 1], hex, surfId);
    }
  }

  addBox(cx, cy, cz, sx, sy, sz, hex, surfId = 0.35) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const v = [
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
    ];
    this.addQuad(v[4], v[5], v[6], v[7], hex, surfId); // +Z
    this.addQuad(v[1], v[0], v[3], v[2], hex, surfId); // -Z
    this.addQuad(v[5], v[1], v[2], v[6], hex, surfId); // +X
    this.addQuad(v[0], v[4], v[7], v[3], hex, surfId); // -X
    this.addQuad(v[3], v[2], v[6], v[7], hex, surfId); // +Y
    this.addQuad(v[0], v[1], v[5], v[4], hex, surfId); // -Y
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

export function createGliderMesh(deps) {
  const { Group, Mesh } = deps;
  const root = new Group();
  root.name = "HangGlider";

  // Compact Fortnite-style hang glider modeled directly after reference image:
  // Crimson red leading edge & nose, sunset orange inner chevron, bright golden-yellow outer sail,
  // dark charcoal underside pocket, and silver tubular A-frame + control bar at grip height.
  const sailBuilder = new ColoredMeshBuilder(deps);
  const frameBuilder = new ColoredMeshBuilder(deps);

  const WING_Y = 2.04;
  const NOSE_Z = 0.62;
  const KEEL_TAIL_Z = -0.34;
  const TIP_X = 1.24;
  const TIP_Z = -0.62;
  const TIP_Y = 1.88;

  const wingPoint = (side, uSpan, vChord) => {
    const x = side * uSpan * TIP_X;
    const archY = WING_Y + Math.sin(uSpan * Math.PI) * 0.14 - uSpan * 0.16;
    const zLead = NOSE_Z + uSpan * (TIP_Z - NOSE_Z);
    const chord = (1 - uSpan) * 0.94 + 0.16;
    const zTrail = zLead - chord;
    const scallop = vChord > 0.7 ? Math.sin(uSpan * Math.PI * 3) * 0.045 * ((vChord - 0.7) / 0.3) : 0;
    const z = zLead + (zTrail + scallop - zLead) * vChord;
    const camber = Math.sin(vChord * Math.PI) * 0.045 * (1 - uSpan * 0.55);
    return [x, archY + camber, z];
  };

  const spanSteps = 10;
  for (const side of [-1, 1]) {
    for (let i = 0; i < spanSteps; i++) {
      const u0 = i / spanSteps;
      const u1 = (i + 1) / spanSteps;

      // 1. Red leading-edge pocket (0..0.09)
      sailBuilder.addQuad(
        wingPoint(side, u0, 0.0),
        wingPoint(side, u1, 0.0),
        wingPoint(side, u1, 0.09),
        wingPoint(side, u0, 0.09),
        "#c9232c",
        0.18,
      );

      // 2. Dark underside leading pocket accent along outer leading half
      const us0 = wingPoint(side, u0, 0.05);
      const us1 = wingPoint(side, u1, 0.05);
      const us2 = wingPoint(side, u1, 0.24);
      const us3 = wingPoint(side, u0, 0.24);
      us0[1] -= 0.012;
      us1[1] -= 0.012;
      us2[1] -= 0.014;
      us3[1] -= 0.014;
      sailBuilder.addQuad(us0, us3, us2, us1, "#1c1e24", 0.22);

      // 3. Vivid sunset orange inner chevron (0.09..0.52)
      sailBuilder.addQuad(
        wingPoint(side, u0, 0.09),
        wingPoint(side, u1, 0.09),
        wingPoint(side, u1, 0.52),
        wingPoint(side, u0, 0.52),
        "#f26c1d",
        0.31,
      );

      // 4. Golden yellow outer trailing sail (0.52..1.0)
      const outerColor = i >= spanSteps - 3 && i <= spanSteps - 2 ? "#f6b918" : "#ffe01b";
      sailBuilder.addQuad(
        wingPoint(side, u0, 0.52),
        wingPoint(side, u1, 0.52),
        wingPoint(side, u1, 1.0),
        wingPoint(side, u0, 1.0),
        outerColor,
        0.42,
      );
    }

    // Leading edge red spar tube
    frameBuilder.addPrismTube(
      [0, WING_Y + 0.02, NOSE_Z],
      [side * TIP_X, TIP_Y, TIP_Z],
      0.024,
      "#bf2129",
      6,
      0.62,
    );

    // Crossbar spreaders inside wing sail
    frameBuilder.addPrismTube(
      [0, WING_Y - 0.02, 0.14],
      [side * 0.72, WING_Y + 0.04, -0.14],
      0.015,
      "#cfd8df",
      6,
      0.71,
    );

    // Angled silver A-frame downtubes down to control bar corners
    frameBuilder.addPrismTube(
      [0, WING_Y - 0.02, 0.24],
      [side * 0.41, 1.56, 0.2],
      0.016,
      "#dce4ea",
      6,
      0.78,
    );
  }

  // Right-wing red chevron accent decal matching the reference wingtip emblem
  const d0 = wingPoint(1, 0.74, 0.62);
  const d1 = wingPoint(1, 0.88, 0.68);
  const d2 = wingPoint(1, 0.78, 0.84);
  d0[1] -= 0.008;
  d1[1] -= 0.008;
  d2[1] -= 0.008;
  sailBuilder.addTriangle(d0, d1, d2, "#d83324", 0.48);

  // Red nose cone cap
  frameBuilder.addBox(0, WING_Y + 0.01, NOSE_Z + 0.02, 0.11, 0.055, 0.12, "#c9232c", 0.55);

  // Center yellow/red keel sleeve & tail boom
  frameBuilder.addPrismTube([0, WING_Y - 0.01, NOSE_Z - 0.05], [0, WING_Y - 0.06, KEEL_TAIL_Z - 0.28], 0.018, "#ffe01b", 6, 0.66);
  frameBuilder.addPrismTube([0, WING_Y - 0.06, KEEL_TAIL_Z - 0.28], [0, WING_Y - 0.1, KEEL_TAIL_Z - 0.54], 0.011, "#cfd8df", 6, 0.74);

  // Horizontal silver control bar directly where hands catch & hold
  frameBuilder.addPrismTube([-0.44, 1.56, 0.2], [0.44, 1.56, 0.2], 0.018, "#e3ebf0", 6, 0.82);
  // Rubberized black hand grips on bar
  frameBuilder.addPrismTube([-0.4, 1.56, 0.2], [-0.26, 1.56, 0.2], 0.023, "#252932", 6, 0.86);
  frameBuilder.addPrismTube([0.26, 1.56, 0.2], [0.4, 1.56, 0.2], 0.023, "#252932", 6, 0.86);

  // Suspension harness strap down to back harness
  frameBuilder.addPrismTube([0, WING_Y - 0.04, 0.12], [0, 1.15, -0.06], 0.011, "#333944", 5, 0.9);

  const sailMat = createCelVertexColorMaterial(deps, { doubleSided: true, outline: 1.0, hardCut: true });
  const frameMat = createCelVertexColorMaterial(deps, { doubleSided: false, outline: 1.0, hardCut: true });

  const sailMesh = new Mesh(sailBuilder.build(), sailMat);
  sailMesh.castShadow = true;
  sailMesh.receiveShadow = true;

  const frameMesh = new Mesh(frameBuilder.build(), frameMat);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;

  root.add(sailMesh);
  root.add(frameMesh);
  return root;
}

export function createBoatMesh(deps) {
  const { Group, Mesh } = deps;
  const root = new Group();
  root.name = "SeaBoat";

  const boatBuilder = new ColoredMeshBuilder(deps);

  // Hull stations from stern (-Z) to bow (+Z), +Y up, centered near waterline y = 0
  const stations = [
    { z: -1.42, hw: 0.56, keely: -0.22, chiney: -0.1, gunwaley: 0.44 },
    { z: -0.68, hw: 0.68, keely: -0.25, chiney: -0.11, gunwaley: 0.46 },
    { z: 0.18, hw: 0.67, keely: -0.24, chiney: -0.09, gunwaley: 0.48 },
    { z: 0.92, hw: 0.46, keely: -0.2, chiney: -0.04, gunwaley: 0.52 },
    { z: 1.56, hw: 0.04, keely: -0.06, chiney: 0.1, gunwaley: 0.6 },
  ];

  const pt = (s, side, key) => {
    const x =
      key === "keely"
        ? 0
        : key === "chiney"
          ? side * s.hw * 0.78
          : side * s.hw;
    return [x, s[key], s.z];
  };

  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    for (const side of [-1, 1]) {
      // Bottom hull plank (teal waterline lower wood)
      const a0 = pt(a, side, "keely");
      const a1 = pt(a, side, "chiney");
      const b0 = pt(b, side, "keely");
      const b1 = pt(b, side, "chiney");
      if (side === 1) {
        boatBuilder.addQuad(a0, b0, b1, a1, "#3f9cb0", 0.12);
      } else {
        boatBuilder.addQuad(a0, a1, b1, b0, "#3f9cb0", 0.12);
      }

      // Outer lower hull wood (#b8713a) + mid gunwale trim (#f3ede0)
      const a2 = pt(a, side, "gunwaley");
      const b2 = pt(b, side, "gunwaley");
      const aMid = [a1[0] * 0.15 + a2[0] * 0.85, a1[1] * 0.28 + a2[1] * 0.72, a.z];
      const bMid = [b1[0] * 0.15 + b2[0] * 0.85, b1[1] * 0.28 + b2[1] * 0.72, b.z];
      if (side === 1) {
        boatBuilder.addQuad(a1, b1, bMid, aMid, "#b8713a", 0.22);
        boatBuilder.addQuad(aMid, bMid, b2, a2, "#f3ede0", 0.34);
      } else {
        boatBuilder.addQuad(a1, aMid, bMid, b1, "#b8713a", 0.22);
        boatBuilder.addQuad(aMid, a2, b2, bMid, "#f3ede0", 0.34);
      }

      // Inner hull wood walls (#94582b)
      const aIn = [a2[0] * 0.87, a2[1], a.z];
      const bIn = [b2[0] * 0.87, b2[1], b.z];
      const aFl = [a1[0] * 0.76, -0.02, a.z];
      const bFl = [b1[0] * 0.76, -0.02, b.z];
      if (side === 1) {
        boatBuilder.addQuad(a2, b2, bIn, aIn, "#e6dcc8", 0.39);
        boatBuilder.addQuad(aIn, bIn, bFl, aFl, "#94582b", 0.44);
      } else {
        boatBuilder.addQuad(a2, aIn, bIn, b2, "#e6dcc8", 0.39);
        boatBuilder.addQuad(aIn, aFl, bFl, bIn, "#94582b", 0.44);
      }
    }
  }

  // Stern transom wall
  const st = stations[0];
  boatBuilder.addQuad(
    [-st.hw * 0.78, st.chiney, st.z],
    [st.hw * 0.78, st.chiney, st.z],
    [st.hw, st.gunwaley, st.z],
    [-st.hw, st.gunwaley, st.z],
    "#b8713a",
    0.5,
  );
  boatBuilder.addQuad(
    [0, st.keely, st.z],
    [st.hw * 0.78, st.chiney, st.z],
    [-st.hw * 0.78, st.chiney, st.z],
    [0, st.keely, st.z],
    "#3f9cb0",
    0.51,
  );

  // Slatted deck floor & two benches + bow locker
  boatBuilder.addBox(0, -0.04, -0.1, 0.96, 0.08, 2.32, "#7f4a24", 0.56);
  boatBuilder.addBox(0, 0.25, -0.78, 1.12, 0.08, 0.34, "#d49556", 0.62);
  boatBuilder.addBox(0, 0.26, 0.16, 1.14, 0.08, 0.32, "#d49556", 0.65);
  boatBuilder.addBox(0, 0.31, 0.95, 0.62, 0.14, 0.46, "#c68449", 0.69);

  // Stern outboard motor (red cowl, slate lower unit, tiller bar)
  boatBuilder.addBox(0, 0.56, -1.52, 0.26, 0.26, 0.3, "#d8574e", 0.75);
  boatBuilder.addBox(0, 0.24, -1.52, 0.11, 0.42, 0.13, "#3d464d", 0.79);
  boatBuilder.addPrismTube([0, 0.5, -1.39], [0.14, 0.64, -0.98], 0.025, "#3d464d", 6, 0.83);

  const boatMat = createCelVertexColorMaterial(deps, { doubleSided: true, outline: 1.0, hardCut: true });

  const boatMesh = new Mesh(boatBuilder.build(), boatMat);
  boatMesh.castShadow = true;
  boatMesh.receiveShadow = true;
  boatMesh.frustumCulled = false;

  root.add(boatMesh);
  return root;
}

function createProceduralUfoFallback(deps) {
  const b = new ColoredMeshBuilder(deps);
  const segs = 18;
  for (let i = 0; i < segs; i++) {
    const t0 = (i / segs) * Math.PI * 2;
    const t1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(t0);
    const s0 = Math.sin(t0);
    const c1 = Math.cos(t1);
    const s1 = Math.sin(t1);
    // Saucer rim
    b.addQuad([c0 * 2.15, 0.0, s0 * 2.15], [c1 * 2.15, 0.0, s1 * 2.15], [c1 * 1.1, 0.42, s1 * 1.1], [c0 * 1.1, 0.42, s0 * 1.1], "#799196", 0.2);
    b.addQuad([c0 * 1.1, -0.35, s0 * 1.1], [c1 * 1.1, -0.35, s1 * 1.1], [c1 * 2.15, 0.0, s1 * 2.15], [c0 * 2.15, 0.0, s0 * 2.15], "#afbfbb", 0.3);
    // Dome
    b.addQuad([c0 * 1.05, 0.42, s0 * 1.05], [c1 * 1.05, 0.42, s1 * 1.05], [c1 * 0.72, 1.05, s1 * 0.72], [c0 * 0.72, 1.05, s0 * 0.72], "#e3e7e2", 0.4);
    b.addTriangle([c0 * 0.72, 1.05, s0 * 0.72], [c1 * 0.72, 1.05, s1 * 0.72], [0, 1.32, 0], "#e3e7e2", 0.42);
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    b.addPrismTube([Math.cos(a) * 1.05, -0.25, Math.sin(a) * 1.05], [Math.cos(a) * 1.25, -0.82, Math.sin(a) * 1.25], 0.07, "#434a4b", 6, 0.6);
  }
  return b.build();
}

export function createUfoMesh(deps, extractedUfoGeom) {
  const { Group, Mesh, baseMaterial } = deps;
  const root = new Group();
  root.name = "FlyableUFO";

  let hullMesh;
  if (extractedUfoGeom) {
    const ufoMat = new baseMaterial({ isGive: true });
    hullMesh = new Mesh(extractedUfoGeom, ufoMat);
  } else {
    const fallbackMat = createCelVertexColorMaterial(deps, { doubleSided: true, outline: 1.0 });
    hullMesh = new Mesh(createProceduralUfoFallback(deps), fallbackMat);
  }
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  hullMesh.frustumCulled = false;
  root.add(hullMesh);

  // #6BF9EC thruster ring centered directly beneath the saucer belly and rotating 1:1 with UFO
  const ringY = extractedUfoGeom?.userData?.ringY ?? -0.58;
  const rimR = extractedUfoGeom?.userData?.rimRadius ?? 2.15;
  const innerR = rimR * 0.27;
  const outerR = rimR * 0.49;
  const glowBuilder = new ColoredMeshBuilder(deps);
  const segs = 28;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    glowBuilder.addQuad(
      [Math.cos(a0) * innerR, ringY, Math.sin(a0) * innerR],
      [Math.cos(a1) * innerR, ringY, Math.sin(a1) * innerR],
      [Math.cos(a1) * outerR, ringY, Math.sin(a1) * outerR],
      [Math.cos(a0) * outerR, ringY, Math.sin(a0) * outerR],
      "#6BF9EC",
      0.95,
    );
  }
  const glowMat = createCelVertexColorMaterial(deps, { doubleSided: true, outline: 0.0, emissiveStrength: 0.68 });
  const glowMesh = new Mesh(glowBuilder.build(), glowMat);
  glowMesh.frustumCulled = false;
  glowMesh.visible = false;
  root.add(glowMesh);
  root.userData.glowMesh = glowMesh;

  return root;
}

export function createWorldVehiclesController(deps) {
  const {
    scene,
    characters,
    trText,
    math,
    Vector3,
    Quaternion,
    Matrix4,
    Raycaster,
    events$1,
    renderInfo,
    extractedUfoGeometry,
  } = deps;

  const MEDIUMS = characters.mesh?.MEDIUMS || { GROUND: 0, AIR: 1, WATER: 2 };

  const ufoMesh = createUfoMesh(deps, extractedUfoGeometry);
  const boatMesh = createBoatMesh(deps);
  const gliderMesh = createGliderMesh(deps);
  gliderMesh.visible = false;
  const bikeRig = createPriorityBikeRig(deps, createCelVertexColorMaterial);
  const bikeMesh = bikeRig.root;

  scene.add(ufoMesh);
  scene.add(boatMesh);
  scene.add(gliderMesh);
  scene.add(bikeMesh);

  // Initial UFO state at exact centered saucer world coordinates & parked hillside axis
  const initUfoArr = extractedUfoGeometry?.userData?.parkedPos || UFO_PARKED_POS;
  const ufoPos = new Vector3(initUfoArr[0], initUfoArr[1], initUfoArr[2]);
  const ufoUp = ufoPos.clone().normalize();
  const initParkedUpArr = extractedUfoGeometry?.userData?.parkedUp;
  const ufoParkedUp = initParkedUpArr
    ? new Vector3(initParkedUpArr[0], initParkedUpArr[1], initParkedUpArr[2]).normalize()
    : ufoUp.clone();
  const ufoForward = new Vector3(0, 0, -1);
  ufoForward.addScaledVector(ufoUp, -ufoForward.dot(ufoUp)).normalize();
  const ufoQuat = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), ufoParkedUp);
  const ufoVel = new Vector3();
  let ufoRadialVel = 0;
  let hasFlownUfo = false;

  // Initial Boat state in open ocean near Scully's Beach
  const boatPos = new Vector3(BOAT_SPAWN_DIR[0], BOAT_SPAWN_DIR[1], BOAT_SPAWN_DIR[2])
    .normalize()
    .multiplyScalar(WATER_RADIUS);
  const boatUp = boatPos.clone().normalize();
  const boatForward = new Vector3(-0.35, 0.1, 0.93);
  boatForward.addScaledVector(boatUp, -boatForward.dot(boatUp)).normalize();
  const boatSpeed = { forward: 0 };

  // Bicycle state (placed directly in front of player on the road upon spawn/respawn)
  const bikePos = new Vector3(0, 29, 0);
  const bikeUp = new Vector3(0, 1, 0);
  const bikeForward = new Vector3(0, 0, 1);
  let bikeSpeed = 0;
  let bikeWheelRad = 0;
  let bikeCrankRad = 0;
  let bikeSteerRad = 0;
  let bikeBankRad = 0.085;
  let bikePitchRad = 0;
  let pendingBikePlacementFrames = 3;
  const lastPlacePlayerPos = new Vector3();
  const lastTrackedFootPos = new Vector3();
  let hasTrackedFootPos = false;

  let mode = "foot"; // "foot" | "gliding" | "boat" | "ufo" | "bike"
  let gliderBlend = 0;
  let gliderSteerRoll = 0;
  let gliderHorizontalSpeed = 0.065;
  const gliderHorizVel = new Vector3();
  const gliderForward = new Vector3(0, 0, 1);
  let gliderRadialVel = 0;
  let gliderKeyLocked = false;
  let downPressed = false;
  let mobileAscendPressed = false;
  let mobileDescendPressed = false;
  let mobileJumpOrGliderPressed = false;

  const extraCamRadius = { current: 0, target: 0 };

  // Dedicated scratch math helpers (zero cross-helper aliasing or per-frame allocations)
  const _v0 = new Vector3();
  const _v1 = new Vector3();
  const _v2 = new Vector3();
  const _v3 = new Vector3();
  const _prevUp = new Vector3();
  const _ptQ = new Quaternion();
  const _q0 = new Quaternion();
  const _q1 = new Quaternion();
  const _m0 = new Matrix4();
  const _upRef = new Vector3(0, 1, 0);
  const _xAxisRef = new Vector3(1, 0, 0);
  const _yAxisRef = new Vector3(0, 1, 0);
  const _zAxisRef = new Vector3(0, 0, 1);
  const _zero = new Vector3(0, 0, 0);
  const _oneScale = new Vector3(1, 1, 1);
  const _probeRay = new Raycaster();
  _probeRay.firstHitOnly = true;

  // Private scratch helpers for ray & orientation utilities
  const _rayOrigin = new Vector3();
  const _rayDir = new Vector3();
  const _qFwdTmp = new Vector3();
  const _angCrossTmp = new Vector3();
  const _camToVec = new Vector3();
  const _camLeft = new Vector3();
  const _camForward = new Vector3();
  const _matQ0 = new Quaternion();
  const _matQ1 = new Quaternion();
  const _slopeFront = new Vector3();
  const _slopeBack = new Vector3();

  // Skeleton 2-bone IK scratch helpers (glider + bicycle riding)
  const _ikRootPos = new Vector3();
  const _ikShPos = new Vector3();
  const _ikElPos = new Vector3();
  const _ikWrPos = new Vector3();
  const _ikTarget = new Vector3();
  const _ikAimVec = new Vector3();
  const _ikToTarget = new Vector3();
  const _ikPlaneN = new Vector3();
  const _ikBendDir = new Vector3();
  const _ikDesEl = new Vector3();
  const _ikGoalDir = new Vector3();
  const _ikCurDir = new Vector3();
  const _ikDeltaQ = new Quaternion();
  const _ikParentQ = new Quaternion();
  const _ikBoneQ = new Quaternion();
  const _ikScl = new Vector3();

  // Bicycle skeleton IK scratch vectors
  const _charWorldMat = new Matrix4();
  const _invCharWorld = new Matrix4();
  const _bkSaddle = new Vector3();
  const _bkGripL = new Vector3();
  const _bkGripR = new Vector3();
  const _bkPedalL = new Vector3();
  const _bkPedalR = new Vector3();
  const _bkAnkleTmp = new Vector3();
  const _bkFootToeDir = new Vector3();
  const _bkKneePoleL = new Vector3();
  const _bkKneePoleR = new Vector3();
  const _bkArmPoleL = new Vector3();
  const _bkArmPoleR = new Vector3();
  const _bkPedalQ = new Quaternion();
  const _bkPedalUp = new Vector3();
  const _bkPedalFwd = new Vector3();

  function projectTangentForward(fwdVec, upVec) {
    fwdVec.addScaledVector(upVec, -fwdVec.dot(upVec));
    if (fwdVec.lengthSq() < 1e-6) {
      fwdVec.set(0, 0, 1);
      if (Math.abs(fwdVec.dot(upVec)) > 0.96) fwdVec.set(1, 0, 0);
      fwdVec.addScaledVector(upVec, -fwdVec.dot(upVec));
    }
    return fwdVec.normalize();
  }

  function quatFromUpAndForward(upVec, fwdVec, outQuat) {
    projectTangentForward(fwdVec, upVec);
    // lookAt(0, -fwd, up) aligns local +Z to fwd and local +Y to up (local -Y faces planet Earth)
    _m0.lookAt(_zero, _qFwdTmp.copy(fwdVec).negate(), upVec);
    outQuat.setFromRotationMatrix(_m0);
    return outQuat;
  }

  function signedAngleAroundAxis(fromVec, toVec, axisVec) {
    const dot = math.clamp(fromVec.dot(toVec), -1, 1);
    const cross = _angCrossTmp.crossVectors(fromVec, toVec);
    return Math.atan2(cross.dot(axisVec), dot);
  }

  function sampleRoadSurfaceNearRadius(dirNorm, refRadius) {
    const collider = characters.mesh?._collisionPhysics?._collider;
    if (!collider) return refRadius;
    _rayOrigin.copy(dirNorm).multiplyScalar(refRadius + 2.25);
    _rayDir.copy(dirNorm).negate();
    _probeRay.set(_rayOrigin, _rayDir);
    const hit = _probeRay.intersectObject(collider)[0];
    if (hit) {
      return hit.point.length();
    }
    return refRadius;
  }

  function applyVehicleMatrices(timeSec) {
    // Sync UFO transform: underside & #6BF9EC ring always face planet center (0,0,0), spinning cleanly on true axis
    ufoUp.copy(ufoPos).normalize();
    if (mode === "ufo") {
      quatFromUpAndForward(ufoUp, ufoForward, ufoQuat);
      // Spin saucer purely around its own vertical symmetry axis with zero off-axis wobble
      _matQ0.setFromAxisAngle(_upRef, timeSec * 2.6);
      ufoQuat.multiply(_matQ0);
      ufoMesh.position.copy(ufoPos).addScaledVector(ufoUp, Math.sin(timeSec * 3.8) * 0.045);
      if (ufoMesh.userData.glowMesh) {
        ufoMesh.userData.glowMesh.visible = true;
      }
    } else {
      ufoMesh.position.copy(ufoPos);
      ufoQuat.setFromUnitVectors(_upRef, hasFlownUfo ? ufoUp : ufoParkedUp);
      if (ufoMesh.userData.glowMesh) {
        ufoMesh.userData.glowMesh.visible = false;
      }
    }
    ufoMesh.quaternion.copy(ufoQuat);

    // Sync Boat transform + gentle wave rock
    boatUp.copy(boatPos).normalize();
    quatFromUpAndForward(boatUp, boatForward, _matQ0);
    const waveBob = Math.sin(timeSec * 2.1 + boatPos.x * 0.4) * 0.045;
    const waveRoll = Math.sin(timeSec * 1.7 + boatPos.z * 0.3) * 0.035;
    const wavePitch = Math.cos(timeSec * 1.9 + boatPos.x * 0.3) * 0.025 + Math.min(0.08, Math.abs(boatSpeed.forward) * 0.28);
    _matQ1.setFromAxisAngle(_xAxisRef, wavePitch);
    _matQ0.multiply(_matQ1);
    _matQ1.setFromAxisAngle(_zAxisRef, waveRoll);
    _matQ0.multiply(_matQ1);

    boatMesh.position.copy(boatPos).addScaledVector(boatUp, waveBob);
    boatMesh.quaternion.copy(_matQ0);

    // Sync Priority Campus GBike position & hill pitch
    bikeUp.copy(bikePos).normalize();
    quatFromUpAndForward(bikeUp, bikeForward, _matQ0);
    _matQ1.setFromAxisAngle(_xAxisRef, -bikePitchRad);
    _matQ0.multiply(_matQ1);
    bikeMesh.position.copy(bikePos);
    bikeMesh.quaternion.copy(_matQ0);
    bikeRig.update({
      wheelRad: bikeWheelRad,
      crankRad: bikeCrankRad,
      steerRad: bikeSteerRad,
      bankRad: bikeBankRad,
    });
    bikeMesh.updateMatrixWorld(true);
  }

  function isPathClearBetween(fromPos, toPos, upVec) {
    const collider = characters.mesh?._collisionPhysics?._collider;
    if (!collider) return true;
    _rayOrigin.copy(fromPos).addScaledVector(upVec, 0.85);
    _rayDir.copy(toPos).addScaledVector(upVec, 0.85).sub(_rayOrigin);
    const segLen = _rayDir.length();
    if (segLen < 0.05) return true;
    _rayDir.divideScalar(segLen);
    _probeRay.set(_rayOrigin, _rayDir);
    const hit = _probeRay.intersectObject(collider)[0];
    return !hit || hit.distance >= segLen * 0.88;
  }

  function placeBikeInFrontOfPlayer() {
    const localObj = characters.mesh?._localObject;
    if (!localObj) return;

    if (mode === "bike") {
      mode = "foot";
      extraCamRadius.target = 0;
      setCharacterVisible(true);
    }

    const pPos = localObj.position;
    const pRadius = pPos.length();
    if (pRadius < 1) return;

    const collider = characters.mesh?._collisionPhysics?._collider;
    _v0.copy(pPos).divideScalar(pRadius); // true radial up
    _v1.set(0, 0, 1).applyQuaternion(localObj.quaternion);
    projectTangentForward(_v1, _v0);

    // Search angles & distances directly in front of player first, widening only if obstructed
    const angles = [0, 0.36, -0.36, 0.72, -0.72, 1.15, -1.15, Math.PI * 0.5, -Math.PI * 0.5, Math.PI];
    const dists = [2.15, 1.65, 2.65];
    let placed = false;

    outer: for (let a = 0; a < angles.length; a++) {
      _v2.copy(_v1).applyAxisAngle(_v0, angles[a]);
      projectTangentForward(_v2, _v0);
      for (let d = 0; d < dists.length; d++) {
        _rayDir.copy(pPos).addScaledVector(_v2, dists[d]).normalize();
        let hitR = pRadius;
        let hitOk = true;
        if (collider) {
          _rayOrigin.copy(_rayDir).multiplyScalar(pRadius + 2.35);
          _slopeFront.copy(_rayDir).negate();
          _probeRay.set(_rayOrigin, _slopeFront);
          const hit = _probeRay.intersectObject(collider)[0];
          if (hit) {
            hitR = hit.point.length();
            if (hit.face?.normal && hit.face.normal.dot(_v0) < 0.5) {
              hitOk = false;
            }
          } else {
            hitOk = false;
          }
        }
        if (hitOk && hitR >= WATER_RADIUS + 0.05 && Math.abs(hitR - pRadius) < 1.25) {
          _slopeBack.copy(_rayDir).multiplyScalar(hitR);
          if (isPathClearBetween(pPos, _slopeBack, _v0)) {
            bikePos.copy(_slopeBack);
            placed = true;
            break outer;
          }
        }
      }
    }

    if (!placed) {
      _rayDir.copy(pPos).addScaledVector(_v1, 2.05).normalize();
      const hitR = Math.max(WATER_RADIUS + 0.05, sampleRoadSurfaceNearRadius(_rayDir, pRadius));
      bikePos.copy(_rayDir).multiplyScalar(hitR);
    }

    bikeUp.copy(bikePos).normalize();
    // Angle bicycle slightly (~25°) so its frame, basket & red saddle read clearly on the road ahead
    bikeForward.copy(_v1).applyAxisAngle(bikeUp, 0.44);
    projectTangentForward(bikeForward, bikeUp);

    bikeSpeed = 0;
    bikeWheelRad = 0;
    bikeCrankRad = 0;
    bikeSteerRad = 0.16;
    bikeBankRad = 0.085; // Parked kickstand lean
    bikePitchRad = 0;
    bikeMesh.visible = true;
    lastPlacePlayerPos.copy(pPos);
    lastTrackedFootPos.copy(pPos);
    hasTrackedFootPos = true;
    applyVehicleMatrices(renderInfo.time || 0);
  }

  function scheduleBikeRespawnPlacement() {
    placeBikeInFrontOfPlayer();
    pendingBikePlacementFrames = 3;
  }

  scheduleBikeRespawnPlacement();
  applyVehicleMatrices(0);

  function getColliderFloorDistance(originPos, upVec) {
    const collider = characters.mesh?._collisionPhysics?._collider;
    if (!collider) return Infinity;
    _rayOrigin.copy(originPos).addScaledVector(upVec, 0.25);
    _rayDir.copy(upVec).negate();
    _probeRay.set(_rayOrigin, _rayDir);
    const hit = _probeRay.intersectObject(collider)[0];
    return hit ? Math.max(0, hit.distance - 0.25) : Infinity;
  }

  function getSurfaceHeightAtDir(dirNorm) {
    let minSurface = WATER_RADIUS;
    const collider = characters.mesh?._collisionPhysics?._collider;
    if (!collider) return minSurface;
    _rayOrigin.copy(dirNorm).multiplyScalar(68);
    _rayDir.copy(dirNorm).negate();
    _probeRay.set(_rayOrigin, _rayDir);
    const hit = _probeRay.intersectObject(collider)[0];
    if (hit) {
      minSurface = Math.max(minSurface, hit.point.length());
    }
    return minSurface;
  }

  function setCharacterVisible(visible) {
    const mesh = characters.mesh;
    if (!mesh) return;
    const val = visible ? 1 : 0;
    if (mesh.material?.uniforms?.uShowChars) mesh.material.uniforms.uShowChars.value = val;
    if (mesh.customDepthMaterial?.uniforms?.uShowChars) mesh.customDepthMaterial.uniforms.uShowChars.value = val;
  }

  function getCameraBasisHorizontal(localObj) {
    const cam = scene.camera;
    const target = cam?.baseTarget || localObj.position;
    // Vector from target toward camera (+Z in view frame)
    _camToVec.copy(cam.basePosition).sub(target).normalize();
    // cross(towardCamera, up) = camera-LEFT (matches controls x=+1 for KeyA)
    _camLeft.crossVectors(_camToVec, localObj.up);
    if (_camLeft.lengthSq() < 1e-6) {
      _camToVec.x += 1e-4;
      _camToVec.normalize();
      _camLeft.crossVectors(_camToVec, localObj.up);
    }
    _camLeft.normalize();
    // cross(camLeft, up) = camera-FORWARD into the screen (matches controls z=+1 for KeyW)
    _camForward.crossVectors(_camLeft, localObj.up).normalize();
    return { camLeft: _camLeft, camForward: _camForward };
  }

  function alignVectorToTargetDir(bone, targetChild, desiredWorldDir, slerpWeight) {
    bone.matrixWorld.decompose(_ikShPos, _ikBoneQ, _ikScl);
    targetChild.matrixWorld.decompose(_ikElPos, _q0, _ikScl);
    _ikCurDir.subVectors(_ikElPos, _ikShPos);
    if (_ikCurDir.lengthSq() < 1e-7) return;
    _ikCurDir.normalize();
    _ikGoalDir.copy(desiredWorldDir).normalize();
    _ikDeltaQ.setFromUnitVectors(_ikCurDir, _ikGoalDir);
    if (slerpWeight < 0.999) {
      _q1.identity().slerp(_ikDeltaQ, slerpWeight);
      _ikDeltaQ.copy(_q1);
    }
    const newWorldQ = _q0.copy(_ikDeltaQ).multiply(_ikBoneQ);
    if (bone.parent) {
      bone.parent.matrixWorld.decompose(_ikRootPos, _ikParentQ, _ikScl);
      bone.quaternion.copy(_ikParentQ.invert().multiply(newWorldQ)).normalize();
    } else {
      bone.quaternion.copy(newWorldQ).normalize();
    }
  }

  function applyArmGripIK(bones, shIdx, elIdx, wrIdx, gripTarget, poleDir, blend) {
    const bSh = bones[shIdx];
    const bEl = bones[elIdx];
    const bWr = bones[wrIdx];
    if (!bSh || !bEl || !bWr) return;

    bSh.matrixWorld.decompose(_ikShPos, _q0, _ikScl);
    bEl.matrixWorld.decompose(_ikElPos, _q0, _ikScl);
    bWr.matrixWorld.decompose(_ikWrPos, _q0, _ikScl);

    const len1 = _ikShPos.distanceTo(_ikElPos);
    const len2 = _ikElPos.distanceTo(_ikWrPos);
    if (len1 < 1e-4 || len2 < 1e-4) return;

    _ikToTarget.subVectors(gripTarget, _ikShPos);
    let dist = _ikToTarget.length();
    const maxReach = (len1 + len2) * 0.992;
    const minReach = Math.abs(len1 - len2) + 0.02;
    dist = math.clamp(dist, minReach, maxReach);
    _ikToTarget.normalize();

    const cosA = math.clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    // Project pole vector perpendicular to shoulder->wrist line
    _ikBendDir.copy(poleDir).addScaledVector(_ikToTarget, -poleDir.dot(_ikToTarget));
    if (_ikBendDir.lengthSq() < 1e-5) {
      _ikPlaneN.set(0, 0, -1);
      _ikBendDir.copy(_ikPlaneN).addScaledVector(_ikToTarget, -_ikPlaneN.dot(_ikToTarget));
    }
    _ikBendDir.normalize();

    _ikDesEl
      .copy(_ikShPos)
      .addScaledVector(_ikToTarget, cosA * len1)
      .addScaledVector(_ikBendDir, sinA * len1);

    _ikAimVec.subVectors(_ikDesEl, _ikShPos);
    alignVectorToTargetDir(bSh, bEl, _ikAimVec, blend);
    bSh.updateMatrixWorld(true);

    bEl.matrixWorld.decompose(_ikElPos, _q0, _ikScl);
    _ikAimVec.subVectors(gripTarget, _ikElPos);
    alignVectorToTargetDir(bEl, bWr, _ikAimVec, blend);
    bEl.updateMatrixWorld(true);
  }

  function applyBikeSkeletonPose(localObj, rootSkinnedMesh) {
    const bones = rootSkinnedMesh?.skeleton?.bones;
    if (!bones || bones.length < 22) return;

    // Update bike matrices and compute inverse transform from World -> character localObj space
    bikeMesh.updateMatrixWorld(true);
    _charWorldMat.compose(localObj.position, localObj.quaternion, _oneScale);
    _invCharWorld.copy(_charWorldMat).invert();

    // Transform saddle, handlebar grips, and pedal tops into character local space
    bikeRig.saddleGroup.getWorldPosition(_bkSaddle).applyMatrix4(_invCharWorld);
    bikeRig.leftGripAnchor.getWorldPosition(_bkGripL).applyMatrix4(_invCharWorld);
    bikeRig.rightGripAnchor.getWorldPosition(_bkGripR).applyMatrix4(_invCharWorld);

    // Pedals rotate around local X with crank + ankling tilt
    bikeRig.leftPedalGroup.userData.topAnchor.getWorldPosition(_bkPedalL).applyMatrix4(_invCharWorld);
    bikeRig.rightPedalGroup.userData.topAnchor.getWorldPosition(_bkPedalR).applyMatrix4(_invCharWorld);

    // 1. Seat Pelvis squarely centered ON TOP of the red cruiser saddle + subtle cadence bob
    const cadenceBob = Math.cos(bikeCrankRad * 2) * 0.006;
    const cadenceRock = Math.sin(bikeCrankRad) * 0.025;
    bones[0].position.set(_bkSaddle.x, _bkSaddle.y + 0.042 + cadenceBob, _bkSaddle.z - 0.056);

    // Reset pelvis to neutral standing base, then apply cycling lean (matching bikeBankRad) + slight forward pitch
    bones[0].quaternion.set(0.1259, 0.0002, 0, 0.9921).normalize();
    _q0.setFromAxisAngle(_zAxisRef, bikeBankRad * 0.85 + cadenceRock);
    bones[0].quaternion.multiply(_q0);
    _q0.setFromAxisAngle(_xAxisRef, 0.145);
    bones[0].quaternion.multiply(_q0);

    // Gentle forward spine curve + slight shoulder twist into handlebar steering
    _q0.setFromAxisAngle(_xAxisRef, 0.09);
    _q1.setFromAxisAngle(_yAxisRef, bikeSteerRad * 0.22);
    bones[1]?.quaternion.set(0, 0, 0, 1).multiply(_q0);
    bones[2]?.quaternion.set(0, 0, 0, 1).multiply(_q0).multiply(_q1);
    bones[3]?.quaternion.set(0, 0, 0, 1).multiply(_q0).multiply(_q1);

    bones[4]?.quaternion.set(0, 0, 0, 1);
    _q0.setFromAxisAngle(_xAxisRef, -0.34);
    bones[4]?.quaternion.multiply(_q0);
    _q0.setFromAxisAngle(_yAxisRef, bikeSteerRad * 0.35);
    bones[4]?.quaternion.multiply(_q0);
    bones[5]?.quaternion.set(0, 0, 0, 1);

    // Reset leg & arm joints to clean bind-pose rest quaternions so idle sway never twists shoes/wrists
    bones[7]?.quaternion.set(0.0222, 0.7061, -0.422, 0.5681);
    bones[8]?.quaternion.set(0.0646, 0.0014, -0.014, 0.9978);
    bones[11]?.quaternion.set(0.0222, -0.7062, 0.4219, 0.5681);
    bones[12]?.quaternion.set(0.0646, -0.0015, 0.0144, 0.9978);
    bones[14]?.quaternion.set(0.992, 0.0002, 0, 0.1268);
    bones[15]?.quaternion.set(0.0456, -0.0007, 0.0152, 0.9987);
    bones[16]?.quaternion.set(-0.5867, 0.0088, -0.0124, 0.8097);
    bones[18]?.quaternion.set(0.992, 0.0002, 0, 0.1268);
    bones[19]?.quaternion.set(0.0456, 0.0006, -0.0152, 0.9987);
    bones[20]?.quaternion.set(-0.5867, -0.0089, 0.0123, 0.8097);

    rootSkinnedMesh.children.forEach((c) => c.updateMatrixWorld(true));

    // 2. Foot-Pedaling 2-Bone Leg IK (Left leg: bones 14->15->16->17, Right leg: bones 18->19->20->21)
    const solvePedalFoot = (hipIdx, kneeIdx, ankleIdx, toeIdx, pedalGroup, pedalTopChar, sideOutSign) => {
      pedalGroup.getWorldQuaternion(_bkPedalQ);
      // Transform pedal up & forward directions into character local space
      _bkPedalQ.premultiply(_q0.copy(localObj.quaternion).invert());
      _bkPedalUp.set(0, 1, 0).applyQuaternion(_bkPedalQ).normalize();
      _bkPedalFwd.set(0, 0, -1).applyQuaternion(_bkPedalQ).normalize(); // mountGroup is 180° Y-rotated, so -Z is forward

      // Avatar Ankle sits 0.058m above sole bottom & 0.045m behind ball of shoe so entire sole rests flush on pedal
      _bkAnkleTmp
        .copy(pedalTopChar)
        .addScaledVector(_bkPedalUp, 0.058)
        .addScaledVector(_bkPedalFwd, -0.045);

      const kneePole = sideOutSign > 0 ? _bkKneePoleL : _bkKneePoleR;
      kneePole.set(sideOutSign * 0.08, 0.25, 1.0);
      applyArmGripIK(bones, hipIdx, kneeIdx, ankleIdx, _bkAnkleTmp, kneePole, 1.0);

      // In bind pose, Ankle->Toe slopes -23.3 deg down (0.9183 fwd, -0.3958 up) while shoe sole is flat!
      // Matching that slope keeps the shoe sole parallel & flush with the pedal surface across 360 deg crank rotation
      _bkFootToeDir
        .copy(_bkPedalFwd)
        .multiplyScalar(0.9183)
        .addScaledVector(_bkPedalUp, -0.3958)
        .normalize();
      alignVectorToTargetDir(bones[ankleIdx], bones[toeIdx], _bkFootToeDir, 1.0);
      bones[ankleIdx]?.updateMatrixWorld(true);
    };

    solvePedalFoot(14, 15, 16, 17, bikeRig.leftPedalGroup, _bkPedalL, +1);
    solvePedalFoot(18, 19, 20, 21, bikeRig.rightPedalGroup, _bkPedalR, -1);

    // 3. Hand-Grip 2-Bone Arm IK onto steerable cruiser handlebars
    _bkGripL.y += 0.016;
    _bkGripL.z -= 0.012;
    _bkGripR.y += 0.016;
    _bkGripR.z -= 0.012;
    _bkArmPoleL.set(0.55, -0.35, -0.85);
    _bkArmPoleR.set(-0.55, -0.35, -0.85);
    applyArmGripIK(bones, 7, 8, 9, _bkGripL, _bkArmPoleL, 1.0);
    applyArmGripIK(bones, 11, 12, 13, _bkGripR, _bkArmPoleR, 1.0);
  }

  // Expose bone-override hook called from App3D characterBatchedSkinnedMesh._updateAnimations
  function applyGliderSkeletonPose(localObj, rootSkinnedMesh, timeSec) {
    if (localObj !== characters.mesh?._localObject) return;
    if (mode === "bike") {
      applyBikeSkeletonPose(localObj, rootSkinnedMesh);
      return;
    }
    if (gliderBlend <= 0.002) return;
    const bones = rootSkinnedMesh?.skeleton?.bones;
    if (!bones || bones.length < 22) return;

    const w = gliderBlend;
    const swing = Math.sin(timeSec * 6.5) * 0.045 * w;

    // Slight forward lean at hips + relaxed head look forward + trailing legs
    _q0.setFromAxisAngle(_xAxisRef, -0.26 * w);
    bones[0].quaternion.multiply(_q0);
    _q0.setFromAxisAngle(_xAxisRef, 0.16 * w);
    bones[4]?.quaternion.multiply(_q0);

    // Legs trail back in gliding posture like Fortnite
    _q0.setFromAxisAngle(_xAxisRef, (0.34 + swing) * w);
    bones[14]?.quaternion.multiply(_q0);
    _q0.setFromAxisAngle(_xAxisRef, (0.28 - swing) * w);
    bones[18]?.quaternion.multiply(_q0);
    _q0.setFromAxisAngle(_xAxisRef, 0.35 * w);
    bones[15]?.quaternion.multiply(_q0);
    bones[19]?.quaternion.multiply(_q0);

    rootSkinnedMesh.children.forEach((c) => c.updateMatrixWorld());

    // 2-bone analytical IK so hands literally catch and hold the silver control bar at y=1.56, z=0.20!
    applyArmGripIK(
      bones,
      7,
      8,
      9,
      _bkGripL.set(0.33, 1.56, 0.2),
      _bkArmPoleL.set(0.65, -0.25, -0.65),
      w,
    );
    applyArmGripIK(
      bones,
      11,
      12,
      13,
      _bkGripR.set(-0.33, 1.56, 0.2),
      _bkArmPoleR.set(-0.65, -0.25, -0.65),
      w,
    );
  }

  function restoreCameraVerticalLimits() {
    if (scene.camera?.isFollowCamera) {
      scene.camera._sphericalVerticalMinLimit = Math.PI * 0.25;
      scene.camera._sphericalVerticalMaxLimit = Math.PI * 0.75;
      scene.camera._disableAutomaticCentering = false;
      scene.camera._sphericalTarget.phi = math.clamp(
        scene.camera._sphericalTarget.phi,
        scene.camera._sphericalVerticalMinLimit,
        scene.camera._sphericalVerticalMaxLimit,
      );
    }
  }

  function enterUfo() {
    if (!characters.mesh || mode !== "foot") return;
    mode = "ufo";
    hasFlownUfo = true;
    gliderBlend = 0;
    gliderMesh.visible = false;
    ufoVel.setScalar(0);
    ufoRadialVel = 0;
    const localObj = characters.mesh._localObject;
    ufoUp.copy(ufoPos).normalize();
    ufoForward.set(0, 0, 1).applyQuaternion(localObj.quaternion);
    projectTangentForward(ufoForward, ufoUp);
    setCharacterVisible(false);
    extraCamRadius.target = 2.6;
    if (scene.camera?.isFollowCamera) {
      scene.camera._sphericalVerticalMinLimit = 0.06;
      scene.camera._sphericalVerticalMaxLimit = Math.PI - 0.06;
      scene.camera._disableAutomaticCentering = true;
    }
    events$1.emit("webgl_play_audio", "whoosh");
  }

  function exitUfo() {
    if (!characters.mesh || mode !== "ufo") return;
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    mode = "foot";
    ufoVel.setScalar(0);
    ufoRadialVel = 0;
    setCharacterVisible(true);
    extraCamRadius.target = 0;
    restoreCameraVerticalLimits();

    ufoUp.copy(ufoPos).normalize();
    const groundR = getSurfaceHeightAtDir(ufoUp);
    const clearance = ufoPos.length() - groundR;
    // Exit next to UFO (or right below it when high in the sky so glider can immediately deploy)
    if (clearance < 2.2) {
      const sideDir = _v0.crossVectors(ufoUp, ufoForward).normalize();
      _v1.copy(ufoPos).addScaledVector(sideDir, 2.45).normalize().multiplyScalar(groundR + 0.35);
      physics._snap(_v1.toArray(), localObj.rotationHorizontal || 0, ufoUp.toArray(), true);
    } else {
      _v1.copy(ufoPos).addScaledVector(ufoUp, -1.25);
      physics._snap(_v1.toArray(), localObj.rotationHorizontal || 0, ufoUp.toArray(), false);
      physics._needsToLand = true;
      localObj.userData.medium = MEDIUMS.AIR;
    }
    localObj.userData.animation = 0;
    events$1.emit("webgl_play_audio", "whoosh");
  }

  function enterBoat() {
    if (!characters.mesh || mode !== "foot") return;
    const localObj = characters.mesh._localObject;
    mode = "boat";
    gliderBlend = 0;
    gliderMesh.visible = false;
    boatSpeed.forward = 0;
    boatUp.copy(boatPos).normalize();
    projectTangentForward(boatForward, boatUp);
    _v0.set(0, 0, 1).applyQuaternion(localObj.quaternion);
    projectTangentForward(_v0, boatUp);
    const deltaYaw = signedAngleAroundAxis(_v0, boatForward, boatUp);
    localObj.rotationHorizontal = (localObj.rotationHorizontal || 0) + deltaYaw;
    localObj.up.copy(boatUp);
    localObj.position.copy(boatPos).addScaledVector(boatUp, 0.28);
    quatFromUpAndForward(boatUp, boatForward, localObj.quaternion);
    setCharacterVisible(true);
    extraCamRadius.target = 1.65;
    events$1.emit("webgl_play_audio", "land");
  }

  function exitBoat() {
    if (!characters.mesh || mode !== "boat") return;
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    mode = "foot";
    boatSpeed.forward = 0;
    extraCamRadius.target = 0;

    boatUp.copy(boatPos).normalize();
    projectTangentForward(boatForward, boatUp);
    const sideDir = _v0.crossVectors(boatUp, boatForward).normalize();
    const exitDir = _v1.copy(boatPos).addScaledVector(sideDir, 1.55).normalize();
    const groundR = getSurfaceHeightAtDir(exitDir);
    const exitR = Math.max(groundR + 0.15, WATER_RADIUS - 0.52);
    const landSpot = exitDir.multiplyScalar(exitR);
    physics._snap(landSpot.toArray(), localObj.rotationHorizontal || 0, exitDir.clone().normalize().toArray(), true);
    localObj.userData.animation = 0;
    events$1.emit("webgl_play_audio", "jump");
  }

  function enterBike() {
    if (!characters.mesh || mode !== "foot") return;
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    mode = "bike";
    gliderBlend = 0;
    gliderMesh.visible = false;
    bikeSpeed = 0;
    bikeBankRad = 0;
    bikeSteerRad = 0;
    bikeUp.copy(bikePos).normalize();
    projectTangentForward(bikeForward, bikeUp);

    _v0.set(0, 0, 1).applyQuaternion(localObj.quaternion);
    projectTangentForward(_v0, bikeUp);
    const deltaYaw = signedAngleAroundAxis(_v0, bikeForward, bikeUp);
    localObj.rotationHorizontal = (localObj.rotationHorizontal || 0) + deltaYaw;
    localObj.up.copy(bikeUp);
    localObj.position.copy(bikePos);
    quatFromUpAndForward(bikeUp, bikeForward, localObj.quaternion);
    localObj.velocity.set(0, 0, 0);
    localObj.velocityHorizontal = 0;
    localObj.userData.medium = MEDIUMS.GROUND;
    localObj.userData.animation = 0;

    physics._positionPrevPhysics.copy(localObj.position);
    physics._positionNextPhysics.copy(localObj.position);
    physics._rotationPrevPhysics = localObj.rotationHorizontal;
    physics._rotationNextPhysics = localObj.rotationHorizontal;
    physics._deltaRatioAccumulator = 0;
    physics._velocityPhysics.set(0, 0, 0);

    setCharacterVisible(true);
    extraCamRadius.target = 0.85;
    events$1.emit("webgl_play_audio", "land");
  }

  function exitBike() {
    if (!characters.mesh || mode !== "bike") return;
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    mode = "foot";
    bikeSpeed = 0;
    bikeSteerRad = 0.14;
    bikeBankRad = 0.085; // Parked kickstand lean
    extraCamRadius.target = 0;

    bikeUp.copy(bikePos).normalize();
    projectTangentForward(bikeForward, bikeUp);
    const sideDir = _v0.crossVectors(bikeUp, bikeForward).normalize();
    const exitDir = _v1.copy(bikePos).addScaledVector(sideDir, 1.05).normalize();
    const roadR = sampleRoadSurfaceNearRadius(exitDir, bikePos.length());
    const landSpot = exitDir.multiplyScalar(Math.max(WATER_RADIUS - 0.1, roadR + 0.08));
    physics._snap(landSpot.toArray(), localObj.rotationHorizontal || 0, exitDir.clone().normalize().toArray(), true);
    localObj.userData.animation = 0;
    events$1.emit("webgl_play_audio", "land");
  }

  function deployGlider() {
    if (!characters.mesh || mode !== "foot") return false;
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    const clearance = getColliderFloorDistance(localObj.position, localObj.up);
    if (clearance < GLIDER_DEPLOY_CLEARANCE && localObj.userData.medium !== MEDIUMS.AIR) {
      return false;
    }
    if (clearance < 1.0) return false;

    mode = "gliding";
    gliderMesh.visible = true;
    gliderMesh.scale.setScalar(0.15);
    gliderBlend = 0.05;
    gliderRadialVel = -0.014;

    gliderForward.set(0, 0, 1).applyQuaternion(localObj.quaternion);
    projectTangentForward(gliderForward, localObj.up);

    // Seed moderate forward glide velocity
    _v0.copy(physics._velocityPhysics);
    _v0.addScaledVector(localObj.up, -_v0.dot(localObj.up));
    const initSpeed = math.clamp(_v0.length(), 0.055, 0.095);
    gliderHorizontalSpeed = initSpeed;
    gliderHorizVel.copy(gliderForward).multiplyScalar(initSpeed);
    extraCamRadius.target = 1.25;
    events$1.emit("webgl_play_audio", "whoosh");
    return true;
  }

  function stowGlider() {
    if (mode !== "gliding") return;
    mode = "foot";
    extraCamRadius.target = 0;
    const physics = characters.mesh._collisionPhysics;
    const localObj = characters.mesh._localObject;
    physics._positionPrevPhysics.copy(localObj.position);
    physics._positionNextPhysics.copy(localObj.position);
    physics._rotationPrevPhysics = localObj.rotationHorizontal;
    physics._rotationNextPhysics = localObj.rotationHorizontal;
    physics._velocityPhysics.copy(gliderHorizVel).addScaledVector(localObj.up, gliderRadialVel);
    lastTrackedFootPos.copy(localObj.position);
    hasTrackedFootPos = true;
    pendingBikePlacementFrames = 0;
    events$1.emit("webgl_play_audio", "land");
  }

  function handleInteractPress() {
    if (!characters.mesh || !characters.mesh._controls._enabled) return;
    if (mode === "ufo") {
      exitUfo();
      return;
    }
    if (mode === "boat") {
      exitBoat();
      return;
    }
    if (mode === "bike") {
      exitBike();
      return;
    }
    if (mode === "foot" || mode === "gliding") {
      const pPos = characters.mesh._localObject.position;
      const dUfo = pPos.distanceTo(ufoPos);
      const dBoat = pPos.distanceTo(boatPos);
      const dBike = pPos.distanceTo(bikePos);
      if (dBike <= BIKE_INTERACT_RADIUS && dBike <= dUfo && dBike <= dBoat) {
        if (mode === "gliding") stowGlider();
        enterBike();
      } else if (dUfo <= UFO_INTERACT_RADIUS && dUfo <= dBoat) {
        if (mode === "gliding") stowGlider();
        enterUfo();
      } else if (dBoat <= BOAT_INTERACT_RADIUS) {
        if (mode === "gliding") stowGlider();
        enterBoat();
      }
    }
  }

  function handleJumpOrGliderAction(pressed) {
    const controls = characters.mesh?._controls;
    if (!controls || !controls._enabled) return;
    if (mode === "ufo") {
      mobileAscendPressed = pressed;
      return;
    }
    if (mode === "boat") {
      if (pressed) exitBoat();
      return;
    }
    // No bicycle jumping logic! Space / Jump does nothing while riding the bicycle
    if (mode === "bike") {
      return;
    }
    if (!pressed) {
      gliderKeyLocked = false;
      controls._requestJump(false);
      return;
    }
    if (mode === "gliding") {
      if (!gliderKeyLocked) {
        gliderKeyLocked = true;
        stowGlider();
      }
      return;
    }
    // In air on foot? Deploy glider if high enough; otherwise standard jump!
    const localObj = characters.mesh._localObject;
    const clearance = getColliderFloorDistance(localObj.position, localObj.up);
    if (localObj.userData.medium === MEDIUMS.AIR && clearance >= GLIDER_DEPLOY_CLEARANCE) {
      if (!gliderKeyLocked) {
        gliderKeyLocked = true;
        if (deployGlider()) return;
      }
    }
    controls._requestJump(true);
  }

  function onKeyEvent(e) {
    const isDown = e.type === "keydown";
    if (e.code === "ControlLeft" || e.code === "ControlRight") {
      downPressed = isDown;
      return;
    }
    if (e.code === "KeyF" && isDown && !e.repeat) {
      handleInteractPress();
    }
  }

  events$1.on("keydown", onKeyEvent);
  events$1.on("keyup", onKeyEvent);

  if (window.__messengerControls && window.__messengerControls.bindVehicleActions) {
    window.__messengerControls.bindVehicleActions({
      onInteract: handleInteractPress,
      onJumpOrGlider: (isDown) => {
        mobileJumpOrGliderPressed = isDown;
        handleJumpOrGliderAction(isDown);
      },
      onDescend: (isDown) => {
        mobileDescendPressed = isDown;
      },
    });
  }

  function getMoveInputVector() {
    const controls = characters.mesh?._controls;
    if (!controls) return _v3.set(0, 0, 0);
    return controls._update();
  }

  function updateUfoFlight(ratio, inputVec) {
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    const { camLeft, camForward } = getCameraBasisHorizontal(localObj);

    ufoUp.copy(ufoPos).normalize();
    _prevUp.copy(ufoUp);
    projectTangentForward(ufoForward, ufoUp);
    _v2.copy(ufoForward);

    _v0.set(0, 0, 0);
    if (inputVec.lengthSq() > 1e-6) {
      _v0.addScaledVector(camLeft, inputVec.x).addScaledVector(camForward, inputVec.z);
      _v0.addScaledVector(ufoUp, -_v0.dot(ufoUp));
      if (_v0.lengthSq() > 1e-6) {
        const dirNorm = _v0.normalize();
        ufoVel.addScaledVector(dirNorm, 0.034 * ratio);
        ufoForward.lerp(dirNorm, math.lerpCoefFPS(0.16)).normalize();
        projectTangentForward(ufoForward, ufoUp);
      }
    }

    const damp = Math.pow(0.91, ratio);
    ufoVel.multiplyScalar(damp);
    ufoVel.addScaledVector(ufoUp, -ufoVel.dot(ufoUp));
    ufoVel.clampLength(0, 0.34);

    const ascendHeld = Boolean(characters.mesh._controls._jumpKeyLocked || mobileAscendPressed || mobileJumpOrGliderPressed);
    const descendHeld = Boolean(downPressed || mobileDescendPressed);
    const targetRadVel = (ascendHeld ? 0.2 : 0) - (descendHeld ? 0.2 : 0);
    ufoRadialVel = math.lerpFPS(ufoRadialVel, targetRadVel, 0.16);

    // Move radially & tangentially on planet sphere
    const nextR = math.clamp(ufoPos.length() + ufoRadialVel * ratio, WATER_RADIUS + 0.9, 95);
    ufoPos.addScaledVector(ufoVel, ratio);
    ufoPos.normalize().multiplyScalar(nextR);

    // Keep UFO safely above terrain/buildings
    ufoUp.copy(ufoPos).normalize();
    const groundR = getSurfaceHeightAtDir(ufoUp);
    const minHoverR = groundR + 0.95;
    if (ufoPos.length() < minHoverR) {
      ufoPos.normalize().multiplyScalar(minHoverR);
      if (ufoRadialVel < 0) ufoRadialVel = 0;
    }

    // Parallel-transport previous forward onto new sphere normal so rotationHorizontal has zero pole drift
    _ptQ.setFromUnitVectors(_prevUp, ufoUp);
    _v2.applyQuaternion(_ptQ);
    projectTangentForward(_v2, ufoUp);
    projectTangentForward(ufoForward, ufoUp);
    const deltaYaw = signedAngleAroundAxis(_v2, ufoForward, ufoUp);
    localObj.rotationHorizontal = (localObj.rotationHorizontal || 0) + deltaYaw;
    localObj.up.copy(ufoUp);
    localObj.position.copy(ufoPos);
    quatFromUpAndForward(ufoUp, ufoForward, localObj.quaternion);
    localObj.velocity.copy(ufoVel);
    localObj.velocityHorizontal = 0; // Silent inside UFO (prevents running animation & footstep sounds)
    localObj.userData.medium = MEDIUMS.AIR;
    localObj.userData.animation = 0;

    // Keep collisionPhysics synced so camera follow and exits never glitch
    physics._positionPrevPhysics.copy(localObj.position);
    physics._positionNextPhysics.copy(localObj.position);
    physics._rotationPrevPhysics = localObj.rotationHorizontal;
    physics._rotationNextPhysics = localObj.rotationHorizontal;
    physics._deltaRatioAccumulator = 0;
    physics._isMoving = ufoVel.lengthSq() > 1e-5;
    if (physics._isMoving && window.__messengerControls) {
      window.__messengerControls.notifyCharacterMoving();
    }
  }

  function updateBoatRide(ratio, inputVec) {
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    const { camLeft, camForward } = getCameraBasisHorizontal(localObj);

    boatUp.copy(boatPos).normalize();
    _prevUp.copy(boatUp);
    projectTangentForward(boatForward, boatUp);
    _v2.copy(boatForward);

    if (inputVec.lengthSq() > 1e-6) {
      _v0.set(0, 0, 0).addScaledVector(camLeft, inputVec.x).addScaledVector(camForward, inputVec.z);
      _v0.addScaledVector(boatUp, -_v0.dot(boatUp));
      if (_v0.lengthSq() > 1e-6) {
        _v0.normalize();
        boatForward.lerp(_v0, math.lerpCoefFPS(0.11)).normalize();
        projectTangentForward(boatForward, boatUp);
        boatSpeed.forward = math.lerpFPS(boatSpeed.forward, 0.2 * math.clamp(inputVec.length(), 0.2, 1.3), 0.14);
      }
    } else {
      boatSpeed.forward *= Math.pow(0.92, ratio);
    }

    // Probe shoreline ahead so boat stays in navigable ocean without mutating nextPos
    const nextPos = _v1.copy(boatPos).addScaledVector(boatForward, boatSpeed.forward * ratio);
    const probeNose = _v3.copy(nextPos).addScaledVector(boatForward, 1.35).normalize();
    const noseTerrainR = getSurfaceHeightAtDir(probeNose);
    const centerDir = _v0.copy(nextPos).normalize();
    const centerTerrainR = getSurfaceHeightAtDir(centerDir);

    if (noseTerrainR <= WATER_RADIUS + 0.08 && centerTerrainR <= WATER_RADIUS + 0.08) {
      boatPos.copy(nextPos).normalize().multiplyScalar(WATER_RADIUS);
    } else {
      // Gently deflect along shoreline instead of getting stuck
      boatSpeed.forward *= 0.45;
      const sideVec = _v3.crossVectors(boatUp, boatForward).normalize();
      const sidePos = _v0.copy(boatPos).addScaledVector(sideVec, 0.08 * ratio * Math.sign(inputVec.x || 1)).normalize();
      if (getSurfaceHeightAtDir(sidePos) <= WATER_RADIUS + 0.08) {
        boatPos.copy(sidePos).multiplyScalar(WATER_RADIUS);
      }
    }

    boatUp.copy(boatPos).normalize();
    _ptQ.setFromUnitVectors(_prevUp, boatUp);
    _v2.applyQuaternion(_ptQ);
    projectTangentForward(_v2, boatUp);
    projectTangentForward(boatForward, boatUp);
    const deltaYaw = signedAngleAroundAxis(_v2, boatForward, boatUp);
    localObj.rotationHorizontal = (localObj.rotationHorizontal || 0) + deltaYaw;
    localObj.up.copy(boatUp);
    localObj.position.copy(boatPos).addScaledVector(boatUp, 0.28);
    quatFromUpAndForward(boatUp, boatForward, localObj.quaternion);
    localObj.velocity.copy(boatForward).multiplyScalar(boatSpeed.forward);
    localObj.velocityHorizontal = 0; // Stand calmly on boat deck
    localObj.userData.medium = MEDIUMS.GROUND;
    localObj.userData.animation = 0;

    physics._positionPrevPhysics.copy(localObj.position);
    physics._positionNextPhysics.copy(localObj.position);
    physics._rotationPrevPhysics = localObj.rotationHorizontal;
    physics._rotationNextPhysics = localObj.rotationHorizontal;
    physics._deltaRatioAccumulator = 0;
    physics._isMoving = Math.abs(boatSpeed.forward) > 0.01;
    if (physics._isMoving && window.__messengerControls) {
      window.__messengerControls.notifyCharacterMoving();
    }
  }

  function updateGliding(ratio, inputVec) {
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    const { camLeft, camForward } = getCameraBasisHorizontal(localObj);

    const upVec = localObj.up;
    _prevUp.copy(upVec);
    projectTangentForward(gliderForward, upVec);
    _v2.copy(gliderForward);
    let steerTurn = 0;

    if (inputVec.lengthSq() > 1e-6) {
      _v0.set(0, 0, 0).addScaledVector(camLeft, inputVec.x).addScaledVector(camForward, inputVec.z);
      _v0.addScaledVector(upVec, -_v0.dot(upVec));
      if (_v0.lengthSq() > 1e-6) {
        _v0.normalize();
        steerTurn = math.clamp(signedAngleAroundAxis(gliderForward, _v0, upVec), -0.8, 0.8);
        gliderForward.lerp(_v0, math.lerpCoefFPS(0.095)).normalize();
        projectTangentForward(gliderForward, upVec);
        gliderHorizontalSpeed = math.lerpFPS(gliderHorizontalSpeed, 0.095, 0.08);
      }
    } else {
      gliderHorizontalSpeed = math.lerpFPS(gliderHorizontalSpeed, 0.055, 0.06);
    }

    gliderSteerRoll = math.lerpFPS(gliderSteerRoll, steerTurn * 0.36, 0.14);

    // Smooth, scenic Fortnite-style glide speed & gentle sink rate
    gliderHorizVel.copy(gliderForward).multiplyScalar(gliderHorizontalSpeed);
    gliderRadialVel = math.lerpFPS(gliderRadialVel, -0.022, 0.12);

    _v1.copy(gliderHorizVel).addScaledVector(upVec, gliderRadialVel).multiplyScalar(ratio);
    localObj.position.add(_v1);
    localObj.up.copy(localObj.position).normalize();
    _ptQ.setFromUnitVectors(_prevUp, localObj.up);
    _v2.applyQuaternion(_ptQ);
    projectTangentForward(_v2, localObj.up);
    projectTangentForward(gliderForward, localObj.up);
    const deltaYaw = signedAngleAroundAxis(_v2, gliderForward, localObj.up);
    localObj.rotationHorizontal = (localObj.rotationHorizontal || 0) + deltaYaw;
    quatFromUpAndForward(localObj.up, gliderForward, localObj.quaternion);

    // Perform capsule collision shapecast so player glides cleanly past walls/cliffs
    physics._isOnFloor = false;
    physics._performShapecast(localObj, 1);

    const groundDist = getColliderFloorDistance(localObj.position, localObj.up);
    const curR = localObj.position.length();
    if (physics._isOnFloor || groundDist < 0.22 || curR <= WATER_RADIUS - 0.15) {
      if (curR <= WATER_RADIUS - 0.15) {
        localObj.position.normalize().multiplyScalar(WATER_RADIUS - 0.12);
      }
      stowGlider();
      return;
    }

    localObj.velocity.copy(gliderHorizVel);
    localObj.velocityHorizontal = 0;
    localObj.userData.medium = MEDIUMS.AIR;
    physics._positionPrevPhysics.copy(localObj.position);
    physics._positionNextPhysics.copy(localObj.position);
    physics._rotationPrevPhysics = localObj.rotationHorizontal;
    physics._rotationNextPhysics = localObj.rotationHorizontal;
    physics._deltaRatioAccumulator = 0;
    physics._isMoving = true;
    if (window.__messengerControls) {
      window.__messengerControls.notifyCharacterMoving();
    }
  }

  function updateBikeRide(ratio, inputVec) {
    const localObj = characters.mesh._localObject;
    const physics = characters.mesh._collisionPhysics;
    const controls = characters.mesh._controls;

    bikeUp.copy(bikePos).normalize();
    _prevUp.copy(bikeUp);
    projectTangentForward(bikeForward, bikeUp);
    _v2.copy(bikeForward);

    // No jumping logic on bicycle
    physics._jumpRequested = false;

    // Camera-independent bicycle controls:
    //   inputVec.z: W / Up (+1) = pedal forward, S / Down (-1) = brake / reverse
    //   inputVec.x: A / Left (+1) = swing front wheel LEFT, D / Right (-1) = swing front wheel RIGHT
    // Map normalized circle inputs onto square axes so W+A / W+D keep full forward speed & full steer,
    // while holding A or D alone swings ONLY the front wheel/handlebars without moving the bike.
    const rawLen = Math.hypot(inputVec.x, inputVec.z);
    const maxAxis = Math.max(Math.abs(inputVec.x), Math.abs(inputVec.z));
    const axisScale = maxAxis > 1e-5 ? Math.min(1, rawLen) / maxAxis : 0;
    const throttleInput = math.clamp(inputVec.z * axisScale, -1, 1);
    const steerInput = math.clamp(inputVec.x * axisScale, -1, 1);

    const isSprinting = Boolean(
      controls?._sprintPressed || window.__messengerControls?.getJoystickState?.().sprint,
    );
    const maxFwdSpeed = isSprinting ? 0.112 : 0.088;
    const maxRevSpeed = 0.036;
    const MAX_STEER_RAD = 0.44;

    const targetSteer = steerInput * MAX_STEER_RAD;
    bikeSteerRad = math.lerpFPS(bikeSteerRad, targetSteer, 0.20);

    if (throttleInput > 0.05) {
      const targetSpeed = maxFwdSpeed * throttleInput;
      bikeSpeed = math.lerpFPS(bikeSpeed, targetSpeed, 0.08);
    } else if (throttleInput < -0.05) {
      if (bikeSpeed > 0.005) {
        bikeSpeed = math.lerpFPS(bikeSpeed, 0, 0.16);
      } else {
        const targetRev = -maxRevSpeed * Math.abs(throttleInput);
        bikeSpeed = math.lerpFPS(bikeSpeed, targetRev, 0.09);
      }
    } else {
      bikeSpeed *= Math.pow(0.955, ratio);
      if (Math.abs(bikeSpeed) < 0.0008) bikeSpeed = 0;
    }

    // Move along bikeForward & resolve terrain height + obstacles / walls
    _v1.copy(bikePos); // previous pos
    const prevR = bikePos.length();
    const desiredStep = bikeSpeed * ratio;

    // Advance candidate direction along sphere surface
    const targetPos = _v3.copy(bikePos).addScaledVector(bikeForward, desiredStep);
    const targetDir = _v0.copy(targetPos).normalize();

    // Sample terrain elevation ahead at target position
    let candidateRoadR = Math.max(WATER_RADIUS - 0.14, sampleRoadSurfaceNearRadius(targetDir, prevR));

    // Also check if front wheel has crested an elevated curb or riverbank ledge
    const probeFrontDir = _slopeFront.copy(targetDir).addScaledVector(bikeForward, 0.55).normalize();
    const probeFrontR = Math.max(WATER_RADIUS - 0.14, sampleRoadSurfaceNearRadius(probeFrontDir, candidateRoadR));
    if (probeFrontR > candidateRoadR && probeFrontR - candidateRoadR <= 0.85) {
      // Front wheel is already up on the ledge; assist roll-up so bottom bracket and pedals clear the lip
      candidateRoadR = Math.max(candidateRoadR, candidateRoadR + (probeFrontR - candidateRoadR) * 0.55);
    }

    const stepUp = candidateRoadR - prevR;
    const MAX_BIKE_STEP_UP = 0.75; // Curbs, riverbanks, steps, rocks can be climbed up to 0.75m (same as character auto-step)

    if (stepUp <= MAX_BIKE_STEP_UP) {
      // Rideable obstacle, curb, bank, ramp, or slope:
      // Place character capsule with step clearance (+0.42m) so small ground objects,
      // curb edges, and riverbank lips don't snag the bottom of the capsule,
      // while real walls, fences, and buildings (> 1m tall) still cleanly stop the bike.
      localObj.position.copy(targetDir).multiplyScalar(candidateRoadR + 0.42);
      localObj.up.copy(targetDir);
      physics._isOnFloor = true;
      physics._performShapecast(localObj, 1);

      // Project back to true road surface after wall resolution
      const resolvedDir = _v0.copy(localObj.position).normalize();
      const resolvedRoadR = Math.max(WATER_RADIUS - 0.14, sampleRoadSurfaceNearRadius(resolvedDir, candidateRoadR));
      bikeUp.copy(resolvedDir);
      bikePos.copy(resolvedDir).multiplyScalar(resolvedRoadR);
    } else {
      // Sheer wall or high cliff taller than 0.75m: perform standard wall shapecast at current height
      localObj.position.copy(targetDir).multiplyScalar(prevR);
      localObj.up.copy(targetDir);
      physics._isOnFloor = true;
      physics._performShapecast(localObj, 1);

      const resolvedDir = _v0.copy(localObj.position).normalize();
      bikeUp.copy(resolvedDir);
      const roadR = Math.max(WATER_RADIUS - 0.14, sampleRoadSurfaceNearRadius(bikeUp, prevR));
      bikePos.copy(bikeUp).multiplyScalar(roadR);
    }

    // Measure actual forward travel along road so wheels/pedals never spin when blocked by a wall
    const movedVec = _v0.subVectors(bikePos, _v1);
    const actualForwardDist = movedVec.dot(bikeForward);
    const progressRatio = desiredStep !== 0 ? actualForwardDist / desiredStep : 1;
    if (Math.abs(desiredStep) > 1e-4 && progressRatio < 0.2) {
      bikeSpeed *= 0.65;
    }

    // Ackermann bicycle steering: heading only turns while actually moving (so A/D alone won't turn/move bike)
    if (Math.abs(actualForwardDist) > 1e-5 && Math.abs(bikeSteerRad) > 1e-4) {
      const turnStep = (actualForwardDist / Math.max(0.55, BIKE_WHEELBASE)) * Math.tan(bikeSteerRad) * 1.45;
      bikeForward.applyAxisAngle(bikeUp, math.clamp(turnStep, -0.095 * ratio, 0.095 * ratio));
      projectTangentForward(bikeForward, bikeUp);
    }

    const speedNorm = math.clamp(Math.abs(bikeSpeed) / maxFwdSpeed, 0, 1);
    const travelSign = bikeSpeed >= 0 ? 1 : -1;
    const targetBank = math.clamp(-bikeSteerRad * 0.48 * speedNorm * travelSign, -0.24, 0.24);
    bikeBankRad = math.lerpFPS(bikeBankRad, targetBank, 0.16);

    const roadR = bikePos.length();

    // Probe road elevation ahead & behind for natural uphill/downhill bicycle pitch
    const frontR = sampleRoadSurfaceNearRadius(
      _slopeFront.copy(bikePos).addScaledVector(bikeForward, 0.55).normalize(),
      roadR,
    );
    const backR = sampleRoadSurfaceNearRadius(
      _slopeBack.copy(bikePos).addScaledVector(bikeForward, -0.55).normalize(),
      roadR,
    );
    const rawPitch = math.clamp(Math.atan2(frontR - backR, 1.1), -0.45, 0.45);
    bikePitchRad = math.lerpFPS(bikePitchRad, rawPitch, 0.24);

    // Spin wheels & drive crank/pedals/belt strictly in proportion to distance rolled
    const wheelDelta = actualForwardDist / BIKE_WHEEL_RADIUS;
    bikeWheelRad += wheelDelta;
    bikeCrankRad += wheelDelta / 2.75; // Gear ratio 2.75

    // Parallel-transport previous forward onto new sphere normal for smooth camera tracking
    _ptQ.setFromUnitVectors(_prevUp, bikeUp);
    _v2.applyQuaternion(_ptQ);
    projectTangentForward(_v2, bikeUp);
    projectTangentForward(bikeForward, bikeUp);
    const deltaYaw = signedAngleAroundAxis(_v2, bikeForward, bikeUp);
    localObj.rotationHorizontal = (localObj.rotationHorizontal || 0) + deltaYaw;
    localObj.up.copy(bikeUp);
    localObj.position.copy(bikePos);
    quatFromUpAndForward(bikeUp, bikeForward, localObj.quaternion);
    localObj.velocity.copy(bikeForward).multiplyScalar(bikeSpeed);
    localObj.velocityHorizontal = 0; // Suppress foot-walking/running blend & footsteps while riding
    localObj.userData.medium = MEDIUMS.GROUND;
    localObj.userData.animation = 0;

    physics._positionPrevPhysics.copy(localObj.position);
    physics._positionNextPhysics.copy(localObj.position);
    physics._rotationPrevPhysics = localObj.rotationHorizontal;
    physics._rotationNextPhysics = localObj.rotationHorizontal;
    physics._deltaRatioAccumulator = 0;
    physics._isMoving = Math.abs(bikeSpeed) > 0.004;
    if (physics._isMoving && window.__messengerControls) {
      window.__messengerControls.notifyCharacterMoving();
    }
  }

  function updateFootSwimSafety() {
    const localObj = characters.mesh?._localObject;
    const physics = characters.mesh?._collisionPhysics;
    if (!localObj || !physics || mode !== "foot") return;
    // Gentle buoyancy when wading into deep ocean so player doesn't get trapped on deep seabed
    const minSwimR = WATER_RADIUS - 0.92;
    const r = localObj.position.length();
    if (r < minSwimR) {
      localObj.position.normalize().multiplyScalar(minSwimR);
      physics._positionPrevPhysics.copy(localObj.position);
      physics._positionNextPhysics.copy(localObj.position);
      const radV = physics._velocityPhysics.dot(localObj.up);
      if (radV < 0) {
        physics._velocityPhysics.addScaledVector(localObj.up, -radV * 0.9);
      }
      physics._isOnFloor = true;
      localObj.userData.medium = MEDIUMS.GROUND;
    }
  }

  function syncHudState(clearance) {
    const hud = window.__messengerControls;
    if (!hud || !hud.setVehicleHudState) return;
    const pPos = characters.mesh?._localObject?.position;
    if (!pPos) return;

    const dUfo = pPos.distanceTo(ufoPos);
    const dBoat = pPos.distanceTo(boatPos);
    const dBike = pPos.distanceTo(bikePos);

    let promptType = null;
    if (mode === "ufo") {
      promptType = "ufo-pilot";
    } else if (mode === "boat") {
      promptType = "boat-ride";
    } else if (mode === "bike") {
      promptType = "bike-ride";
    } else if (mode === "gliding") {
      promptType = "gliding";
    } else if (dBike <= BIKE_INTERACT_RADIUS && dBike <= dUfo && dBike <= dBoat) {
      promptType = "near-bike";
    } else if (dUfo <= UFO_INTERACT_RADIUS && dUfo <= dBoat) {
      promptType = "near-ufo";
    } else if (dBoat <= BOAT_INTERACT_RADIUS) {
      promptType = "near-boat";
    } else if (
      characters.mesh._localObject.userData.medium === MEDIUMS.AIR &&
      clearance >= GLIDER_DEPLOY_CLEARANCE
    ) {
      promptType = "can-glide";
    }

    hud.setVehicleHudState({
      mode,
      promptType,
      canInteract:
        promptType === "near-bike" ||
        promptType === "near-ufo" ||
        promptType === "near-boat" ||
        mode === "ufo" ||
        mode === "boat" ||
        mode === "bike",
      canGlide: promptType === "can-glide" || mode === "gliding",
      trText,
    });
  }

  function update() {
    if (!characters.mesh || !characters.mesh._charactersUpdate) return;
    const ratio = math.deltaRatio();
    const localObj = characters.mesh._localObject;
    const controls = characters.mesh._controls;

    // Detect unexpected respawn/teleport on foot or finish multi-frame spawn settling
    if (mode === "foot") {
      if (hasTrackedFootPos && localObj.position.distanceTo(lastTrackedFootPos) > 8.5) {
        scheduleBikeRespawnPlacement();
      } else if (pendingBikePlacementFrames > 0) {
        pendingBikePlacementFrames--;
        if (localObj.position.distanceTo(lastPlacePlayerPos) < 0.85) {
          placeBikeInFrontOfPlayer();
        }
      }
      lastTrackedFootPos.copy(localObj.position);
      hasTrackedFootPos = true;
    } else {
      // While gliding or inside any vehicle, keep lastTrackedFootPos synced so landing/exiting never triggers bike respawn
      lastTrackedFootPos.copy(localObj.position);
      hasTrackedFootPos = true;
      pendingBikePlacementFrames = 0;
    }

    // Smoothly blend camera bonus distance when in Boat, UFO, Bike, or Hang Glider
    if (scene.camera?.isFollowCamera) {
      extraCamRadius.current = math.lerpFPS(extraCamRadius.current, extraCamRadius.target, 0.12);
      scene.camera.additionalSpherical.radius = extraCamRadius.current;
    }

    if (controls._enabled && (mode === "ufo" || mode === "boat" || mode === "gliding" || mode === "bike")) {
      const inputVec = getMoveInputVector();
      if (mode === "ufo") {
        updateUfoFlight(ratio, inputVec);
      } else if (mode === "boat") {
        updateBoatRide(ratio, inputVec);
      } else if (mode === "gliding") {
        updateGliding(ratio, inputVec);
      } else if (mode === "bike") {
        updateBikeRide(ratio, inputVec);
      }
    } else {
      updateFootSwimSafety();
    }

    // Animate Glider blend + sync HangGlider mesh to character
    const targetBlend = mode === "gliding" ? 1 : 0;
    gliderBlend = math.lerpFPS(gliderBlend, targetBlend, mode === "gliding" ? 0.24 : 0.3);
    if (gliderBlend > 0.01) {
      gliderMesh.visible = true;
      const pop = math.clamp(gliderBlend * 1.05, 0.08, 1);
      gliderMesh.scale.setScalar(pop);
      gliderMesh.position.copy(localObj.position);
      gliderMesh.quaternion.copy(localObj.quaternion);
      if (mode === "gliding") {
        _q0.setFromAxisAngle(_upRef, 0);
        _q1.setFromAxisAngle(_zAxisRef, gliderSteerRoll);
        gliderMesh.quaternion.multiply(_q1);
      }
    } else {
      gliderMesh.visible = false;
    }

    applyVehicleMatrices(renderInfo.time);

    const clearance = mode === "foot" ? getColliderFloorDistance(localObj.position, localObj.up) : 0;
    syncHudState(clearance);
  }

  return {
    get mode() {
      return mode;
    },
    isCollisionBypassed() {
      return mode === "ufo" || mode === "boat" || mode === "gliding" || mode === "bike";
    },
    onPlayerRespawn: scheduleBikeRespawnPlacement,
    handleJumpOrGliderAction,
    applyGliderSkeletonPose,
    update,
    dispose() {
      restoreCameraVerticalLimits();
      events$1.off("keydown", onKeyEvent);
      events$1.off("keyup", onKeyEvent);
    },
  };
}
