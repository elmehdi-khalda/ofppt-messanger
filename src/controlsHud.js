// Controls HUD, mobile landscape + left joystick manager, language toggle, credit, and desktop cursor/pointer-lock manager for Messenger
import { isArabic, toggleLang, onLanguageChange, getCreditText, t as trText } from "./i18n.js";

const KEY_SVGS = {
  W: `
    <svg viewBox="0 0 76 76" aria-label="W key">
      <path d="M12 10 L65 12 L63 65 L11 63 Z" transform="translate(5.5 5.5)" fill="#647A87" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M11 11 L65 9 L64 64 L10 65 Z" fill="#F8F8F8" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M21 24 L27.5 49 L36.5 32 L45.5 49 L52.5 23.5" fill="none" stroke="#455762" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `,
  A: `
    <svg viewBox="0 0 76 76" aria-label="A key">
      <path d="M10 12 L64 10 L65 63 L12 65 Z" transform="translate(5.5 5.5)" fill="#647A87" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M10 10 L64 12 L65 64 L9 63 Z" fill="#F8F8F8" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M23 50 L36.5 22.5 L50 50 M27.5 41.5 L45.5 40.5" fill="none" stroke="#455762" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `,
  S: `
    <svg viewBox="0 0 76 76" aria-label="S key">
      <path d="M11 11 L65 11 L64 65 L10 64 Z" transform="translate(5.5 5.5)" fill="#647A87" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M11 9 L64 11 L65 65 L11 63 Z" fill="#F8F8F8" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M47 26.5 C42 22 28 22.5 27 29.5 C26 36.5 48.5 36.5 47.5 44.5 C46.5 51.5 29.5 51.5 24.5 46.5" fill="none" stroke="#455762" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `,
  D: `
    <svg viewBox="0 0 76 76" aria-label="D key">
      <path d="M10 10 L63 12 L65 64 L11 65 Z" transform="translate(5.5 5.5)" fill="#647A87" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M10 12 L65 10 L63 65 L11 63 Z" fill="#F8F8F8" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M25.5 24 L26 49.5 C40 50 49.5 45.5 49.5 36.5 C49.5 27.5 40 23.5 25.5 24 Z" fill="none" stroke="#455762" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `,
};

const MOUSE_SVG = `
  <svg viewBox="0 0 88 88" aria-label="Mouse camera control">
    <path d="M12 10 L75 12 L73 75 L11 73 Z" transform="translate(5.5 5.5)" fill="#647A87" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
    <path d="M10 12 L74 10 L75 73 L12 75 Z" fill="#F8F8F8" stroke="#455762" stroke-width="2.4" stroke-linejoin="round" />
    <path d="M21.5 39 L16.5 43.5 L21.5 48" fill="none" stroke="#66BDE6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M64 39 L69 43.5 L64 48" fill="none" stroke="#66BDE6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M42.5 22.5 C52 22.5 57.5 28.5 57.5 39 L57 50.5 C56.5 60 51 64.5 42.5 64.5 C34 64.5 28.5 60 28 50.5 L27.5 39 C27.5 28.5 33 22.5 42.5 22.5 Z" fill="#F8F8F8" stroke="#455762" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M28.5 38.5 L56.5 38.5" fill="none" stroke="#455762" stroke-width="2.8" stroke-linecap="round" />
    <path d="M42.5 23.5 L42.5 38" fill="none" stroke="#455762" stroke-width="2.6" stroke-linecap="round" />
    <path d="M42.5 28.5 L42.5 34" fill="none" stroke="#66BDE6" stroke-width="4" stroke-linecap="round" />
  </svg>
`;

const JOYSTICK_BASE_SVG = `
  <svg viewBox="0 0 128 128" aria-hidden="true">
    <!-- Hard slate drop shadow matching Messenger UI cards -->
    <circle cx="67.5" cy="67.5" r="53" fill="#647A87" fill-opacity="0.72" stroke="#455762" stroke-width="2.6" />
    <!-- Hand-drawn outer ring -->
    <path d="M64 10.5 C94.5 10.2 117.8 33.4 117.4 64 C117.1 94.8 94.2 117.6 64 117.5 C33.5 117.3 10.4 94.2 10.6 64 C10.8 33.8 33.8 10.8 64 10.5 Z" fill="#F8F8F8" fill-opacity="0.88" stroke="#455762" stroke-width="2.8" stroke-linejoin="round" />
    <!-- Subtle inner track ring -->
    <circle cx="64" cy="64" r="33" fill="none" stroke="#647A87" stroke-opacity="0.32" stroke-width="2" stroke-dasharray="5 5" />
    <!-- Cardinal directional chevrons -->
    <path class="m-joy-arrow m-joy-arrow-up" d="M58 26 L64 19.5 L70 26" fill="none" stroke="#647A87" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <path class="m-joy-arrow m-joy-arrow-down" d="M58 102 L64 108.5 L70 102" fill="none" stroke="#647A87" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <path class="m-joy-arrow m-joy-arrow-left" d="M26 58 L19.5 64 L26 70" fill="none" stroke="#647A87" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    <path class="m-joy-arrow m-joy-arrow-right" d="M102 58 L108.5 64 L102 70" fill="none" stroke="#647A87" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const JOYSTICK_KNOB_SVG = `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="34.5" cy="34.5" r="24" fill="#647A87" stroke="#455762" stroke-width="2.4" />
    <path d="M32 7.5 C46 7.4 56.6 18 56.4 32 C56.2 46.1 45.9 56.5 32 56.4 C18 56.3 7.5 46 7.6 32 C7.8 18.1 18.2 7.6 32 7.5 Z" fill="#F8F8F8" stroke="#455762" stroke-width="2.8" stroke-linejoin="round" />
    <circle cx="32" cy="32" r="10.5" fill="#66BDE6" fill-opacity="0.28" stroke="#66BDE6" stroke-width="2.4" />
  </svg>
