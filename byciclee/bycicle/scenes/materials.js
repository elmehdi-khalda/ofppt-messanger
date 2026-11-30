/**
 * materials.js — Lightweight PBR Material Library & Geometry Merger for the Bicycle.
 */

import * as THREE from "../vendor/three.module.js";
import { GBIKE_COLORS } from "../contract.js";
import { createMulberry32 } from "../rig/kin.js";

export function mergeStaticGeometries(geometries, includeColors = false, disposeInputs = true) {
  if (!geometries || geometries.length === 0) {
    return new THREE.BufferGeometry();
  }
  const expanded = [];
  let totalVerts = 0;

  for (const src of geometries) {
    if (!src) continue;
    const g = src.index ? src.toNonIndexed() : src;
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    expanded.push({ g, src });
    totalVerts += g.attributes.position.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  const colArr = includeColors ? new Float32Array(totalVerts * 3) : null;

  let vOffset = 0;
  for (const { g, src } of expanded) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const col = includeColors ? g.attributes.color : null;
    const count = pos.count;

    if (
      !pos.isInterleavedBufferAttribute &&
      pos.array instanceof Float32Array &&
      pos.itemSize === 3 &&
      !norm.isInterleavedBufferAttribute &&
      norm.array instanceof Float32Array &&
      norm.itemSize === 3
    ) {
      posArr.set(pos.array.subarray(0, count * 3), vOffset * 3);
      normArr.set(norm.array.subarray(0, count * 3), vOffset * 3);
      if (uv && !uv.isInterleavedBufferAttribute && uv.array instanceof Float32Array && uv.itemSize === 2) {
        uvArr.set(uv.array.subarray(0, count * 2), vOffset * 2);
      }
      if (colArr) {
        if (col && !col.isInterleavedBufferAttribute && col.array instanceof Float32Array && col.itemSize >= 3) {
          if (col.itemSize === 3) {
            colArr.set(col.array.subarray(0, count * 3), vOffset * 3);
          } else {
            for (let i = 0; i < count; i++) {
              const i3 = (vOffset + i) * 3;
              colArr[i3] = col.getX(i);
              colArr[i3 + 1] = col.getY(i);
              colArr[i3 + 2] = col.getZ(i);
            }
          }
        } else {
          colArr.fill(1, vOffset * 3, (vOffset + count) * 3);
        }
      }
    } else {
      for (let i = 0; i < count; i++) {
        const i3 = (vOffset + i) * 3;
        const i2 = (vOffset + i) * 2;
        posArr[i3] = pos.getX(i);
        posArr[i3 + 1] = pos.getY(i);
        posArr[i3 + 2] = pos.getZ(i);
        normArr[i3] = norm.getX(i);
        normArr[i3 + 1] = norm.getY(i);
        normArr[i3 + 2] = norm.getZ(i);
        if (uv) {
          uvArr[i2] = uv.getX(i);
          uvArr[i2 + 1] = uv.getY(i);
        }
        if (colArr) {
          colArr[i3] = col ? col.getX(i) : 1;
          colArr[i3 + 1] = col ? col.getY(i) : 1;
          colArr[i3 + 2] = col ? col.getZ(i) : 1;
        }
      }
    }
    vOffset += count;
    if (g !== src) g.dispose();
    if (disposeInputs) src.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  if (colArr) {
    merged.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
  }
  return merged;
}

export function compactRigidGroupMeshes(rootGroup, stopGroups = new Set(), skipMeshes = new Set()) {
  if (!rootGroup) return;
  rootGroup.updateMatrixWorld(true);

  const buckets = new Map();
  function walk(node) {
    for (const child of node.children) {
      if (stopGroups.has(child)) continue;
      if (
        child.isMesh &&
        !child.isInstancedMesh &&
        child.children.length === 0 &&
        !skipMeshes.has(child) &&
        !child.material?.vertexColors
      ) {
        const mat = child.material;
        if (!buckets.has(mat)) buckets.set(mat, []);
        buckets.get(mat).push(child);
      } else if (child.children && child.children.length > 0) {
        walk(child);
      }
    }
  }
  walk(rootGroup);

  for (const [, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const leadIdx = meshes.findIndex((m) => m.parent === rootGroup);
    if (leadIdx > 0) {
      const [directLead] = meshes.splice(leadIdx, 1);
      meshes.unshift(directLead);
    }
    const lead = meshes[0];
    const invLeadWorld = lead.matrixWorld.clone().invert();
    const geoms = [lead.geometry.clone()];
    const toDispose = new Set([lead.geometry]);
    let castShadow = Boolean(lead.castShadow);
    let receiveShadow = Boolean(lead.receiveShadow);
    let totalSubParts = lead.userData?.logicalSubParts || 1;

    for (let k = 1; k < meshes.length; k++) {
      const m = meshes[k];
      toDispose.add(m.geometry);
      const relMat = invLeadWorld.clone().multiply(m.matrixWorld);
      const gClone = m.geometry.clone();
      gClone.applyMatrix4(relMat);
      if (relMat.determinant() < 0) {
        const gNonIdx = gClone.index ? gClone.toNonIndexed() : gClone;
        const pos = gNonIdx.attributes.position;
        const norm = gNonIdx.attributes.normal;
        const uv = gNonIdx.attributes.uv;
        for (let i = 0; i < pos.count; i += 3) {
          for (const attr of [pos, norm, uv]) {
            if (!attr) continue;
            const itemSize = attr.itemSize;
            for (let c = 0; c < itemSize; c++) {
              const tmp = attr.array[(i + 1) * itemSize + c];
              attr.array[(i + 1) * itemSize + c] = attr.array[(i + 2) * itemSize + c];
              attr.array[(i + 2) * itemSize + c] = tmp;
            }
          }
        }
        geoms.push(gNonIdx);
        if (gNonIdx !== gClone) gClone.dispose();
      } else {
        geoms.push(gClone);
      }
      if (m.castShadow) castShadow = true;
      if (m.receiveShadow) receiveShadow = true;
      totalSubParts += m.userData?.logicalSubParts || 1;
      if (m.parent) m.parent.remove(m);
    }

    lead.geometry = mergeStaticGeometries(geoms, false, true);
    lead.castShadow = castShadow;
    lead.receiveShadow = receiveShadow;
    lead.userData = { ...lead.userData, logicalSubParts: totalSubParts };
    for (const oldG of toDispose) {
      oldG.dispose();
    }
  }
}

function createMicroNoiseTexture(seed, lo = 210, hi = 250) {
  const rng = createMulberry32(seed);
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(lo + rng() * (hi - lo));
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}

export function createMaterialLibrary() {
  const rubberRough = createMicroNoiseTexture(0x2a149911, 200, 245);

  return {
    gbikeFrameRed: new THREE.MeshPhysicalMaterial({
      color: GBIKE_COLORS.frameRed,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.9,
    }),
    gbikeForkBlue: new THREE.MeshPhysicalMaterial({
      color: GBIKE_COLORS.forkBlue,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.9,
    }),
    gbikeYellow: new THREE.MeshPhysicalMaterial({
      color: GBIKE_COLORS.fenderRimYellow,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.9,
    }),
    gbikeGreen: new THREE.MeshPhysicalMaterial({
      color: GBIKE_COLORS.rearFenderGreen,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.9,
    }),
    gbikeChrome: new THREE.MeshStandardMaterial({
      color: "#e6ecf2",
      roughness: 0.20,
      metalness: 0.88,
      envMapIntensity: 1.2,
    }),
    gbikeAlloy: new THREE.MeshStandardMaterial({
      color: "#d4dce6",
      roughness: 0.26,
      metalness: 0.84,
      envMapIntensity: 1.1,
    }),
    gbikeChainSteel: new THREE.MeshStandardMaterial({
      color: "#4a5360",
      roughness: 0.34,
      metalness: 0.80,
      envMapIntensity: 1.0,
    }),
    gbikeChainRoller: new THREE.MeshStandardMaterial({
      color: "#9aa6b5",
      roughness: 0.26,
      metalness: 0.85,
      envMapIntensity: 1.05,
    }),
    gbikeBrass: new THREE.MeshStandardMaterial({
      color: "#c8a236",
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.1,
    }),
    gbikeTireRubber: new THREE.MeshStandardMaterial({
      color: "#22252a",
      roughnessMap: rubberRough,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.28,
    }),
    gbikeCruiserTire: new THREE.MeshStandardMaterial({
      color: "#E4DCC8",
      roughnessMap: rubberRough,
      roughness: 0.82,
      metalness: 0.0,
    }),
    gbikeWhitewall: new THREE.MeshStandardMaterial({
      color: "#EDE6D8",
      roughness: 0.80,
      metalness: 0.0,
    }),
    gbikeSaddleLeather: new THREE.MeshStandardMaterial({
      color: "#212328",
      roughness: 0.62,
      metalness: 0.04,
    }),
    gbikeBasketLiner: new THREE.MeshStandardMaterial({
      color: GBIKE_COLORS.basketCharcoal,
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    reflectorRuby: new THREE.MeshStandardMaterial({
      color: "#dc2626",
      emissive: "#450a0a",
      emissiveIntensity: 0.14,
      roughness: 0.28,
      metalness: 0.15,
    }),
    reflectorAmber: new THREE.MeshStandardMaterial({
      color: "#f59e0b",
      emissive: "#451a03",
      emissiveIntensity: 0.12,
      roughness: 0.30,
      metalness: 0.15,
    }),
    reflectorWhite: new THREE.MeshStandardMaterial({
      color: "#f8fafc",
      roughness: 0.24,
      metalness: 0.18,
    }),
  };
}
