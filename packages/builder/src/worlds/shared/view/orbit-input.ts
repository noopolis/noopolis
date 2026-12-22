import { clampTilt, dragOrbit } from "@noopolis/model";
import { wheelZoomStep } from "../layout/index.ts";

// The view state the pointer and keys steer: the camera tool, the angles, the pan and the zoom.
export interface OrbitUi { cameraTool?: string | undefined; yaw: number; tilt: number; zoom: number; orbitPan: { x: number; y: number } }
// What the pointer and keys ask the view to do.
export interface OrbitActions {
  draw(): void;
  zoom(step: number, at?: { x: number; y: number }, id?: string): void;
  open(id: string, roomKey?: string, fromKeyboard?: boolean): void;
  fit(): void;
  up(): void;
  interrupt?(): void;
  pan?(): void;
  orbitStart?(): void;
  orbit?(): void;
  minTilt?: number | undefined;
  panOnly?(): boolean;
  orbitOnly?(): boolean;
  look?(dx: number, dy: number): boolean;
}
interface Drag { id: number; x: number; y: number; moved: boolean; button: number; action: "pan" | "orbit" | null }

const element = (target: EventTarget | null): Element | null => (target instanceof Element ? target : null);
const isMod = (e: { metaKey: boolean; altKey: boolean }): boolean => e.metaKey || e.altKey;