`;

const MOBILE_JUMP_SVG = `
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <path d="M14 22 V6 M7 13 L14 6 L21 13" fill="none" stroke="#455762" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const MOBILE_GLIDER_SVG = `
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <path d="M14 5 L26 16 L14 13 L2 16 Z" fill="#FFD51E" stroke="#D92B2B" stroke-width="2.2" stroke-linejoin="round" />
    <path d="M14 5 L21 13.5 L14 11.2 L7 13.5 Z" fill="#FF7C1F" />
    <path d="M9.5 14.5 L14 21.5 L18.5 14.5 M10 19 H18" fill="none" stroke="#455762" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const MOBILE_UP_SVG = `
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <path d="M6 17 L14 8 L22 17" fill="none" stroke="#455762" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const MOBILE_DOWN_SVG = `
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <path d="M6 11 L14 20 L22 11" fill="none" stroke="#455762" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const MOBILE_INTERACT_SVG = `
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="9.5" fill="#F8F8F8" stroke="#455762" stroke-width="2.2" />
    <path d="M11 9.5 H17.5 M11 9.5 V18.5 M11 14 H16" fill="none" stroke="#455762" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const MOVE_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const CODE_TO_LETTER = {
  KeyW: "W",
  ArrowUp: "W",
  KeyA: "A",
  ArrowLeft: "A",
  KeyS: "S",
  ArrowDown: "S",
  KeyD: "D",
  ArrowRight: "D",
};

const JOYSTICK_MAX_RADIUS = 38;
const JOYSTICK_DEADZONE = 0.08;
const JOYSTICK_SPRINT_THRESHOLD = 0.88;

