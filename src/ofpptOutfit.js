/**
 * OFPPT Lab Coat outfit builder and procedural texture generator.
 * Uses Three.js primitives passed from App3D so we share the exact runtime classes.
 */

/**
 * Extracts the long lab-coat geometry from Messenger's `top4.drc`, stripping out
 * the crossbody strap, messenger bag, bag buckle, and raised trench chest flaps/buttons
 * so the character wears a clean white coat with zero backpack/bag by default.
 */
export function buildOfpptLabCoatGeometry(top4Geo, { BufferAttribute, BufferGeometry }) {
  const posAttr = top4Geo.getAttribute("position");
  const indexAttr = top4Geo.getIndex();
  const pos = posAttr.array;
  const indices = indexAttr.array;
  const vertCount = posAttr.count;

  const parent = new Int32Array(vertCount);
  for (let i = 0; i < vertCount; i++) parent[i] = i;

  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const posKeyMap = new Map();
  for (let i = 0; i < vertCount; i++) {
    const k = `${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)}`;
    const prev = posKeyMap.get(k);
    if (prev !== undefined) union(i, prev);
    else posKeyMap.set(k, i);
  }
  for (let i = 0; i < indices.length; i += 3) {
    union(indices[i], indices[i + 1]);
    union(indices[i + 1], indices[i + 2]);
  }

  const comps = new Map();
  for (let i = 0; i < vertCount; i++) {
    const r = find(i);
    let list = comps.get(r);
    if (!list) {
      list = [];
      comps.set(r, list);
    }
    list.push(i);
  }

  const keepVert = new Uint8Array(vertCount);
  const isButtonVert = new Uint8Array(vertCount);

  for (const verts of comps.values()) {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let k = 0; k < verts.length; k++) {
      const v = verts[k];
      const x = pos[v * 3];
      const y = pos[v * 3 + 1];
      const z = pos[v * 3 + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }

    const isBagOrStrap =
      verts.length === 80 ||
      (minX > 0.04 && maxZ > 0.16) ||
      (verts.length === 4 && minX > 0.14);

    const midX = (minX + maxX) * 0.5;
    const isChestFlap =
      (verts.length === 6 || verts.length === 12) &&
      minY > 1.09 &&
      maxY < 1.20 &&
      Math.abs(midX) > 0.035;

    if (isBagOrStrap || isChestFlap) continue;

    const isFrontButton = verts.length === 6;
    for (let k = 0; k < verts.length; k++) {
      const v = verts[k];
      keepVert[v] = 1;
      if (isFrontButton) isButtonVert[v] = 1;
    }
  }

  const remap = new Int32Array(vertCount).fill(-1);
  let newVertCount = 0;
  for (let i = 0; i < vertCount; i++) {
    if (keepVert[i]) remap[i] = newVertCount++;
  }

  const keptTris = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]];
    const b = remap[indices[i + 1]];
    const c = remap[indices[i + 2]];
    if (a !== -1 && b !== -1 && c !== -1) {
      keptTris.push(a, b, c);
    }
  }

  const outGeo = new BufferGeometry();
  for (const attrName of Object.keys(top4Geo.attributes)) {
    const srcAttr = top4Geo.getAttribute(attrName);
    const itemSize = srcAttr.itemSize;
    const srcArr = srcAttr.array;
    const dstArr = new srcArr.constructor(newVertCount * itemSize);

    let dstIdx = 0;
    for (let i = 0; i < vertCount; i++) {
      if (!keepVert[i]) continue;
      if (attrName === "uv") {
        // Negative UV.y flags the shader to render the custom OFPPT white lab coat;
        // UV.x distinguishes coat fabric (0.25) from front buttons (0.75).
        dstArr[dstIdx * 2] = isButtonVert[i] ? 0.75 : 0.25;
        dstArr[dstIdx * 2 + 1] = -1.5;
      } else {
        for (let c = 0; c < itemSize; c++) {
          dstArr[dstIdx * itemSize + c] = srcArr[i * itemSize + c];
        }
      }
      dstIdx++;
    }
    outGeo.setAttribute(attrName, new BufferAttribute(dstArr, itemSize, srcAttr.normalized));
  }

  const IndexArray = newVertCount >= 65535 ? Uint32Array : Uint16Array;
  outGeo.setIndex(new BufferAttribute(new IndexArray(keptTris), 1));
  return outGeo;
}

/**
 * Draws the three interlocking hollow diamonds (Green, Grey, Blue)
 * above serif blue "OFPPT" lettering, matching the reference lab coat.
 */
function drawOfpptEmblem(ctx, cx, cy, totalWidth) {
  const step = totalWidth * 0.275;
  const outerR = totalWidth * 0.21;
  const strokeW = outerR * 0.36;
  const r = outerR - strokeW * 0.5;
  const centersX = [cx - step, cx, cx + step];
  const diamondY = cy - totalWidth * 0.14;
  const colors = ["#2E9B5E", "#7B8289", "#254D8D"];

  const strokeDiamond = (x, y, color) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.lineWidth = strokeW;
    ctx.lineJoin = "miter";
    ctx.strokeStyle = color;
    ctx.stroke();
  };

  for (let i = 0; i < 3; i++) {
    strokeDiamond(centersX[i], diamondY, colors[i]);
  }

  // Interlock weave: upper-right leg of left diamond overlaps upper-left leg of next diamond
  for (let i = 0; i < 2; i++) {
    const xA = centersX[i];
    const xB = centersX[i + 1];
    const midX = (xA + xB) * 0.5;

    ctx.save();
    ctx.beginPath();
    ctx.rect(midX - outerR * 0.55, diamondY - outerR * 1.15, outerR * 1.1, outerR * 1.15);
    ctx.clip();
    strokeDiamond(xA, diamondY, colors[i]);
    ctx.restore();
  }

  const fontSize = Math.round(totalWidth * 0.255);
  ctx.fillStyle = "#254D8D";
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", Times, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("OFPPT", cx, diamondY + outerR + totalWidth * 0.045);
}