export function bindOrbitInput(space: HTMLElement, u: OrbitUi, controls: HTMLElement, actions: OrbitActions, signal: AbortSignal): () => void {
  let meta = false,
    drag: Drag | null = null,
    pinch: number | null = null,
    twist: number | null = null,
    suppress = false,
    suppressContext = false;
  const touches = new Map<number, { x: number; y: number }>();
  const local = (x: number, y: number): { x: number; y: number } => {
    const r = space.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  const other = (): string => u.cameraTool === "orbit" ? "pan" : "orbit";
  const tool = (): string => actions.panOnly?.() ? "pan" : actions.orbitOnly?.() ? "orbit" : meta ? other() : u.cameraTool || "pan";
  const hint = controls.closest(".map-stage")?.querySelector("[data-camera-hint]");
  const dragHint = controls.closest(".map-stage")?.querySelector("[data-camera-drag]");
  const clampViewTilt = (tilt: number): number => {
    const clamped = clampTilt(tilt);
    return actions.minTilt !== undefined ? Math.max(actions.minTilt, clamped) : clamped;
  };
  function sync(): void {
    space.dataset["mode"] = tool();
    const resting = actions.panOnly?.() ? "pan" : actions.orbitOnly?.() ? "orbit" : u.cameraTool || "pan";
    if (dragHint) dragHint.textContent = "Drag to " + resting;
    if (hint) hint.textContent = actions.panOnly?.() || actions.orbitOnly?.() ? "" : "⌘ / Alt + drag to " + other();
    for (const button of controls.querySelectorAll<HTMLElement>("button"))
      button.setAttribute("aria-pressed", String(button.dataset["orbitTool"] === tool()));
  }
  function modifier(value: boolean): void {
    if (meta !== value) {
      meta = value;
      sync();
    }
  }
  function finish(e: PointerEvent): void {
    if (e.type === "lostpointercapture" && e.target !== space) return;
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = twist = null;
    if (drag?.id === e.pointerId) drag = null;
    try {
      if (space.hasPointerCapture(e.pointerId)) space.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }
    if (!drag) space.classList.remove("dragging");
  }
  controls.addEventListener(
    "click",
    (e) => {
      const button = element(e.target)?.closest<HTMLElement>("[data-orbit-tool]");
      if (button) {
        u.cameraTool = button.dataset["orbitTool"];
        sync();
      }
    },
    { signal },
  );
  window.addEventListener("keydown", (e) => modifier(isMod(e) || e.key === "Meta" || e.key === "Alt"), { signal });
  window.addEventListener("keyup", (e) => modifier((e.metaKey && e.key !== "Meta") || (e.altKey && e.key !== "Alt")), { signal });
  window.addEventListener(
    "blur",
    () => {
      modifier(false);
      drag = null;
      pinch = twist = null;
      touches.clear();
      space.classList.remove("dragging");
    },
    { signal },
  );
  space.addEventListener("pointerenter", (e) => modifier(isMod(e)), { signal });
  space.addEventListener(
    "contextmenu",
    (e) => {
      if (drag?.button === 2 || suppressContext || !actions.panOnly?.()) {
        e.preventDefault();
        suppressContext = false;
      }
    },
    { signal },
  );
  space.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      actions.interrupt?.();
      modifier(isMod(e));
      suppress = false;
      suppressContext = false;
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [a, b] = [...touches.values()];
        if (touches.size === 2 && a && b) {
          pinch = Math.hypot(a.x - b.x, a.y - b.y);
          twist = Math.atan2(b.y - a.y, b.x - a.x);
          for (const id of touches.keys()) {
            try { space.setPointerCapture(id); } catch { /* ignore */ }
          }
          drag = null;
          suppress = true;
          return;
        }
      }
      const press: Drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, button: e.button, action: null };
      drag = press;
      if (!element(e.target)?.closest("button")) space.focus({ preventScroll: true });
      if (press.button === 1) e.preventDefault();
    },
    { signal },
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!drag && !touches.size) return;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...touches.values()];
      if (pinch && touches.size === 2 && a && b) {
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance) actions.zoom(u.zoom * (distance / pinch - 1), local((a.x + b.x) / 2, (a.y + b.y) / 2));
        pinch = distance;
        // Twisting two fingers turns the view around the middle of the screen, as a map app does.
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        if (twist !== null && !actions.panOnly?.()) {
          const turn = Math.atan2(Math.sin(angle - twist), Math.cos(angle - twist));
          if (Math.abs(turn) > 0.002) {
            actions.orbitStart?.();
            u.yaw -= turn;
            actions.orbit?.();
            actions.draw();
          }
        }
        twist = angle;
        return;
      }
      const press = drag;
      if (!press || press.id !== e.pointerId) return;
      if (e.pointerType === "mouse" && !e.buttons) return finish(e);
      const dx = e.clientX - press.x,
        dy = e.clientY - press.y;
      if (!press.moved && Math.hypot(dx, dy) < 4) return;
      if (!press.moved) {
        try { space.setPointerCapture(e.pointerId); } catch { /* synthetic or already released */ }
        space.classList.add("dragging");
        press.moved = true;
      }
      modifier(isMod(e));
      const nextAction: "pan" | "orbit" =
        press.button === 1 ? "pan" : press.button === 2 ? (actions.panOnly?.() ? "pan" : "orbit") : tool() === "pan" ? "pan" : "orbit";
      const looking = actions.look?.(dx, dy);
      if (!looking && nextAction === "pan") {
        actions.pan?.();
        u.orbitPan.x += dx;
        u.orbitPan.y += dy;
      } else if (!looking) {
        if (press.action !== "orbit") actions.orbitStart?.();
        dragOrbit(u, { yaw: u.yaw, tilt: u.tilt }, -dx, dy);
        u.tilt = clampViewTilt(u.tilt);
        actions.orbit?.();
      }
      press.action = nextAction;
      press.x = e.clientX;
      press.y = e.clientY;
      suppress = true;
      if (press.button === 2) suppressContext = true;
      actions.draw();
    },
    { signal },
  );
  for (const event of ["pointerup", "pointercancel"] as const)
    window.addEventListener(event, finish, { signal });
  space.addEventListener("lostpointercapture", finish, { signal });
  space.addEventListener(
    "click",
    (e) => {
      if (suppress && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        suppress = false;
        return;
      }
      const node = element(e.target)?.closest<HTMLElement>("[data-orbit-id]");
      if (node?.dataset["orbitId"]) actions.open(node.dataset["orbitId"], node.dataset["roomKey"], e.detail === 0);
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
        element(e.target)?.closest<HTMLElement>("[data-orbit-id]")?.dataset["orbitId"],
      );
    },
    { signal, passive: false },
  );
  space.addEventListener(
    "keydown",
    (e) => {
      const vectors: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const d = vectors[e.key];
      if (d) {
        actions.interrupt?.();
        if (tool() === "pan") {
          actions.pan?.();
          u.orbitPan.x += d[0] * 30;
          u.orbitPan.y += d[1] * 30;
        } else {
          actions.orbitStart?.();
          u.yaw -= d[0] * 0.14;
          u.tilt = clampViewTilt(u.tilt + d[1] * 0.1);
          actions.orbit?.();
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