export function createControlsManager() {
  let rootEl = null;
  let keyEls = {};
  let joyRootEl = null;
  let joyBaseEl = null;
  let joyKnobEl = null;
  let langBtnEl = null;
  let langLabelEl = null;
  let creditEl = null;
  let vehicleHudEl = null;
  let mobActionsEl = null;
  let mobInteractBtn = null;
  let mobDescendBtn = null;
  let mobJumpBtn = null;
  let vehicleActions = {
    onInteract: null,
    onJumpOrGlider: null,
    onDescend: null,
  };
  let vehicleState = {
    mode: "foot",
    promptType: null,
    canInteract: false,
    canGlide: false,
  };
  let lastVehicleHudKey = "";
  let lastMobActionsKey = "";
  let joyPointerId = null;
  let interactionNode = null;
  let orientationChangeCb = null;
  let hasMoved = false;
  let isHiding = false;
  let hideTimeout = null;
  let ignoreFirstMouseMove = false;
  let lastForcedLandscape = false;
  let lastIsPhone = false;
  let attemptedOrientationLock = false;

  const joystickState = {
    active: false,
    x: 0,
    y: 0,
    magnitude: 0,
    sprint: false,
  };

  const state = {
    introMenuVisible: false,
    controlsEnabled: false,
    dialogShown: false,
    traitsShown: false,
    checklistShown: false,
    emojisShown: false,
    endScreenShown: false,
    cursorPausedByEscape: false,
  };

  function isTouchOnlyDevice() {
    return (
      typeof window !== "undefined" &&
      ("ontouchstart" in window || navigator.maxTouchPoints > 0) &&
      window.matchMedia &&
      window.matchMedia("(pointer: coarse)").matches
    );
  }

  function isPhoneDevice() {
    if (typeof window === "undefined") return false;
    const hasTouch =
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0 ||
      navigator.msMaxTouchPoints > 0;
    const isCoarse = Boolean(
      window.matchMedia && window.matchMedia("(pointer: coarse)").matches,
    );
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent || "",
    );
    const minDim = Math.min(window.innerWidth || 0, window.innerHeight || 0);
    return hasTouch && (isCoarse || isMobileUA) && minDim <= 900;
  }

  function isForcedLandscape() {
    if (!isPhoneDevice()) return false;
    return (window.innerHeight || 0) > (window.innerWidth || 0);
  }

  function syncPhoneOrientation() {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return { isPhone: false, forcedLandscape: false, width: 1280, height: 720 };
    }
    const vw = Math.max(2, window.innerWidth);
    const vh = Math.max(2, window.innerHeight);
    const isPhone = isPhoneDevice();
    const forcedLandscape = isPhone && vh > vw;

    const docEl = document.documentElement;
    docEl.classList.toggle("is-phone-mode", isPhone);
    docEl.classList.toggle("phone-forced-landscape", forcedLandscape);
    docEl.style.setProperty("--app-vw", `${vw}px`);
    docEl.style.setProperty("--app-vh", `${vh}px`);

    const polarityChanged =
      forcedLandscape !== lastForcedLandscape || isPhone !== lastIsPhone;
    lastForcedLandscape = forcedLandscape;
    lastIsPhone = isPhone;

    if (polarityChanged) {
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    }

    return {
      isPhone,
      forcedLandscape,
      width: forcedLandscape ? vh : vw,
      height: forcedLandscape ? vw : vh,
    };
  }

  function mapClientPoint(clientX, clientY) {
    if (!isForcedLandscape()) {
      return { x: clientX, y: clientY };
    }
    const vw = Math.max(2, window.innerWidth);
    return {
      x: clientY,
      y: vw - clientX,
    };
  }

  function tryLockLandscape() {
    if (attemptedOrientationLock || !isPhoneDevice()) return;
    attemptedOrientationLock = true;
    try {
      const orientation = window.screen && window.screen.orientation;
      if (orientation && typeof orientation.lock === "function") {
        const res = orientation.lock("landscape");
        if (res && typeof res.catch === "function") {
          res.catch(() => {});
        }
      }
    } catch {
      // Orientation lock requires fullscreen or supported mobile browser
    }
  }

  function isActiveGameplay() {
    return (
      state.controlsEnabled &&
      !state.dialogShown &&
      !state.traitsShown &&
      !state.checklistShown &&
      !state.emojisShown &&
      !state.endScreenShown
    );
  }

  function isMouseCameraActive() {
    return isActiveGameplay() && !state.cursorPausedByEscape;
  }

  function getOverlayMountTarget() {
    return document.querySelector("#app") || document.body;
  }

  function ensureHud() {
    if (rootEl) return rootEl;

    rootEl = document.createElement("div");
    rootEl.id = "messenger-controls-hud";
    rootEl.setAttribute("aria-hidden", "true");

    const wasdWrap = document.createElement("div");
    wasdWrap.className = "m-hud-wasd";

    const topRow = document.createElement("div");
    topRow.className = "m-hud-row";

    const bottomRow = document.createElement("div");
    bottomRow.className = "m-hud-row";

    const wEl = document.createElement("div");
    wEl.className = "m-hud-key";
    wEl.dataset.step = "1";
    wEl.innerHTML = KEY_SVGS.W;
    topRow.appendChild(wEl);
    keyEls.W = wEl;

    [
      ["A", "2"],
      ["S", "3"],
      ["D", "4"],
    ].forEach(([letter, step]) => {
      const el = document.createElement("div");
      el.className = "m-hud-key";
      el.dataset.step = step;
      el.innerHTML = KEY_SVGS[letter];
      bottomRow.appendChild(el);
      keyEls[letter] = el;
    });

    wasdWrap.appendChild(topRow);
    wasdWrap.appendChild(bottomRow);

    const mouseEl = document.createElement("div");
    mouseEl.className = "m-hud-mouse";
    mouseEl.innerHTML = MOUSE_SVG;

    rootEl.appendChild(wasdWrap);
    rootEl.appendChild(mouseEl);
    document.body.appendChild(rootEl);

    return rootEl;
  }

  function resetJoystick() {
    joyPointerId = null;
    joystickState.active = false;
    joystickState.x = 0;
    joystickState.y = 0;
    joystickState.magnitude = 0;
    joystickState.sprint = false;
    if (joyRootEl) {
      joyRootEl.classList.remove("is-active");
    }
    if (joyKnobEl) {
      joyKnobEl.style.transform = "translate3d(0px, 0px, 0px)";
    }
  }

  function updateJoystickFromClient(clientX, clientY) {
    if (!joyBaseEl || !joyKnobEl) return;
    const rect = joyBaseEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dxScreen = clientX - cx;
    const dyScreen = clientY - cy;

    const localDx = isForcedLandscape() ? dyScreen : dxScreen;
    const localDy = isForcedLandscape() ? -dxScreen : dyScreen;

    const dist = Math.hypot(localDx, localDy);
    const clampedDist = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const visualX = dist > 0 ? (localDx / dist) * clampedDist : 0;
    const visualY = dist > 0 ? (localDy / dist) * clampedDist : 0;

    joyKnobEl.style.transform = `translate3d(${visualX.toFixed(1)}px, ${visualY.toFixed(1)}px, 0px)`;

    const rawMag = clampedDist / JOYSTICK_MAX_RADIUS;
    if (rawMag <= JOYSTICK_DEADZONE) {
      joystickState.active = true;
      joystickState.x = 0;
      joystickState.y = 0;
      joystickState.magnitude = 0;
      joystickState.sprint = false;
      return;
    }

    const scaledMag = (rawMag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
    const nx = dist > 0 ? (localDx / dist) * scaledMag : 0;
    const ny = dist > 0 ? (localDy / dist) * scaledMag : 0;

    // Match charactersControls._update axes: +x = left, +z(y) = forward
    joystickState.active = true;
    joystickState.x = -nx;
    joystickState.y = -ny;
    joystickState.magnitude = scaledMag;
    joystickState.sprint = rawMag >= JOYSTICK_SPRINT_THRESHOLD;
  }

  function ensureMobileJoystick() {
    const targetParent = getOverlayMountTarget();
    if (joyRootEl) {
      if (joyRootEl.parentElement !== targetParent) {
        targetParent.appendChild(joyRootEl);
      }
      return joyRootEl;
    }

    joyRootEl = document.createElement("div");
    joyRootEl.id = "messenger-mobile-joystick";
    joyRootEl.setAttribute("role", "application");
    joyRootEl.setAttribute("aria-label", "Movement joystick");

    joyBaseEl = document.createElement("div");
    joyBaseEl.className = "m-joy-base";
    joyBaseEl.innerHTML = JOYSTICK_BASE_SVG;

    joyKnobEl = document.createElement("div");
    joyKnobEl.className = "m-joy-knob";
    joyKnobEl.innerHTML = JOYSTICK_KNOB_SVG;

    joyBaseEl.appendChild(joyKnobEl);
    joyRootEl.appendChild(joyBaseEl);

    const onJoyPointerDown = (e) => {
      if (!isPhoneDevice() || !isActiveGameplay()) return;
      e.preventDefault();
      e.stopPropagation();
      tryLockLandscape();
      if (joyPointerId !== null) return;
      joyPointerId = e.pointerId;
      try {
        joyRootEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      joyRootEl.classList.add("is-active");
      updateJoystickFromClient(e.clientX, e.clientY);
    };

    const onJoyPointerMove = (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      e.stopPropagation();
      updateJoystickFromClient(e.clientX, e.clientY);
    };

    const onJoyPointerEnd = (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        if (joyRootEl.hasPointerCapture && joyRootEl.hasPointerCapture(e.pointerId)) {
          joyRootEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      resetJoystick();
    };

    const onJoyTouchStart = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    joyRootEl.addEventListener("pointerdown", onJoyPointerDown);
    joyRootEl.addEventListener("pointermove", onJoyPointerMove);
    joyRootEl.addEventListener("pointerup", onJoyPointerEnd);
    joyRootEl.addEventListener("pointercancel", onJoyPointerEnd);
    joyRootEl.addEventListener("lostpointercapture", () => {
      if (joyPointerId !== null) resetJoystick();
    });
    joyRootEl.addEventListener("touchstart", onJoyTouchStart, { passive: false });

    targetParent.appendChild(joyRootEl);
    return joyRootEl;
  }

  const LANG_GLOBE_SVG = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" fill="#F8F8F8" stroke="#455762" stroke-width="2" />
      <ellipse cx="12" cy="12" rx="4.2" ry="9.2" fill="none" stroke="#66BDE6" stroke-width="1.8" />
      <path d="M3.3 9.2 H20.7 M3.3 14.8 H20.7" fill="none" stroke="#455762" stroke-width="1.7" stroke-linecap="round" />
    </svg>
  `;

  function refreshLangButton() {
    if (!langBtnEl || !langLabelEl) return;
    const arabic = isArabic();
    // On menu: show "العربية" to switch to Arabic, or "English" to switch back
    langLabelEl.textContent = arabic ? "English" : "العربية";
    langBtnEl.setAttribute("dir", arabic ? "ltr" : "rtl");
    langBtnEl.setAttribute(
      "aria-label",
      arabic ? "Switch language to English" : "تبديل اللغة إلى العربية",
    );
  }

  function refreshCredit() {
    if (!creditEl) return;
    const arabic = isArabic();
    creditEl.textContent = getCreditText();
    creditEl.setAttribute("dir", arabic ? "rtl" : "ltr");
  }

  function ensureLangButton() {
    const targetParent = getOverlayMountTarget();
    if (langBtnEl) {
      if (langBtnEl.parentElement !== targetParent) {
        targetParent.appendChild(langBtnEl);
      }
      return langBtnEl;
    }

    langBtnEl = document.createElement("button");
    langBtnEl.id = "messenger-lang-btn";
    langBtnEl.type = "button";
    langBtnEl.innerHTML = LANG_GLOBE_SVG;

    langLabelEl = document.createElement("span");
    langLabelEl.className = "m-lang-label";
    langBtnEl.appendChild(langLabelEl);

    const stopBubble = (e) => {
      e.stopPropagation();
    };
    langBtnEl.addEventListener("pointerdown", stopBubble);
    langBtnEl.addEventListener("mousedown", stopBubble);
    langBtnEl.addEventListener("touchstart", stopBubble, { passive: true });
    langBtnEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleLang();
      refreshLangButton();
      refreshCredit();
    });

    refreshLangButton();
    targetParent.appendChild(langBtnEl);
    return langBtnEl;
  }

  function ensureCredit() {
    const targetParent = getOverlayMountTarget();
    if (creditEl) {
      if (creditEl.parentElement !== targetParent) {
        targetParent.appendChild(creditEl);
      }
      return creditEl;
    }

    creditEl = document.createElement("div");
    creditEl.id = "messenger-credit";
    creditEl.setAttribute("role", "note");
    refreshCredit();
    targetParent.appendChild(creditEl);
    return creditEl;
  }

  function syncLangButtonVisibility() {
    ensureLangButton();
    ensureCredit();
    const showMenuOverlays = Boolean(state.introMenuVisible);
    if (langBtnEl) {
      langBtnEl.classList.toggle("is-visible", showMenuOverlays);
    }
    if (creditEl) {
      creditEl.classList.toggle("is-visible", showMenuOverlays);
    }
  }

  function syncJoystickVisibility() {
    const phone = isPhoneDevice();
    const activePlay = isActiveGameplay();
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.classList.toggle("is-phone-gameplay", phone && activePlay);
    }

    if (!phone) {
      if (joyRootEl) {
        joyRootEl.classList.remove("is-visible");
      }
      resetJoystick();
      return;
    }

    ensureMobileJoystick();
    joyRootEl.classList.toggle("is-visible", activePlay);
    if (!activePlay) {
      resetJoystick();
    }
  }

  function makeHudChip(keyLabel, actionLabel) {
    const chip = document.createElement("span");
    chip.className = "m-vhud-chip";
    if (keyLabel) {
      const k = document.createElement("span");
      k.className = "m-vhud-key";
      k.textContent = keyLabel;
      chip.appendChild(k);
    }
    if (actionLabel) {
      const lbl = document.createElement("span");
      lbl.textContent = actionLabel;
      chip.appendChild(lbl);
    }
    return chip;
  }

  function ensureVehicleHud() {
    const targetParent = getOverlayMountTarget();
    if (vehicleHudEl) {
      if (vehicleHudEl.parentElement !== targetParent) {
        targetParent.appendChild(vehicleHudEl);
      }
      return vehicleHudEl;
    }
    vehicleHudEl = document.createElement("div");
    vehicleHudEl.id = "messenger-vehicle-hud";
    vehicleHudEl.setAttribute("aria-live", "polite");
    targetParent.appendChild(vehicleHudEl);
    return vehicleHudEl;
  }

  function syncVehicleHud(force = false) {
    ensureVehicleHud();
    const activePlay = isActiveGameplay();
    const phone = isPhoneDevice();
    const pt = vehicleState.promptType;
    const show = activePlay && !phone && Boolean(pt);
    const key = `${show}|${pt || ""}|${isArabic() ? "ar" : "en"}`;
    if (!force && key === lastVehicleHudKey) return;
    lastVehicleHudKey = key;

    vehicleHudEl.classList.toggle("is-visible", show);
    if (!show) return;

    vehicleHudEl.replaceChildren();
    const spaceKey = trText("Space");
    const ctrlKey = trText("Ctrl");

    if (pt === "near-ufo") {
      vehicleHudEl.appendChild(makeHudChip("F", trText("Fly UFO")));
    } else if (pt === "near-boat") {
      vehicleHudEl.appendChild(makeHudChip("F", trText("Board Boat")));
    } else if (pt === "near-bike") {
      vehicleHudEl.appendChild(makeHudChip("F", trText("Ride Bicycle")));
    } else if (pt === "can-glide") {
      vehicleHudEl.appendChild(makeHudChip(spaceKey, trText("Deploy Glider")));
    } else if (pt === "gliding") {
      vehicleHudEl.appendChild(makeHudChip("WASD", trText("Steer")));
      vehicleHudEl.appendChild(makeHudChip(spaceKey, trText("Stow Glider")));
    } else if (pt === "boat-ride") {
      vehicleHudEl.appendChild(makeHudChip("WASD", trText("Steer")));
      vehicleHudEl.appendChild(makeHudChip("F", trText("Exit Boat")));
    } else if (pt === "bike-ride") {
      vehicleHudEl.appendChild(makeHudChip("WASD", trText("Drive")));
      vehicleHudEl.appendChild(makeHudChip("F", trText("Exit Bicycle")));
    } else if (pt === "ufo-pilot") {
      vehicleHudEl.appendChild(makeHudChip("WASD", trText("Fly")));
      vehicleHudEl.appendChild(makeHudChip(spaceKey, `↑ ${trText("Up")}`));
      vehicleHudEl.appendChild(makeHudChip(ctrlKey, `↓ ${trText("Down")}`));
      vehicleHudEl.appendChild(makeHudChip("F", trText("Exit")));
    }
  }

  function bindHoldButton(btn, onDown, onUp) {
    let activePointerId = null;
    const stopAll = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    btn.addEventListener("pointerdown", (e) => {
      stopAll(e);
      if (activePointerId !== null) return;
      activePointerId = e.pointerId;
      btn.classList.add("is-pressed");
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      onDown?.();
    });
    const release = (e) => {
      if (activePointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
      if (e) stopAll(e);
      activePointerId = null;
      btn.classList.remove("is-pressed");
      onUp?.();
    };
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("lostpointercapture", () => release());
    btn.addEventListener("touchstart", stopAll, { passive: false });
    btn.addEventListener("click", stopAll);
  }

  function ensureMobileActions() {
    const targetParent = getOverlayMountTarget();
    if (mobActionsEl) {
      if (mobActionsEl.parentElement !== targetParent) {
        targetParent.appendChild(mobActionsEl);
      }
      return mobActionsEl;
    }

    mobActionsEl = document.createElement("div");
    mobActionsEl.id = "messenger-mobile-actions";

    const topRow = document.createElement("div");
    topRow.className = "m-mob-row";

    const bottomRow = document.createElement("div");
    bottomRow.className = "m-mob-row";

    mobInteractBtn = document.createElement("button");
    mobInteractBtn.type = "button";
    mobInteractBtn.className = "m-mob-btn is-pill";
    mobInteractBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      mobInteractBtn.classList.add("is-pressed");
      vehicleActions.onInteract?.();
    });
    const clearInteractPress = (e) => {
      e.stopPropagation();
      mobInteractBtn.classList.remove("is-pressed");
    };
    mobInteractBtn.addEventListener("pointerup", clearInteractPress);
    mobInteractBtn.addEventListener("pointercancel", clearInteractPress);
    mobInteractBtn.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
    mobInteractBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    mobDescendBtn = document.createElement("button");
    mobDescendBtn.type = "button";
    mobDescendBtn.className = "m-mob-btn";
    bindHoldButton(
      mobDescendBtn,
      () => vehicleActions.onDescend?.(true),
      () => vehicleActions.onDescend?.(false),
    );

    mobJumpBtn = document.createElement("button");
    mobJumpBtn.type = "button";
    mobJumpBtn.className = "m-mob-btn";
    bindHoldButton(
      mobJumpBtn,
      () => vehicleActions.onJumpOrGlider?.(true),
      () => vehicleActions.onJumpOrGlider?.(false),
    );

    topRow.appendChild(mobInteractBtn);
    topRow.appendChild(mobDescendBtn);
    bottomRow.appendChild(mobJumpBtn);
    mobActionsEl.appendChild(topRow);
    mobActionsEl.appendChild(bottomRow);
    targetParent.appendChild(mobActionsEl);
    return mobActionsEl;
  }

  function syncMobileActions(force = false) {
    const phone = isPhoneDevice();
    const activePlay = isActiveGameplay();
    const visible = phone && activePlay;
    const { mode, promptType, canInteract, canGlide } = vehicleState;
    const key = `${visible}|${mode}|${promptType || ""}|${canInteract}|${canGlide}|${isArabic() ? "ar" : "en"}`;
    if (!force && key === lastMobActionsKey) return;
    lastMobActionsKey = key;

    if (!phone && !mobActionsEl) return;
    ensureMobileActions();
    mobActionsEl.classList.toggle("is-visible", visible);
    if (!visible) return;

    // Interact button (Fly UFO / Board Boat / Ride Bicycle / Exit)
    if (canInteract) {
      let interactLabel = trText("Exit");
      if (promptType === "near-ufo") interactLabel = trText("Fly UFO");
      else if (promptType === "near-boat") interactLabel = trText("Board Boat");
      else if (promptType === "near-bike") interactLabel = trText("Ride Bicycle");
      else if (mode === "ufo") interactLabel = trText("Exit UFO");
      else if (mode === "boat") interactLabel = trText("Exit Boat");
      else if (mode === "bike") interactLabel = trText("Exit Bicycle");
      mobInteractBtn.innerHTML = `${MOBILE_INTERACT_SVG}<span>${interactLabel}</span>`;
      mobInteractBtn.classList.add("is-shown");
    } else {
      mobInteractBtn.classList.remove("is-shown");
    }

    // Descend button (UFO flight only)
    if (mode === "ufo") {
      mobDescendBtn.innerHTML = `${MOBILE_DOWN_SVG}<span>${trText("Down")}</span>`;
      mobDescendBtn.classList.add("is-shown");
    } else {
      mobDescendBtn.classList.remove("is-shown");
    }

    // Primary right action button: Up (UFO) | Glider (Air / Gliding) | Hidden on Bike (no jump) | Jump (Ground)
    if (mode === "bike") {
      mobJumpBtn.classList.remove("is-shown");
    } else {
      mobJumpBtn.classList.add("is-shown");
      if (mode === "ufo") {
        mobJumpBtn.classList.remove("is-pill");
        mobJumpBtn.innerHTML = `${MOBILE_UP_SVG}<span>${trText("Up")}</span>`;
      } else if (canGlide || mode === "gliding") {
        mobJumpBtn.classList.add("is-pill");
        mobJumpBtn.innerHTML = `${MOBILE_GLIDER_SVG}<span>${trText("Glider")}</span>`;
      } else {
        mobJumpBtn.classList.remove("is-pill");
        mobJumpBtn.innerHTML = `${MOBILE_JUMP_SVG}<span>${trText("Jump")}</span>`;
      }
    }
  }

  function tryRequestPointerLock() {
    if (isPhoneDevice() || isTouchOnlyDevice()) return;
    if (!interactionNode || !isActiveGameplay()) return;
    if (document.pointerLockElement === interactionNode) return;
    if (typeof interactionNode.requestPointerLock !== "function") return;
    try {
      const res = interactionNode.requestPointerLock();
      if (res && typeof res.catch === "function") {
        res.catch(() => {});
      }
    } catch {
      // Ignore pointer lock rejection
    }
  }

  function exitPointerLockIfNeeded() {
    if (document.pointerLockElement && typeof document.exitPointerLock === "function") {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  function syncCursorState() {
    const shouldHide =
      isActiveGameplay() &&
      !state.cursorPausedByEscape &&
      !isTouchOnlyDevice() &&
      !isPhoneDevice();
    document.documentElement.classList.toggle("playing-cursor-hidden", shouldHide);
    if (interactionNode) {
      interactionNode.style.cursor = shouldHide ? "none" : "";
    }
    if (!shouldHide) {
      exitPointerLockIfNeeded();
    }
  }

  function syncHudVisibility() {
    if (!rootEl) ensureHud();
    if (isTouchOnlyDevice() || isPhoneDevice()) {
      rootEl.classList.remove("is-visible");
      return;
    }

    if (hasMoved || isHiding) {
      if (!isHiding) {
        rootEl.classList.remove("is-visible");
      }
      return;
    }

    if (isActiveGameplay()) {
      rootEl.classList.remove("is-hiding");
      rootEl.classList.add("is-visible");
    } else {
      rootEl.classList.remove("is-visible");
    }
  }

  function dismissHudOnMove(pressedCode) {
    if (isPhoneDevice() || isTouchOnlyDevice()) return;
    if (hasMoved || isHiding) return;
    if (!isActiveGameplay()) return;

    hasMoved = true;
    isHiding = true;
    ensureHud();

    const letter = pressedCode ? CODE_TO_LETTER[pressedCode] : null;
    if (letter && keyEls[letter]) {
      keyEls[letter].classList.add("is-pressed");
    }

    clearTimeout(hideTimeout);
    hideTimeout = setTimeout(() => {
      if (!rootEl) return;
      rootEl.classList.add("is-hiding");
      setTimeout(() => {
        isHiding = false;
        if (rootEl) {
          rootEl.classList.remove("is-visible", "is-hiding");
        }
      }, 280);
    }, letter ? 120 : 0);
  }

  function consumeSkipFirstMouseMove() {
    if (!ignoreFirstMouseMove) return false;
    ignoreFirstMouseMove = false;
    return true;
  }

  let wasLocked = false;

  function onPointerLockChange() {
    const locked = Boolean(document.pointerLockElement);
    if (wasLocked && !locked && isActiveGameplay()) {
      state.cursorPausedByEscape = true;
      syncCursorState();
    } else if (locked) {
      state.cursorPausedByEscape = false;
      ignoreFirstMouseMove = true;
      syncCursorState();
    }
    wasLocked = locked;
  }

  function onWindowKeyDown(e) {
    if (e.code === "Escape" && isActiveGameplay() && !state.cursorPausedByEscape) {
      state.cursorPausedByEscape = true;
      syncCursorState();
      return;
    }
    if (MOVE_KEYS.has(e.code) && isActiveGameplay()) {
      dismissHudOnMove(e.code);
    }
  }

  function onCanvasPointerDown(e) {
    if (isPhoneDevice()) {
      tryLockLandscape();
      return;
    }
    if (e.pointerType && e.pointerType !== "mouse") return;
    if (!isActiveGameplay()) return;
    state.cursorPausedByEscape = false;
    ignoreFirstMouseMove = true;
    syncCursorState();
    tryRequestPointerLock();
  }

  function onViewportChange() {
    const prevForced = lastForcedLandscape;
    const prevPhone = lastIsPhone;
    const info = syncPhoneOrientation();
    if (
      orientationChangeCb &&
      (info.forcedLandscape !== prevForced || info.isPhone !== prevPhone)
    ) {
      orientationChangeCb(info);
    }
  }

  document.addEventListener("pointerlockchange", onPointerLockChange);
  window.addEventListener("keydown", onWindowKeyDown);
  window.addEventListener("resize", onViewportChange);
  window.addEventListener("orientationchange", onViewportChange);
  window.addEventListener("blur", resetJoystick);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") resetJoystick();
  });

  onLanguageChange(() => {
    refreshLangButton();
    refreshCredit();
    syncVehicleHud(true);
    syncMobileActions(true);
  });

  syncPhoneOrientation();
  ensureCredit();
  syncLangButtonVisibility();

  return {
    attachInteractionNode(node) {
      if (interactionNode === node) return;
      if (interactionNode) {
        interactionNode.removeEventListener("pointerdown", onCanvasPointerDown);
      }
      interactionNode = node;
      if (interactionNode) {
        interactionNode.addEventListener("pointerdown", onCanvasPointerDown);
      }
      syncPhoneOrientation();
      syncCursorState();
      syncJoystickVisibility();
      syncLangButtonVisibility();
      syncVehicleHud(true);
      syncMobileActions(true);
    },
    bindOrientationChange(cb) {
      orientationChangeCb = typeof cb === "function" ? cb : null;
    },
    bindVehicleActions(cbs = {}) {
      vehicleActions = {
        onInteract: typeof cbs.onInteract === "function" ? cbs.onInteract : null,
        onJumpOrGlider: typeof cbs.onJumpOrGlider === "function" ? cbs.onJumpOrGlider : null,
        onDescend: typeof cbs.onDescend === "function" ? cbs.onDescend : null,
      };
    },
    setVehicleHudState(nextState = {}) {
      vehicleState = {
        mode: nextState.mode || "foot",
        promptType: nextState.promptType || null,
        canInteract: Boolean(nextState.canInteract),
        canGlide: Boolean(nextState.canGlide),
      };
      syncVehicleHud();
      syncMobileActions();
    },
    setIntroMenuVisible(visible) {
      state.introMenuVisible = Boolean(visible);
      syncLangButtonVisibility();
    },
    setControlsEnabled(enabled) {
      state.controlsEnabled = Boolean(enabled);
      if (enabled) {
        state.cursorPausedByEscape = false;
        ignoreFirstMouseMove = true;
      } else {
        resetJoystick();
      }
      syncCursorState();
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    },
    setDialogShown(shown) {
      state.dialogShown = Boolean(shown);
      if (!shown) ignoreFirstMouseMove = true;
      syncCursorState();
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    },
    setTraitsShown(shown) {
      state.traitsShown = Boolean(shown);
      if (!shown) ignoreFirstMouseMove = true;
      syncCursorState();
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    },
    setChecklistShown(shown) {
      state.checklistShown = Boolean(shown);
      if (!shown) ignoreFirstMouseMove = true;
      syncCursorState();
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    },
    setEmojisShown(shown) {
      state.emojisShown = Boolean(shown);
      if (!shown) ignoreFirstMouseMove = true;
      syncCursorState();
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    },
    setEndScreenShown(shown) {
      state.endScreenShown = Boolean(shown);
      if (!shown) ignoreFirstMouseMove = true;
      syncCursorState();
      syncHudVisibility();
      syncJoystickVisibility();
      syncVehicleHud();
      syncMobileActions();
    },
    notifyCharacterMoving() {
      if (!hasMoved && isActiveGameplay()) {
        dismissHudOnMove(null);
      }
    },
    isMouseCameraActive,
    consumeSkipFirstMouseMove,
    isPhoneMode: isPhoneDevice,
    isForcedLandscape,
    syncPhoneOrientation,
    mapClientPoint,
    getJoystickState() {
      return joystickState;
    },
    resetJoystick,
  };
}

