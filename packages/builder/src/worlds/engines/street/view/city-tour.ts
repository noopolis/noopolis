// @ts-nocheck
import { cityHome } from "@noopolis/model";
import { pivotOn } from "../../../shared/three/city-cutaway.ts";

const clamp = (n) => Math.max(0, Math.min(1, n));
const ease = (n) => n * n * (3 - 2 * n);

function tourStop(places, center) {
  const distance = (p) => Math.hypot(p.x - center[0], p.z - center[2]);
  const rank = (p) => (p.members.length ? 0 : 2) + (p.kind === "house" ? 0 : 1);
  return [...places].sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b))[0];
}

function interiorZoom(camera, place, tilt) {
  const { width, depth, height } = place.shell;
  const [rx, , rz] = camera.right;
  const across = Math.abs(rx) * width + Math.abs(rz) * depth;
  const tall =
    Math.sin(tilt) * (Math.abs(rz) * width + Math.abs(rx) * depth) +
    (Math.cos(tilt) * height) / place.plan.floors.length;
  const verticalFill = camera.h < 240 ? 0.9 : 0.73;
  return Math.min((camera.w * 0.74) / across, (camera.h * verticalFill) / tall) / camera.fit;
}

export function cityTour({ pane, toolbar, state, bounds, places, camera, draw, autoplay, signal }) {
  const [l, r, b, t] = bounds,
    town = [(l + r) / 2, 5.1 * 0.43, (b + t) / 2];
  const place = tourStop(places, town);
  if (!place) return;
  const home = [place.x, place.shell.base + (place.shell.height / place.plan.floors.length) * 0.36, place.z];
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.cityTourButton = "";
  button.title = "Visit " + place.name + " from the street";
  toolbar.append(button);
  let nextFrame,
    timer,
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
  function phase(name) {
    pane.dataset.tour = name;
    button.textContent = active
      ? "Stop tour"
      : motion.matches
        ? "Show interior"
        : played
          ? "Replay tour"
          : "Play tour";
  }
  function stop() {
    pending = false;
    cancelAnimationFrame(nextFrame);
    clearTimeout(timer);
    if (active) {
      active = false;
      phase("stopped");
    }
  }
  function arrive() {
    active = false;
    phase("complete");
  }
  // Rebase the pivot at its current screen position before moving it to the centre.
  function approach(name, center, toZoom, toTilt, ms, done) {
    const cam = camera(),
      fromZoom = state.zoom,
      fromTilt = state.tilt;
    pivotOn(cam, state, center);
    const { x: dx, y: dy } = state.orbitPan;
    phase(name);
    const start = performance.now();
    function tick(now) {
      if (!active) return;
      const t = clamp((now - start) / ms),
        k = ease(t);
      state.zoom = fromZoom * Math.pow(toZoom() / fromZoom, k);
      state.tilt = fromTilt + (toTilt - fromTilt) * k;
      state.orbitPan = { x: dx * (1 - k), y: dy * (1 - k) };
      draw();
      if (t === 1) done();
      else nextFrame = requestAnimationFrame(tick);
    }
    tick(start);
  }
  function enter() {
    state.cityFloor = 0;
    state.cityFloorPlace = state.cityTarget = place.id;
    const tilt = Math.max(0.9, state.tilt);
    const zoom = () => interiorZoom(camera(), place, tilt);
    if (motion.matches) {
      Object.assign(state, { cityAnchor: home, zoom: zoom(), tilt, orbitPan: { x: 0, y: 0 } });
      draw();
      arrive();
    } else approach("entering", home, zoom, tilt, 2200, arrive);
  }
  function play(initial = false) {
    if (!camera() || state.cityPlan) return;
    pending = false;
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
        timer = setTimeout(enter, 2200);
      },
    );
  }
  function ready() {
    if (pending && !document.hidden && camera()) play(true);
  }
  const panel = pane.closest(".map-panel");
  const interrupt = (e) => {
    if (!button.contains(e.target)) stop();
  };
  for (const ev of ["pointerdown", "wheel", "keydown", "click", "change", "dragstart"])
    panel.addEventListener(ev, interrupt, { capture: true, passive: true, signal });
  button.addEventListener("click", () => (active ? stop() : play()), { signal });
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
  return { ready, stop };
}
