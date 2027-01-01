import { cityHome } from "@noopolis/model";
import type { Bounds, Point, SceneCamera } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import { pivotStreet } from "./street-pivot.ts";
import type { StreetUi } from "./street-view-types.ts";

const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const ease = (n: number): number => n * n * (3 - 2 * n);

function tourStop(places: readonly StreetBuilding[], center: Point): StreetBuilding | undefined {
  const distance = (p: StreetBuilding): number => Math.hypot(p.x - (center[0] ?? 0), p.z - (center[2] ?? 0));
  const rank = (p: StreetBuilding): number => (p.members.length ? 0 : 2) + (p.kind === "house" ? 0 : 1);
  return [...places].sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b))[0];
}

function interiorZoom(camera: SceneCamera, place: StreetBuilding, tilt: number): number {
  const { width, depth, height } = place.shell;
  const [rx, , rz] = camera.right;
  const across = Math.abs(rx) * width + Math.abs(rz) * depth;
  const tall =
    Math.sin(tilt) * (Math.abs(rz) * width + Math.abs(rx) * depth) +
    (Math.cos(tilt) * height) / place.plan.floors.length;
  const verticalFill = camera.h < 240 ? 0.9 : 0.73;
  return Math.min((camera.w * 0.74) / across, (camera.h * verticalFill) / tall) / camera.fit;
}

// What the tour needs of the view it plays in.
export interface CityTourOptions {
  pane: HTMLElement;
  toolbar: HTMLElement;
  state: StreetUi;
  bounds: Bounds;
  places: readonly StreetBuilding[];
  camera: () => SceneCamera | undefined;
  draw: () => void;
  autoplay: boolean;
  signal: AbortSignal;
}
export interface CityTour { ready(): void; stop(): void; readonly active: boolean }

export function cityTour({ pane, toolbar, state, bounds, places, camera, draw, autoplay, signal }: CityTourOptions): CityTour | undefined {
  const [l = 0, r = 0, b = 0, t = 0] = bounds,
    town: Point = [(l + r) / 2, 5.1 * 0.43, (b + t) / 2];
  const found = tourStop(places, town);
  if (!found) return;
  const place: StreetBuilding = found;
  const home: number[] = [place.x, place.shell.base + (place.shell.height / place.plan.floors.length) * 0.36, place.z];
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.cityTourButton = "";
  button.title = "Visit " + place.name + " from the street";
  toolbar.append(button);
  let nextFrame = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    active = false,
    played = false;
  let pending =
    autoplay &&
    !state.cityTourSeen &&
    !motion.matches &&
    !state.cityPlan &&
    !state.cityAnchor &&
    !state.cityTarget &&
    state.zoom === 1 &&
    !state.orbitPan.x &&
    !state.orbitPan.y &&
    state.yaw === cityHome.yaw &&
    state.tilt === cityHome.tilt;
  if (autoplay) state.cityTourSeen = true;
  function phase(name: string): void {
    pane.dataset["tour"] = name;
    button.textContent = active
      ? "Stop tour"
      : motion.matches
        ? "Show interior"
        : played
          ? "Replay tour"
          : "Play tour";
  }
  function stop(): void {
    pending = state.cityTourAsked = false;
    cancelAnimationFrame(nextFrame);
    clearTimeout(timer);
    if (active) {
      active = false;
      phase("stopped");
    }
  }
  function arrive(): void {
    active = false;
    phase("complete");
  }
  // Rebase the pivot at its current screen position before moving it to the centre.
  function approach(name: string, center: Point, toZoom: () => number, toTilt: number, ms: number, done: () => void): void {
    const cam = camera(),
      fromZoom = state.zoom,
      fromTilt = state.tilt;
    if (!cam) return;
    pivotStreet(cam, state, center);
    const { x: dx, y: dy } = state.orbitPan;
    phase(name);
    const start = performance.now();
    function tick(now: number): void {
      if (!active) return;
      const t = clamp((now - start) / ms),
        k = ease(t);
      state.zoom = fromZoom * Math.pow(toZoom() / fromZoom, k);
      state.tilt = fromTilt + (toTilt - fromTilt) * k;
      state.orbitPan = { x: dx * (1 - k), y: dy * (1 - k) };
      if (t === 1 && name === "entering") active = false;
      draw();
      if (t === 1) done();
      else nextFrame = requestAnimationFrame(tick);
    }
    tick(start);
  }
  function enter(): void {
    state.cityFloor = 0;
    state.cityFloorPlace = state.cityTarget = place.id;
    const tilt = Math.max(0.9, state.tilt);
    const zoom = (): number => {
      const cam = camera();
      return cam ? interiorZoom(cam, place, tilt) : state.zoom;
    };
    if (motion.matches) {
      active = false;
      Object.assign(state, { cityAnchor: home, zoom: zoom(), tilt, orbitPan: { x: 0, y: 0 } });
      draw();
      arrive();
    } else approach("entering", home, zoom, tilt, 2200, arrive);
  }
  function play(initial = false): void {
    if (!camera() || state.cityPlan) return;
    pending = state.cityTourAsked = false;
    active = true;
    played = true;
    if (motion.matches) {
      enter();
      return;
    }
    if (initial) state.zoom = 0.72;
    state.cityTarget = null;
    approach(
      "approaching",
      town,
      () => 1,
      cityHome.tilt,
      1350,
      () => {
        phase("pause");
        // Wait one animation frame after draw() so slow frames do not eat into the 2.2 s pause over the town.
        nextFrame = requestAnimationFrame(() => { if (active) timer = setTimeout(enter, 2200); });
      },
    );
  }
  function ready(): void {
    if (document.hidden || !camera()) return;
    if (state.cityTourAsked) play();
    else if (pending) play(true);
  }
  const panel = pane.closest(".map-panel");
  if (!panel) throw new Error("The city pane sits outside a map panel");
  const interrupt = (e: Event): void => {
    if (!(e.target instanceof Node && button.contains(e.target))) stop();
  };
  for (const ev of ["pointerdown", "wheel", "keydown", "click", "change", "dragstart"])
    panel.addEventListener(ev, interrupt, { capture: true, passive: true, signal });
  button.addEventListener("click", () => (active ? stop() : play()), { signal });
  window.addEventListener("noopolis:start-tour", () => play(), { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        if (active) stop();
      } else ready();
    },
    { signal },
  );
  motion.addEventListener(
    "change",
    () => {
      stop();
      phase("idle");
    },
    { signal },
  );
  signal.addEventListener("abort", () => { stop(); button.remove(); }, { once: true });
  phase("idle");
  return { ready, stop, get active() { return active; } };
}
