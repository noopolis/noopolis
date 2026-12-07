import type { Point, SceneCamera } from "../layout/scene-camera.ts";
import { placeLabel, type Occupied } from "./scene-labels.ts";

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const title = (delta: number): string => (delta > 0 ? "Go up one floor" : "Go down one floor");

// A stair of the drawn floor, where its landing buttons hang.
export interface FloorStairs { index: number; at: Point }
// A request to a floor that also names what to show there; only the overview flag is read here.
export interface FloorVisit { overview?: boolean | null | undefined }
export interface FloorNavigation<V extends FloorVisit = FloorVisit> {
  sync(id: string, level: number, total: number, visible?: boolean, showAll?: boolean, names?: readonly string[]): void;
  request(level: number, visit?: V): boolean;
  landings(camera: SceneCamera, stairs: readonly (FloorStairs | null | undefined)[], occupied: Occupied[]): void;
  open(id: unknown): boolean;
  readonly position: number;
  readonly progress: number;
  readonly labelOpacity: number;
}
export interface FloorNavigationOptions<V extends FloorVisit> {
  signal: AbortSignal;
  change(level: number, visit?: V): void;
  draw(): void;
  overview?: boolean;
}

// The button a click landed on, if it carries a floor step.
const stepButton = (e: Event): HTMLElement | null => (e.target instanceof Element ? e.target.closest<HTMLElement>("[data-step]") : null);

