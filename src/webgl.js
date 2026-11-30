/* by abeto - https://abeto.co */
import {
  A as App3D,
  a as set_active_reaction,
  b as active_reaction,
  c as active_effect,
  d as define_property,
  e as init_operations,
  f as array_from,
  g as component_root,
  h as create_text,
  i as is_array,
  j as branch,
  k as component_context,
  l as pop,
  p as push,
  s as set_active_effect,
} from "./app/App3D.js";
import { createControlsManager } from "./controlsHud.js";

if (!window.__messengerControls) {
  window.__messengerControls = createControlsManager();
}

const PASSIVE_EVENTS = ["touchstart", "touchmove"];

function isPassiveEvent(name) {
  return PASSIVE_EVENTS.includes(name);
}

const allRegisteredEvents = new Set();
const rootEventHandlers = new Set();
let currentEvent = null;

function handleDelegatedEvent(event) {
  var ownerDoc = this.ownerDocument;
  var eventType = event.type;
  var path = (event.composedPath && event.composedPath()) || [];
  var target = path[0] || event.target;

  currentEvent = event;

  var startIndex = 0;
  var previousRoot = currentEvent === event && event.__root;
  if (previousRoot) {
    var prevIndex = path.indexOf(previousRoot);
    if (prevIndex !== -1 && (this === document || this === window)) {
      event.__root = this;
      return;
    }
    var thisIndex = path.indexOf(this);
    if (thisIndex === -1) return;
    if (prevIndex <= thisIndex) {
      startIndex = prevIndex;
    }
  }

  target = path[startIndex] || event.target;
  if (target === this) return;

  define_property(event, "currentTarget", {
    configurable: true,
    get() {
      return target || ownerDoc;
    },
  });

  var prevReaction = active_reaction;
  var prevEffect = active_effect;
  set_active_reaction(null);
  set_active_effect(null);

  try {
    var firstError;
    var extraErrors = [];
    while (target !== null) {
      var nextParent = target.assignedSlot || target.parentNode || target.host || null;
      try {
        var handler = target["__" + eventType];
        if (handler != null && (!target.disabled || event.target === target)) {
          if (is_array(handler)) {
            var [fn, ...args] = handler;
            fn.apply(target, [event, ...args]);
          } else {
            handler.call(target, event);
          }
        }
      } catch (err) {
        if (firstError) {
          extraErrors.push(err);
        } else {
          firstError = err;
        }
      }
      if (event.cancelBubble || nextParent === this || nextParent === null) {
        break;
      }
      target = nextParent;
    }

    if (firstError) {
      for (let err of extraErrors) {
        queueMicrotask(() => {
          throw err;
        });
      }
      throw firstError;
    }
  } finally {
    event.__root = this;
    delete event.currentTarget;
    set_active_reaction(prevReaction);
    set_active_effect(prevEffect);
  }
}

const documentEventCounts = new Map();
const mountedComponents = new WeakMap();

function mount(Component, { target, anchor, props = {}, events, context }) {
  init_operations();

  var registeredEvents = new Set();
  var registerEvents = (eventNames) => {
    for (var i = 0; i < eventNames.length; i++) {
      var name = eventNames[i];
      if (!registeredEvents.has(name)) {
        registeredEvents.add(name);
        var passive = isPassiveEvent(name);
        target.addEventListener(name, handleDelegatedEvent, { passive });
        var count = documentEventCounts.get(name);
        if (count === undefined) {
          document.addEventListener(name, handleDelegatedEvent, { passive });
          documentEventCounts.set(name, 1);
        } else {
          documentEventCounts.set(name, count + 1);
        }
      }
    }
  };

  registerEvents(array_from(allRegisteredEvents));
  rootEventHandlers.add(registerEvents);

  var instance = undefined;
  var unmount = component_root(() => {
    var anchorNode = anchor ?? target.appendChild(create_text());
    return (
      branch(() => {
        if (context) {
          push({});
          var ctx = component_context;
          ctx.c = context;
        }
        if (events) {
          props.$$events = events;
        }
        instance = Component(anchorNode, props) || {};
        if (context) {
          pop();
        }
      }),
      () => {
        for (var name of registeredEvents) {
          target.removeEventListener(name, handleDelegatedEvent);
          var remaining = documentEventCounts.get(name) - 1;
          if (remaining === 0) {
            document.removeEventListener(name, handleDelegatedEvent);
            documentEventCounts.delete(name);
          } else {
            documentEventCounts.set(name, remaining);
          }
        }
        rootEventHandlers.delete(registerEvents);
        if (anchorNode !== anchor && anchorNode.parentNode) {
          anchorNode.parentNode.removeChild(anchorNode);
        }
      }
    );
  });

  mountedComponents.set(instance, unmount);
  return instance;
}

const VIEWPORT_CONTENT =
  "width=device-width, initial-scale=1.0, shrink-to-fit=no, minimal-ui, viewport-fit=cover";
const existingViewport = document.querySelector('meta[name="viewport"]');
if (existingViewport) {
  existingViewport.setAttribute("content", VIEWPORT_CONTENT);
} else {
  document.head.insertAdjacentHTML("beforeend", `<meta name="viewport" content="${VIEWPORT_CONTENT}">`);
}

declareGlobalWebgl();

function declareGlobalWebgl() {
  window.__webgl = {
    events: null,
    start: (options) => {
      let container = null;
      if (options != null && options.cnt) {
        container = options.cnt;
      } else {
        container = document.createElement("div");
        container.id = "app";
        document.body.prepend(container);
      }
      return mount(App3D, {
        target: container,
        props: {
          interactionNode: options == null ? undefined : options.interactionNode,
          relativePath: options == null ? undefined : options.relativePath,
        },
      }).ready;
    },
  };
}

export function startWebGL() {
  return window.__webgl.start();
}
