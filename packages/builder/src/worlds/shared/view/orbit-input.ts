// @ts-nocheck
import { clampTilt, dragOrbit } from "@noopolis/model";
import { wheelZoomStep } from "../layout/zoom.ts";

export function bindOrbitInput(space, u, controls, actions, signal) {
  let meta = false,
    drag,
    pinch,
    suppress = false;
  const touches = new Map();
  const local = (x, y) => {
    const r = space.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  const other = () => u.cameraTool === "orbit" ? "pan" : "orbit";
  const tool = () => actions.panOnly?.() ? "pan" : meta ? other() : u.cameraTool || "pan";
  const hint = controls.closest(".map-stage")?.querySelector("[data-camera-hint]");
  function sync() {
    space.dataset.mode = tool();
    if (hint) hint.textContent = actions.panOnly?.() ? "Drag to pan" : "Hold ⌘ to " + other();
    for (const button of controls.querySelectorAll("button"))
      button.setAttribute("aria-pressed", String(button.dataset.orbitTool === tool()));
  }
  function modifier(value) {
    if (meta !== value) {
      meta = value;
      sync();
    }
  }
  function finish(e) {
    if (e.type === "lostpointercapture" && e.target !== space) return;
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (drag?.id === e.pointerId) drag = null;
    if (space.hasPointerCapture(e.pointerId)) space.releasePointerCapture(e.pointerId);
    if (!drag) space.classList.remove("dragging");
  }
  controls.addEventListener(
    "click",
    (e) => {
      const button = e.target.closest("[data-orbit-tool]");
      if (button) {
        u.cameraTool = button.dataset.orbitTool;
        sync();
      }
    },
    { signal },
  );
  window.addEventListener("keydown", (e) => modifier(e.metaKey || e.key === "Meta"), { signal });
  window.addEventListener("keyup", (e) => modifier(e.metaKey && e.key !== "Meta"), { signal });
  window.addEventListener(
    "blur",
    () => {
      modifier(false);
      drag = null;
      pinch = null;
      touches.clear();
      space.classList.remove("dragging");
    },
    { signal },
  );
  space.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      actions.interrupt?.();
      modifier(e.metaKey);
      suppress = false;
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          const [a, b] = touches.values();
          pinch = Math.hypot(a.x - b.x, a.y - b.y);
          for (const id of touches.keys()) space.setPointerCapture(id);
          drag = null;
          suppress = true;
          return;
        }
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, middle: e.button === 1 };
      if (!e.target.closest("button")) space.focus({ preventScroll: true });
      if (drag.middle) e.preventDefault();
    },
    { signal },
  );
  space.addEventListener(
    "pointermove",
    (e) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size === 2) {
        const [a, b] = touches.values(),
          distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance) actions.zoom(u.zoom * (distance / pinch - 1), local((a.x + b.x) / 2, (a.y + b.y) / 2));
        pinch = distance;
        return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      if (!e.buttons) return finish(e);
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      if (!drag.moved) {
        space.setPointerCapture(e.pointerId);
        space.classList.add("dragging");
        drag.moved = true;
      }
      modifier(e.metaKey);
      if (drag.middle || tool() === "pan") {
        actions.pan?.();
        u.orbitPan.x += dx;
        u.orbitPan.y += dy;
      } else dragOrbit(u, { yaw: u.yaw, tilt: u.tilt }, -dx, dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
      suppress = true;
      actions.draw();
    },
    { signal },
  );
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    space.addEventListener(event, finish, { signal });
  space.addEventListener(
    "click",
    (e) => {
      if (suppress && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        suppress = false;
        return;
      }
      const node = e.target.closest("[data-orbit-id]");
      if (node) actions.open(node.dataset.orbitId, node.dataset.roomKey);
    },
    { signal, capture: true },
  );
  space.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      actions.zoom(
        wheelZoomStep(u.zoom, e, space.clientHeight),
        local(e.clientX, e.clientY),
        e.target.closest("[data-orbit-id]")?.dataset.orbitId,
      );
    },
    { signal, passive: false },
  );
  space.addEventListener(
    "keydown",
    (e) => {
      const vectors = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const d = vectors[e.key];
      if (d) {
        actions.interrupt?.();
        if (tool() === "pan") {
          actions.pan?.();
          u.orbitPan.x += d[0] * 30;
          u.orbitPan.y += d[1] * 30;
        } else {
          u.yaw -= d[0] * 0.14;
          u.tilt = clampTilt(u.tilt + d[1] * 0.1);
        }
        actions.draw();
      } else if (["+", "=", "-"].includes(e.key)) actions.zoom(e.key === "-" ? -0.16 : 0.16);
      else if (e.key === "Home") actions.fit();
      else if (e.key === "Backspace") actions.up();
      else return;
      e.preventDefault();
    },
    { signal },
  );
  sync();
  return sync;
}
