/**
 * main.js — Application Entry Point for the White-World 3D Bicycle Sandbox (No UI).
 */

import {
  CAMERA_MODES,
  DEMO_ACTIONS,
  state,
  dispatchAction,
} from "./contract.js";
import { DemoCore } from "./core.js";

function bootstrap() {
  const canvas = document.getElementById("stage-canvas");
  if (!canvas) return;

  const core = new DemoCore(canvas);
  core.resize();

  window.addEventListener("resize", () => {
    core.resize();
  });

  // Keyboard shortcuts (WASD/Arrows/Shift/Space/B are bound inside BikeDriveController)
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    if (e.repeat) return;

    if (e.code === "KeyX") {
      dispatchAction(DEMO_ACTIONS.TOGGLE_XRAY, { source: "keyboard" });
    } else if (e.code === "KeyG") {
      dispatchAction(DEMO_ACTIONS.TOGGLE_GRID, { source: "keyboard" });
    } else if (e.code === "KeyR") {
      dispatchAction(DEMO_ACTIONS.TRIGGER_RESET, { source: "keyboard" });
    } else if (e.code === "KeyC") {
      const idx = CAMERA_MODES.indexOf(state.cameraMode);
      const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
      dispatchAction(DEMO_ACTIONS.SET_CAMERA, { cameraMode: next, source: "keyboard" });
    } else if (e.code === "KeyM") {
      dispatchAction(DEMO_ACTIONS.TOGGLE_AUDIO, { source: "keyboard" });
    }
  });

  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0.0, (ts - lastTs) * 0.001));
    lastTs = ts;
    core.advanceFrame(dt);
    requestAnimationFrame(frame);
  }

  core.readyPromise
    .catch(() => {})
    .finally(() => {
      core.advanceFrame(0);
      if (typeof window !== "undefined") {
        window.__DEMO_READY__ = true;
      }
      requestAnimationFrame((ts) => {
        lastTs = ts;
        frame(ts);
      });
    });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
