/**
 * core.js — Bicycle-Only 3D Scene in an Empty White World with Rider Hand/Leg/Pedal Attachment Rig.
 *
 * Implements:
 *   - Pure seamless white empty ground (`#ffffff` background + matching fog + directional `ShadowMaterial`)
 *   - Optional ultra-subtle 2m reference grid (`[G]` toggle) snapped cleanly to world grid increments
 *   - Studio `PMREMGenerator` light-box IBL reflections for metallic bike rims, spokes, bell & paint
 *   - `GBikeRig` (Priority V9 GLB + seamless procedural fallback)
 *   - `RiderAttachmentRig` (live hand grips on handlebars, seated saddle/hips, pedal foot locks,
 *     ankling & 2-bone `+alpha` IK, plus visual guide overlay in `[X]` X-Ray mode)
 *   - Drivable `BikeDriveController` (WASD / Arrows / Shift / Space / B / R)
 *   - 4 Camera Modes (`chase`, `orbit`, `drivetrain`, `overhead`)
 *   - Software WebGL guard (`isSoftwareRenderer`) for pixelRatio, MSAA & shadow resolution
 */

import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";
import {
  DEFAULT_GBIKE_VARIANT,
  DEMO_ACTIONS,
  DEMO_EVENTS,
  bus,
  state,
  dispatchAction,
  parseInitialUrlFlags,
} from "./contract.js";
import { createMaterialLibrary } from "./scenes/materials.js";
import { GBikeRig } from "./rig/gbike_rig.js";
import { RiderAttachmentRig } from "./rig/rider_attachment.js";
import { BikeDriveController } from "./game/world_nav_and_story.js";
import { GameAudioEngine } from "./audio/game_audio.js";
import { decodePriorityGbikeV9Glb } from "./assets/glb/priority_gbike_v9_glb.js";

const _up = new THREE.Vector3(0, 1, 0);
const _heroFwd = new THREE.Vector3(0, 0, -1);
const _heroRight = new THREE.Vector3(1, 0, 0);
const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _camRightBasis = new THREE.Vector3();
const _camUpBasis = new THREE.Vector3();
const _camFwdBasis = new THREE.Vector3();
const _heroDelta = new THREE.Vector3();
const _orbitOffset = new THREE.Vector3();

function detectSoftwareWebGLRenderer() {
  try {
    if (typeof document === "undefined") return false;
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const gl =
      probe.getContext("webgl2", { antialias: false }) ||
      probe.getContext("webgl", { antialias: false });
    if (!gl) return false;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = String(
      (dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) ||
        gl.getParameter(gl.RENDERER) ||
        ""
    );
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|Software|Basic Render Driver/i.test(rendererStr);
  } catch {
    return false;
  }
}

async function loadPriorityGbikeGlbScene(loader) {
  let raw = null;
  if (
    typeof window !== "undefined" &&
    (window.location?.protocol === "http:" || window.location?.protocol === "https:") &&
    typeof fetch === "function"
  ) {
    const urls = [
      "./assets/glb/priority_gbike_v9.glb",
      "https://www.gstatic.com/aistudio/starter-apps/pelican-campus/priority_gbike_v9.glb",
    ];
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: "force-cache" });
        if (res && res.ok) {
          const buf = await res.arrayBuffer();
          if (buf && buf.byteLength >= 16 && new DataView(buf).getUint32(0, true) === 0x46546c67) {
            raw = new Uint8Array(buf);
            break;
          }
        }
      } catch {
        raw = null;
      }
    }
  }

  if (!raw) {
    try {
      raw = await decodePriorityGbikeV9Glb();
    } catch {
      return null;
    }
  }
  if (!raw) return null;

  const arrayBuf =
    raw instanceof ArrayBuffer
      ? raw
      : raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength
        ? raw.buffer
        : raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

  return new Promise((resolve) => {
    try {
      loader.parse(
        arrayBuf,
        "",
        (gltf) => resolve(gltf?.scene || null),
        () => resolve(null)
      );
    } catch {
      resolve(null);
    }
  });
}