let cachedCoatTextures = null;

/**
 * Generates and caches crisp 512x512 sRGB Textures for the front and back
 * of the OFPPT lab coat.
 */
export function getOfpptCoatTextures({ Texture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace }) {
  if (cachedCoatTextures) return cachedCoatTextures;

  const coatWhite = "#F4F6F9";
  const seamLine = "#CFD7E2";
  const softShadow = "#E5EAF1";

  // 1. BACK TEXTURE: lPos.x in [-0.155, +0.155], lPos.y in [0.71, 1.29]
  const backCanvas = document.createElement("canvas");
  backCanvas.width = 512;
  backCanvas.height = 512;
  const bCtx = backCanvas.getContext("2d");
  bCtx.fillStyle = coatWhite;
  bCtx.fillRect(0, 0, 512, 512);

  // Subtle center back vent seam at bottom hem
  bCtx.strokeStyle = seamLine;
  bCtx.lineWidth = 3;
  bCtx.beginPath();
  bCtx.moveTo(256, 395);
  bCtx.lineTo(256, 512);
  bCtx.stroke();

  // Large OFPPT logo across upper-mid back
  drawOfpptEmblem(bCtx, 256, 175, 340);

  const tOfpptBack = new Texture(backCanvas);
  tOfpptBack.colorSpace = SRGBColorSpace;
  tOfpptBack.minFilter = LinearMipmapLinearFilter;
  tOfpptBack.magFilter = LinearFilter;
  tOfpptBack.anisotropy = 4;
  tOfpptBack.needsUpdate = true;

  // 2. FRONT TEXTURE: lPos.x in [-0.16, +0.16], lPos.y in [0.70, 1.30]
  const frontCanvas = document.createElement("canvas");
  frontCanvas.width = 512;
  frontCanvas.height = 512;
  const fCtx = frontCanvas.getContext("2d");
  fCtx.fillStyle = coatWhite;
  fCtx.fillRect(0, 0, 512, 512);

  const xToPx = (x) => (0.5 + x / 0.32) * 512;
  const yToPx = (y) => (1 - (y - 0.70) / 0.60) * 512;

  // Center button placket strip & subtle vertical seam lines
  const placketLeft = xToPx(-0.016);
  const placketRight = xToPx(0.016);
  const placketTop = yToPx(1.20);
  fCtx.fillStyle = "#FAFBFD";
  fCtx.fillRect(placketLeft, placketTop, placketRight - placketLeft, 512 - placketTop);
  fCtx.strokeStyle = seamLine;
  fCtx.lineWidth = 2.5;
  fCtx.beginPath();
  fCtx.moveTo(placketLeft, placketTop);
  fCtx.lineTo(placketLeft, 512);
  fCtx.moveTo(placketRight, placketTop);
  fCtx.lineTo(placketRight, 512);
  fCtx.stroke();

  // Notched lapel crease lines framing V-neck
  fCtx.strokeStyle = seamLine;
  fCtx.lineWidth = 3;
  fCtx.beginPath();
  fCtx.moveTo(xToPx(-0.068), yToPx(1.26));
  fCtx.lineTo(xToPx(-0.016), yToPx(1.18));
  fCtx.moveTo(xToPx(0.068), yToPx(1.26));
  fCtx.lineTo(xToPx(0.016), yToPx(1.18));
  fCtx.stroke();

  const drawPocket = (xMin, xMax, yBottom, yTop) => {
    const px = xToPx(xMin);
    const py = yToPx(yTop);
    const pw = xToPx(xMax) - px;
    const ph = yToPx(yBottom) - py;
    const rad = Math.min(pw, ph) * 0.1;

    fCtx.save();
    fCtx.beginPath();
    fCtx.moveTo(px, py);
    fCtx.lineTo(px + pw, py);
    fCtx.lineTo(px + pw, py + ph - rad);
    fCtx.quadraticCurveTo(px + pw, py + ph, px + pw - rad, py + ph);
    fCtx.lineTo(px + rad, py + ph);
    fCtx.quadraticCurveTo(px, py + ph, px, py + ph - rad);
    fCtx.closePath();

    fCtx.fillStyle = "#F8FAFC";
    fCtx.fill();
    fCtx.lineWidth = 3;
    fCtx.strokeStyle = seamLine;
    fCtx.stroke();

    fCtx.fillStyle = softShadow;
    fCtx.fillRect(px + 2, py + 2, pw - 4, Math.max(4, ph * 0.12));
    fCtx.restore();
    return { cx: px + pw * 0.5, cy: py + ph * 0.56, w: pw, h: ph };
  };

  // Left chest pocket (wearer's left = +X) with small OFPPT emblem
  const chest = drawPocket(0.042, 0.122, 1.05, 1.168);
  drawOfpptEmblem(fCtx, chest.cx, chest.cy + chest.h * 0.05, chest.w * 0.78);

  // Two lower front patch pockets
  drawPocket(-0.132, -0.054, 0.75, 0.89);
  drawPocket(0.054, 0.132, 0.75, 0.89);

  const tOfpptFront = new Texture(frontCanvas);
  tOfpptFront.colorSpace = SRGBColorSpace;
  tOfpptFront.minFilter = LinearMipmapLinearFilter;
  tOfpptFront.magFilter = LinearFilter;
  tOfpptFront.anisotropy = 4;
  tOfpptFront.needsUpdate = true;

  cachedCoatTextures = { tOfpptBack, tOfpptFront };
  return cachedCoatTextures;
}