export function floorNavigation<V extends FloorVisit = FloorVisit>(pane: HTMLElement,
  { signal, change, draw, overview = false }: FloorNavigationOptions<V>): FloorNavigation<V> {
  const control = document.createElement("div");
  control.className = "floor-stepper";
  control.setAttribute("role", "group");
  control.setAttribute("aria-label", "Floor navigation");
  const button = (delta: number, stairs = false): HTMLButtonElement => {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = stairs ? (delta > 0 ? "↑" : "↓") : (delta > 0 ? "›" : "‹");
    el.dataset["step"] = String(delta);
    el.title = title(delta);
    el.setAttribute("aria-label", stairs ? (delta > 0 ? "Take stairs up" : "Take stairs down") : title(delta));
    return el;
  };
  const down = button(-1),
    up = button(1);
  const center: HTMLOutputElement | HTMLSelectElement = overview ? document.createElement("output") : document.createElement("select");
  if (!overview) center.setAttribute("aria-label", "Building floor");
  control.append(down, center, up);
  control.hidden = true;
  (pane.querySelector(".world-hud-footer") || pane.querySelector(".world-hud") || pane).append(control);
  const space = pane.querySelector(".orbit-space");
  const markers = document.createElement("div");
  markers.className = "floor-landings";
  space?.append(markers);
  let scope: string | undefined,
    count = 0,
    target = 0,
    value = 0,
    progress = 1,
    all = false,
    frame = 0,
    enabled = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function stop(): void {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function display(): void {
    if (control.hidden === enabled) control.hidden = !enabled;
    if (down.disabled !== (target === 0)) down.disabled = target === 0;
    if (up.disabled !== (target === count - 1)) up.disabled = target === count - 1;
    const label = overview ? (all ? "All " + count : "Floor " + (target + 1) + " / " + count) : String(target);
    if (center.value !== label) center.value = label;
    const position = String(value);
    if (pane.dataset["floorPosition"] !== position) pane.dataset["floorPosition"] = position;
  }
  function sync(id: string, level: number, total: number, visible = true, showAll = false, names?: readonly string[]): void {
    if (scope !== id || count !== total) {
      stop();
      scope = id;
      count = total;
      target = value = level;
      progress = 1;
      all = showAll;
      if (!overview) {
        center.replaceChildren(
          ...Array.from({ length: count }, (_, i) => new Option(names?.[i] || "Floor " + (i + 1) + " / " + count, String(i))),
        );
      }
    } else if (level !== target || all !== showAll) {
      stop();
      target = value = level;
      progress = 1;
      all = showAll;
    }
    enabled = visible && count > 1;
    display();
  }
  function request(level: number, visit?: V): boolean {
    if (
      (!enabled && !visit) ||
      !Number.isInteger(level) ||
      level < 0 ||
      level >= count ||
      (level === target && !all && !visit)
    )
      return false;
    stop();
    const start = performance.now(),
      from = value;
    const duration = motion.matches ? 0 : (visit ? 600 : 360) + Math.min(3, Math.abs(level - from)) * 65;
    target = level;
    all = !!visit?.overview;
    progress = duration ? 0 : 1;
    change(level, visit);
    function tick(time: number): void {
      const t = duration ? clamp((time - start) / duration, 0, 1) : 1,
        k = t * t * (3 - 2 * t);
      progress = k;
      value = t === 1 ? level : from + (level - from) * k;
      display();
      draw();
      frame = t === 1 ? 0 : requestAnimationFrame(tick);
    }
    tick(start);
    return true;
  }
  const step = (delta: number): boolean => request(target + delta);
  control.addEventListener(
    "click",
    (e) => {
      const b = stepButton(e);
      if (b) step(Number(b.dataset["step"]));
    },
    { signal },
  );
  center.addEventListener("change", () => request(Number(center.value)), { signal });
  pane.addEventListener(
    "keydown",
    (e) => {
      if (!enabled || e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof Element && e.target.closest("input,textarea,select"))) return;
      if (e.key === "PageUp" || e.key === "PageDown") {
        e.preventDefault();
        step(e.key === "PageUp" ? 1 : -1);
      }
    },
    { signal },
  );
  markers.addEventListener(
    "click",
    (e) => {
      const b = stepButton(e);
      if (b) {
        e.stopPropagation();
        request(Number(b.parentElement?.dataset["level"]) + Number(b.dataset["step"]));
      }
    },
    { signal },
  );
  function landings(camera: SceneCamera, stairs: readonly (FloorStairs | null | undefined)[], occupied: Occupied[]): void {
    const visible = enabled ? stairs.filter((stair): stair is FloorStairs => !!stair) : [];
    for (let i = 0; i < visible.length; i++) {
      const stair = visible[i];
      if (!stair) continue;
      let marker = markers.children[i];
      if (!(marker instanceof HTMLElement)) {
        marker = document.createElement("span");
        marker.className = "floor-landing";
        marker.append(button(-1, true), button(1, true));
        markers.append(marker);
      }
      if (!(marker instanceof HTMLElement)) continue;
      marker.dataset["level"] = String(stair.index);
      if (marker.firstElementChild instanceof HTMLElement) marker.firstElementChild.hidden = stair.index <= 0;
      if (marker.lastElementChild instanceof HTMLElement) marker.lastElementChild.hidden = stair.index >= count - 1;
      const at = camera.project(stair.at);
      marker.hidden = at.x < 14 || at.x > camera.w - 14 || at.y < 12 || at.y > camera.h - 12;
      if (marker.hidden) continue;
      placeLabel(marker, at, camera, occupied, { anchor: 1, landing: true });
      if (marker.hidden) continue;
      const box = occupied.at(-1);
      if (!box) continue;
      const { x, y, w, h } = box;
      const sx = clamp(at.x - x, 0, w),
        sy = clamp(at.y - y, 0, h);
      const dx = at.x - x - sx,
        dy = at.y - y - sy;
      marker.style.setProperty("--stem-x", sx + "px");
      marker.style.setProperty("--stem-y", sy + "px");
      marker.style.setProperty("--stem-length", Math.hypot(dx, dy) + "px");
      marker.style.setProperty("--stem-angle", Math.atan2(dy, dx) + "rad");
    }
    while (markers.children.length > visible.length) markers.lastElementChild?.remove();
  }
  motion.addEventListener(
    "change",
    () => {
      if (frame && motion.matches) {
        stop();
        value = target;
        progress = 1;
        display();
        draw();
      }
    },
    { signal },
  );
  signal.addEventListener("abort", stop, { once: true });
  return {
    sync,
    request,
    landings,
    get position() {
      return value;
    },
    get progress() {
      return progress;
    },
    get labelOpacity() {
      return 1 - 2 * Math.abs(value - Math.round(value));
    },
    open(id) {
      if (typeof id !== "string" || !id.startsWith("@stairs/")) return false;
      request(Number(id.slice(8)));
      return true;
    },
  };
}