function buildWhiteStudioEnvScene() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#f4f6f9");

  const softboxMatTop = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const softboxMatSide = new THREE.MeshBasicMaterial({ color: "#eef2f7" });
  const bounceFloorMat = new THREE.MeshBasicMaterial({ color: "#dbe2ec" });

  const topBox = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), softboxMatTop);
  topBox.position.set(0, 7, 0);
  topBox.rotation.x = Math.PI * 0.5;
  envScene.add(topBox);

  const keyBox = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), softboxMatTop);
  keyBox.position.set(-7, 5, 6);
  keyBox.lookAt(0, 0, 0);
  envScene.add(keyBox);

  const rimBox = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), softboxMatSide);
  rimBox.position.set(8, 4, -7);
  rimBox.lookAt(0, 0, 0);
  envScene.add(rimBox);

  const floorBox = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), bounceFloorMat);
  floorBox.position.set(0, -4, 0);
  floorBox.rotation.x = -Math.PI * 0.5;
  envScene.add(floorBox);

  return {
    envScene,
    dispose() {
      topBox.geometry.dispose();
      keyBox.geometry.dispose();
      rimBox.geometry.dispose();
      floorBox.geometry.dispose();
      softboxMatTop.dispose();
      softboxMatSide.dispose();
      bounceFloorMat.dispose();
    },
  };
}

function createHeroContactShadowTexture() {
  const w = 96;
  const h = 192;
  const data = new Uint8Array(w * h * 4);
  for (let py = 0; py < h; py++) {
    const ny = ((py + 0.5) / h) * 2.0 - 1.0;
    for (let px = 0; px < w; px++) {
      const nx = ((px + 0.5) / w) * 2.0 - 1.0;
      const rEllip = Math.hypot(nx / 0.86, ny / 0.94);
      const rearTire = Math.exp(-(nx * nx * 6.5 + Math.pow(ny - 0.50, 2) * 14.0));
      const frontTire = Math.exp(-(nx * nx * 6.5 + Math.pow(ny + 0.50, 2) * 14.0));
      const hullSoft = rEllip < 1.0 ? Math.pow(1.0 - rEllip * rEllip, 1.85) * 0.52 : 0.0;
      const a = Math.min(1.0, hullSoft + (rearTire + frontTire) * 0.44);
      const idx = (py * w + px) * 4;
      data[idx] = 15;
      data[idx + 1] = 23;
      data[idx + 2] = 42;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class DemoCore {
  constructor(canvas, _options = {}) {
    this.canvas = canvas;
    this.prevHeroPos = new THREE.Vector3();
    this.hasPrevHero = false;
    this._cameraBlending = false;
    this._chaseHeadingYaw = 0.0;
    this._chaseInitialized = false;
    this._userDraggingOrbit = false;
    this._xrayLinkageParams = {
      hipLocal: null,
      rightKneeLocal: null,
      rightAnkleLocal: null,
      rightPedalLocal: null,
      crankRad: 0,
      pedalTorqueNm: 14.0,
    };
    this._audioFrameParams = {
      speedMps: 0,
      omegaWheel: 0,
      isCoasting: false,
      isAirborne: false,
    };

    this._initRendererAndWhiteWorld();
    this._initBikeAndRiderRig();
    this._bindEventsAndUrlFlags();

    const initSnap = this.game.getSnapshot();
    this._syncSceneFromSnapshot(initSnap, 0.0, { snapCamera: true });
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    this.readyPromise = this._loadPriorityBikeGlb();

    if (typeof window !== "undefined") {
      window.__pelicanCore = this;
      window.__demoCore = this;
      window.__gameController = this.game;
      window.__audioEngine = this.audio;
      window.__demoState = state;
      window.__BIKE_RIG__ = {
        gbike: this.gbike,
        riderAttachment: this.riderAttachment,
        getAttachmentData: () => this.riderAttachment.getAttachmentData(),
        getState: () => state,
      };
      if (typeof window.__advanceFrame !== "function") {
        window.__advanceFrame = (dt = 1 / 60, ts = 0, fi = undefined) =>
          this.advanceFrame(dt, ts, fi);
      }
    }
  }

  _initRendererAndWhiteWorld() {
    this.isSoftwareRenderer = detectSoftwareWebGLRenderer();
    if (this.isSoftwareRenderer && typeof document !== "undefined") {
      document.documentElement.classList.add("is-software-renderer");
    }

    this._glContextLost = false;
    if (this.canvas && typeof this.canvas.addEventListener === "function") {
      this.canvas.addEventListener("webglcontextlost", (ev) => {
        ev.preventDefault();
        this._glContextLost = true;
      });
      this.canvas.addEventListener("webglcontextrestored", () => {
        this._glContextLost = false;
      });
    }

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: !this.isSoftwareRenderer,
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false });
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isSoftwareRenderer
      ? THREE.BasicShadowMap
      : THREE.PCFSoftShadowMap;

    // Pure Empty White Scene + Matching White Distance Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#ffffff");
    this.scene.fog = new THREE.Fog("#ffffff", 28, 95);

    this._bakeStudioEnvMap();

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.08, 250);
    this.scene.add(this.camera);

    // Clean Studio Lighting
    this.hemiLight = new THREE.HemisphereLight("#ffffff", "#e2e8f0", 1.18);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight("#fffdf8", 2.05);
    this.sunLight.castShadow = true;
    const shadowSize = this.isSoftwareRenderer ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 42.0;
    const frustum = 5.5;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.015;
    this.sunLight.position.set(6, 11, 7);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight("#f1f5f9", 0.62);
    this.fillLight.position.set(-7, 5, -6);
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);

    // Seamless Infinite White Ground Shadow Receiver (renders ONLY soft shadows directly on #ffffff)
    const shadowGroundGeom = new THREE.PlaneGeometry(180, 180);
    shadowGroundGeom.rotateX(-Math.PI * 0.5);
    const shadowGroundMat = new THREE.ShadowMaterial({
      color: "#0f172a",
      opacity: 0.16,
      transparent: true,
    });
    this.groundShadowPlane = new THREE.Mesh(shadowGroundGeom, shadowGroundMat);
    this.groundShadowPlane.receiveShadow = true;
    this.groundShadowPlane.position.y = 0.0;
    this.scene.add(this.groundShadowPlane);

    // Subtle Infinite-Snapping Studio Floor Grid (toggleable with `[G]`) so driving speed is clearly readable
    this.groundGrid = new THREE.GridHelper(160, 80, 0xcbd5e1, 0xe2e8f0);
    this.groundGrid.position.y = 0.001;
    const gridMats = Array.isArray(this.groundGrid.material)
      ? this.groundGrid.material
      : [this.groundGrid.material];
    for (const gm of gridMats) {
      gm.transparent = true;
      gm.opacity = 0.55;
      gm.depthWrite = false;
    }
    this.groundGrid.visible = Boolean(state.showGrid);
    this.scene.add(this.groundGrid);

    // Ground-locked soft contact AO decal directly under both bicycle tires
    const contactGeom = new THREE.PlaneGeometry(0.76, 2.24);
    contactGeom.rotateX(-Math.PI * 0.5);
    const contactMat = new THREE.MeshBasicMaterial({
      map: createHeroContactShadowTexture(),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.heroContactShadow = new THREE.Mesh(contactGeom, contactMat);
    this.heroContactShadow.rotation.order = "YXZ";
    this.heroContactShadow.renderOrder = 2;
    this.scene.add(this.heroContactShadow);

    this.orbitControls = new OrbitControls(this.camera, this.canvas);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enablePan = false;
    this.orbitControls.minDistance = 1.6;
    this.orbitControls.maxDistance = 24.0;
    this.orbitControls.maxPolarAngle = Math.PI * 0.485;
    this.orbitControls.enabled = true;

    this.orbitControls.addEventListener("start", () => {
      this._userDraggingOrbit = true;
      this._cameraBlending = false;
      if (state.cameraMode !== "orbit") {
        dispatchAction(DEMO_ACTIONS.SET_CAMERA, { cameraMode: "orbit" });
      }
    });
    this.orbitControls.addEventListener("end", () => {
      this._userDraggingOrbit = false;
    });
  }

  _bakeStudioEnvMap() {
    try {
      if (typeof THREE.PMREMGenerator !== "function") return;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const studioDome = buildWhiteStudioEnvScene();
      const sizeOpt = this.isSoftwareRenderer ? { size: 64 } : undefined;
      this.studioEnvMap = pmrem.fromScene(
        studioDome.envScene,
        this.isSoftwareRenderer ? 0 : 0.03,
        0.1,
        100,
        sizeOpt
      ).texture;
      studioDome.dispose();
      pmrem.dispose();
      this.scene.environment = this.studioEnvMap;
    } catch {
      this.studioEnvMap = null;
    }
  }

  _initBikeAndRiderRig() {
    this.materials = createMaterialLibrary();

    this.heroAnchor = new THREE.Group();
    this.heroAnchor.name = "HeroBicycleAnchor";
    this.heroAnchor.rotation.order = "YXZ";
    this.scene.add(this.heroAnchor);

    this.gbike = new GBikeRig(this.materials, {
      bikeVariant: state.bikeVariant || DEFAULT_GBIKE_VARIANT,
    });
    this.heroAnchor.add(this.gbike.root);

    this.riderAttachment = new RiderAttachmentRig();
    this.gbike.leanGroup.add(this.riderAttachment.root);

    this.game = new BikeDriveController();
    if (typeof window !== "undefined") {
      this.game.bindInputListeners(window);
    }

    this.audio = new GameAudioEngine();
  }

  async _loadPriorityBikeGlb() {
    if (state.bikeVariant === "classic_v6") return true;
    const loader = new GLTFLoader();
    const glbScene = await loadPriorityGbikeGlbScene(loader);
    if (glbScene && typeof this.gbike.attachPriorityGbikeV9Glb === "function") {
      this.gbike.attachPriorityGbikeV9Glb(glbScene);
      this.gbike.setCollectedTpuVisualCount?.(0);
      this._syncSceneFromSnapshot(this.game.getSnapshot(), 0.0, { snapCamera: false });
      this.scene.updateMatrixWorld(true);
    }
    return true;
  }

  setXrayMode(enabled) {
    const isOn = Boolean(enabled);
    this.gbike.setXrayMode(isOn);
    this.riderAttachment.setGuideVisible(isOn);
    if (isOn) {
      const kinLocal = this.riderAttachment.kinematicsLocal;
      this.gbike.updateXrayLinkage({
        hipLocal: kinLocal.hipLocal,
        rightKneeLocal: kinLocal.rightKneeLocal,
        rightAnkleLocal: kinLocal.rightAnkleLocal,
        rightPedalLocal: kinLocal.rightPedalLocal,
        crankRad: state.kinematics.crankRad || 0,
        pedalTorqueNm: state.kinematics.pedalTorqueNm || 14.0,
      });
    }
  }

  setGridVisible(visible) {
    if (this.groundGrid) {
      this.groundGrid.visible = Boolean(visible);
    }
  }

  _bindEventsAndUrlFlags() {
    const flags = parseInitialUrlFlags();
    if (flags.cameraMode) {
      state.cameraMode = flags.cameraMode;
    }
    if (flags.bikeVariant) {
      state.bikeVariant = flags.bikeVariant;
    }
    if (typeof flags.xrayEnabled === "boolean") {
      state.xrayEnabled = flags.xrayEnabled;
      this.setXrayMode(flags.xrayEnabled);
    }
    if (typeof flags.showGrid === "boolean") {
      state.showGrid = flags.showGrid;
      this.setGridVisible(flags.showGrid);
    }
    if (flags.audioEnabled) {
      state.audioEnabled = true;
      this.audio.setEnabled(true);
    }

    bus.addEventListener(DEMO_EVENTS.STATE_CHANGED, (e) => {
      if (e.detail?.reset) {
        this.audio.resetPhases();
        const snap = this.game.resetToOrigin();
        this._chaseInitialized = false;
        this.hasPrevHero = false;
        this._cameraBlending = false;
        this._syncSceneFromSnapshot(snap, 0.0, { snapCamera: true });
      }
    });

    bus.addEventListener(DEMO_EVENTS.CAMERA_CHANGED, (e) => {
      const mode = e.detail?.cameraMode || state.cameraMode;
      this.audio.triggerUiClick();
      if (mode === "orbit") {
        this._cameraBlending = false;
        if (!this._userDraggingOrbit) {
          this._updateCameraForMode(this.game.getSnapshot(), true, 0);
        }
      } else {
        this._cameraBlending = true;
        this._updateCameraForMode(this.game.getSnapshot(), false, 1 / 60);
      }
    });

    bus.addEventListener(DEMO_EVENTS.XRAY_TOGGLED, (e) => {
      this.setXrayMode(Boolean(e.detail?.enabled ?? state.xrayEnabled));
      this.audio.triggerUiClick();
      if (state.cameraMode === "drivetrain") {
        this._cameraBlending = true;
      }
    });

    bus.addEventListener(DEMO_EVENTS.GRID_TOGGLED, (e) => {
      this.setGridVisible(Boolean(e.detail?.enabled ?? state.showGrid));
      this.audio.triggerUiClick();
    });
  }

  resize() {
    if (!this.canvas || !this.renderer) return;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || window.innerWidth || 1280));
    const cssH = Math.max(1, Math.round(rect.height || window.innerHeight || 720));
    const dpr = this.isSoftwareRenderer ? 1.0 : Math.min(window.devicePixelRatio || 1, 2.0);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(cssW, cssH, false);
    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
  }

  _syncSceneFromSnapshot(snap, dt, { snapCamera = false } = {}) {
    if (!snap) return;

    this.heroAnchor.position.set(snap.x, snap.y, snap.z);
    this.heroAnchor.rotation.set(snap.slopePitchRad, snap.threeRotationY, 0, "YXZ");
    this.heroAnchor.updateMatrixWorld(true);

    _heroFwd.set(snap.forwardX, 0, snap.forwardZ).normalize();
    _heroRight.set(snap.rightX, 0, snap.rightZ).normalize();

    const bellStrikeElapsed =
      state.lastBellTime >= 0 ? Math.max(0, state.elapsedTime - state.lastBellTime) : 99;

    // 1. Update Bicycle Rig (wheels, crank, chain, steering fork + grips, pedals with ankling, bell)
    this.gbike.setCollectedTpuVisualCount?.(0);
    this.gbike.update({
      wheelRad: snap.wheelRad,
      rearWheelRad: snap.rearWheelRad,
      frontWheelRad: snap.frontWheelRad,
      crankRad: snap.crankRad,
      steerRad: snap.rigSteerRad,
      bankRad: snap.bankRad,
      bellStrikeElapsed,
      suspensionCompressionMm: snap.suspensionCompressionMm,
      tpusCollected: 0,
      simTime: state.elapsedTime,
    });
    this.heroAnchor.updateMatrixWorld(true);

    // 2. Update Character Hand / Hip / Leg / Foot Attachment & IK Solver
    this.riderAttachment.update({
      gbike: this.gbike,
      crankRad: snap.crankRad,
      omegaCrank: snap.omegaCrank,
      steerRad: snap.rigSteerRad,
      speedMps: snap.speedMps,
      suspensionCompressionMm: snap.suspensionCompressionMm,
    });

    const kinLocal = this.riderAttachment.kinematicsLocal;
    const xlp = this._xrayLinkageParams;
    xlp.hipLocal = kinLocal.hipLocal;
    xlp.rightKneeLocal = kinLocal.rightKneeLocal;
    xlp.rightAnkleLocal = kinLocal.rightAnkleLocal;
    xlp.rightPedalLocal = kinLocal.rightPedalLocal;
    xlp.crankRad = snap.crankRad;
    xlp.pedalTorqueNm = snap.pedalTorqueNm || 14.0;
    this.gbike.updateXrayLinkage(xlp);
    this.heroAnchor.updateMatrixWorld(true);

    state.kinematics.leftKneeAngleDeg = kinLocal.leftKneeAngleDeg || 0.0;
    state.kinematics.rightKneeAngleDeg = kinLocal.rightKneeAngleDeg || 0.0;
    state.kinematics.ikSoleErrorM = kinLocal.ikSoleErrorM || 0.0;
    state.kinematics.hipLocal = kinLocal.hipLocal;
    state.kinematics.rightKneeLocal = kinLocal.rightKneeLocal;
    state.kinematics.rightAnkleLocal = kinLocal.rightAnkleLocal;
    state.kinematics.rightPedalLocal = kinLocal.rightPedalLocal;

    // 3. Snap Infinite White Shadow Floor, Reference Grid & Tire Contact Shadow to Bike
    this.groundShadowPlane.position.set(snap.x, 0.0, snap.z);
    if (this.groundGrid) {
      const snapX = Math.round(snap.x / 2.0) * 2.0;
      const snapZ = Math.round(snap.z / 2.0) * 2.0;
      this.groundGrid.position.set(snapX, 0.001, snapZ);
    }

    if (this.heroContactShadow) {
      const jh = Math.max(0.0, snap.jumpHeightM || 0.0);
      const aoOpacity = 0.28 * Math.exp(-jh * 2.5);
      this.heroContactShadow.position.set(snap.x, 0.008, snap.z);
      this.heroContactShadow.rotation.y = snap.threeRotationY;
      const spread = 1.0 + Math.min(0.45, jh * 0.28);
      this.heroContactShadow.scale.set(spread, 1.0, spread);
      this.heroContactShadow.material.opacity = aoOpacity;
      this.heroContactShadow.visible = jh < 1.15 && aoOpacity > 0.005;
    }

    // 4. Keep Studio Directional Light Centered on Bike for Crisp Moving Shadows
    this.sunLight.position.set(snap.x + 6.0, 11.0, snap.z + 7.0);
    this.sunLight.target.position.set(snap.x, 0.5, snap.z);
    this.sunLight.target.updateMatrixWorld();

    this.fillLight.position.set(snap.x - 7.0, 5.0, snap.z - 6.0);
    this.fillLight.target.position.set(snap.x, 0.6, snap.z);
    this.fillLight.target.updateMatrixWorld();

    // 5. Update Camera
    this._updateCameraForMode(snap, snapCamera, dt);
    this.camera.updateMatrixWorld(true);
  }

  _updateCameraForMode(snap, snapImmediately = false, dt = 1 / 60) {
    const heroPos = this.heroAnchor.position;
    const mode = state.cameraMode || "chase";

    if (mode === "orbit") {
      if (Math.abs(this.camera.fov - 40) > 0.05) {
        this.camera.fov = snapImmediately ? 40 : THREE.MathUtils.lerp(this.camera.fov, 40, 0.18);
        this.camera.updateProjectionMatrix();
      }
      if (snapImmediately || !this.hasPrevHero) {
        this.orbitControls.target.set(heroPos.x, heroPos.y + 0.65, heroPos.z);
        this.camera.position.set(
          heroPos.x + _heroRight.x * 2.8 + _heroFwd.x * 0.9,
          heroPos.y + 1.15,
          heroPos.z + _heroRight.z * 2.8 + _heroFwd.z * 0.9
        );
      } else {
        _heroDelta.subVectors(heroPos, this.prevHeroPos);
        this.camera.position.add(_heroDelta);
        this.orbitControls.target.add(_heroDelta);
      }
      this.camera.up.set(0, 1, 0);
      this.orbitControls.update();
      this.prevHeroPos.copy(heroPos);
      this.hasPrevHero = true;
      return;
    }

    let targetFov = 40;

    if (mode === "drivetrain") {
      targetFov = 32;
      const distRight = state.xrayEnabled ? 2.55 : 2.35;
      _camDesiredPos
        .copy(heroPos)
        .addScaledVector(_heroRight, distRight)
        .addScaledVector(_heroFwd, 0.05)
        .addScaledVector(_up, 0.68);
      _camDesiredLook
        .copy(heroPos)
        .addScaledVector(_heroFwd, 0.02)
        .addScaledVector(_up, 0.56);
    } else if (mode === "overhead") {
      targetFov = 38;
      _camDesiredPos
        .copy(heroPos)
        .addScaledVector(_heroFwd, -1.0)
        .addScaledVector(_up, 12.5);
      _camDesiredLook
        .copy(heroPos)
        .addScaledVector(_heroFwd, 0.8)
        .addScaledVector(_up, 0.25);
    } else {
      // Smooth Playable Chase Cam
      const speedNorm = THREE.MathUtils.clamp(Math.abs(snap.speedMps) / 11.8, 0.0, 1.0);
      targetFov = 40.0 + speedNorm * 5.0;

      if (!this._chaseInitialized || snapImmediately) {
        this._chaseHeadingYaw = snap.headingYaw;
        this._chaseInitialized = true;
      } else {
        let diff = snap.headingYaw - this._chaseHeadingYaw;
        diff = ((diff + Math.PI) % (Math.PI * 2));
        if (diff < 0) diff += Math.PI * 2;
        diff -= Math.PI;
        const yawAlpha = 1.0 - Math.exp(-7.5 * Math.max(dt, 1 / 120));
        this._chaseHeadingYaw += diff * yawAlpha;
      }

      const cFwdX = Math.sin(this._chaseHeadingYaw);
      const cFwdZ = -Math.cos(this._chaseHeadingYaw);
      const cRightX = Math.cos(this._chaseHeadingYaw);
      const cRightZ = Math.sin(this._chaseHeadingYaw);

      const backDist = 3.6 + speedNorm * 0.55;
      const upDist = 1.38 + (snap.isAirborne ? 0.14 : 0.0);
      const baseY = snap.isAirborne ? snap.jumpHeightM * 0.35 : heroPos.y;

      _camDesiredPos.set(
        heroPos.x - cFwdX * backDist + cRightX * 0.32,
        baseY + upDist,
        heroPos.z - cFwdZ * backDist + cRightZ * 0.32
      );
      _camDesiredLook.set(
        heroPos.x + cFwdX * 1.6,
        baseY + 0.68 + (snap.isAirborne ? snap.jumpHeightM * 0.3 : 0.0),
        heroPos.z + cFwdZ * 1.6
      );
    }

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      const fovBlend = snapImmediately ? 1.0 : 1.0 - Math.exp(-10.0 * Math.max(dt, 1 / 120));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, fovBlend);
      this.camera.updateProjectionMatrix();
    }

    if (!snapImmediately && this._cameraBlending && this.hasPrevHero) {
      _heroDelta.subVectors(heroPos, this.prevHeroPos);
      this.camera.position.add(_heroDelta);
      this.orbitControls.target.add(_heroDelta);
      const blend = 1.0 - Math.exp(-9.5 * Math.max(dt, 1 / 120));
      this.camera.position.lerp(_camDesiredPos, blend);
      this.orbitControls.target.lerp(_camDesiredLook, blend);
      if (
        this.camera.position.distanceToSquared(_camDesiredPos) < 1e-4 &&
        this.orbitControls.target.distanceToSquared(_camDesiredLook) < 1e-4
      ) {
        this.camera.position.copy(_camDesiredPos);
        this.orbitControls.target.copy(_camDesiredLook);
        this._cameraBlending = false;
      }
    } else {
      this.camera.position.copy(_camDesiredPos);
      this.orbitControls.target.copy(_camDesiredLook);
      this._cameraBlending = false;
    }

    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.orbitControls.target);

    if ((snap.cameraTrauma || 0) > 0.01) {
      const shake = snap.cameraTrauma * snap.cameraTrauma * 0.06;
      _camFwdBasis.subVectors(this.orbitControls.target, this.camera.position).normalize();
      _camRightBasis.crossVectors(_camFwdBasis, _up).normalize();
      _camUpBasis.crossVectors(_camRightBasis, _camFwdBasis).normalize();
      this.camera.position
        .addScaledVector(_camRightBasis, Math.sin(state.elapsedTime * 38.0) * shake)
        .addScaledVector(_camUpBasis, Math.cos(state.elapsedTime * 44.0) * shake);
    }

    this.prevHeroPos.copy(heroPos);
    this.hasPrevHero = true;
  }

  advanceFrame(dt = 1 / 60) {
    const safeDt = dt === 0 ? 0 : THREE.MathUtils.clamp(Number(dt) || 1 / 60, 0, 0.1);
    const snap = this.game.step(safeDt);

    this._syncSceneFromSnapshot(snap, safeDt, {
      snapCamera: safeDt === 0 && state.frameCount === 0,
    });

    if (safeDt > 0) {
      this._audioFrameParams.speedMps = snap.speedMps;
      this._audioFrameParams.omegaWheel = snap.omegaWheel;
      this._audioFrameParams.isCoasting = snap.isCoasting;
      this._audioFrameParams.isAirborne = snap.isAirborne;
      this.audio.update(safeDt, this._audioFrameParams);
    }

    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    if (!this._glContextLost && this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }

    const estFps = safeDt > 1e-4 ? Math.min(120, 1 / safeDt) : 60;
    dispatchAction(DEMO_ACTIONS.TICK_FRAME, {
      dt: 0.0, // `this.game.step` already advanced `state.elapsedTime`
      fps: estFps,
    });
  }
}
