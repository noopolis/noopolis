import { cityCamera } from "../../../shared/canvas2d/city-painter.js";
import { cameraFlight, framingPose } from "../../../shared/canvas2d/camera-flight.js";
import { zoomAt } from "../../../shared/canvas2d/city-cutaway.js";
import { frameOf, roomCorners } from "../layout/summit-frames.ts";

export function summitCamera(state, b, refresh, signal) {
  const flight = cameraFlight(signal);
  let current,
    home,
    scene,
    floorMove;
  const stop = () => {
    flight.cancel();
    floorMove = null;
  };
  function target(key) {
    const deck = scene.decks.find((d) => d.key === key),
      r = b.rooms.find((r) => r.key === key);
    const selected = scene.labels.filter((l) =>
      deck ? l.room.floor === deck.index : r && (l.room === r || (!r.office && l.room.path.includes(r.groupId))),
    );
    return selected.length ? frameOf(selected.flatMap((l) => roomCorners(l, b))) : scene.frame;
  }
  function camera(frame, zoom, pan, pivot) {
    return cityCamera(
      frame.bounds,
      frame.height,
      { ...state, zoom, orbitPan: pan },
      home.w,
      home.h,
      state.cityPlan,
      pivot || frame.center,
      frame.points,
    );
  }
  function frame(key, animate, followStairs = false) {
    if (!home) return;
    stop();
    const f = target(key), end = camera(f, 1, { x: 0, y: 0 });
    const old = current || camera(scene.frame, state.zoom, state.orbitPan, state.summitCamera?.point);
    const finish = framingPose(state, old, end, home.fit);
    state.summitCamera = { key, point: f.center, layout: scene.layout };
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish(1);
      return;
    }
    if (followStairs) {
      floorMove = finish;
      return;
    }
    flight.start(t => { finish(t); refresh(); });
  }
  function draw(next, w, h, room, floorProgress) {
    scene = next;
    const f = scene.frame;
    home = cityCamera(
      f.bounds,
      f.height,
      { ...state, zoom: 1, orbitPan: { x: 0, y: 0 } },
      w,
      h,
      state.cityPlan,
      f.center,
      f.points,
    );
    const key = room?.key || (state.buildingFloor == null ? "all" : "@floor/" + state.buildingFloor);
    if (!state.summitCamera || state.summitCamera.pending || state.summitCamera.layout !== scene.layout)
      frame(state.summitCamera?.pending || key, !!state.summitCamera?.pending);
    if (floorMove) {
      floorMove(floorProgress);
      if (floorProgress === 1) floorMove = null;
    }
    current = camera(f, state.zoom, state.orbitPan, state.summitCamera?.point);
    return current;
  }
  function zoom(delta, pivot) {
    if (!current) return;
    stop();
    const next = Math.max(
      0.48,
      Math.min(Math.max(18, 130 / home.fit), state.zoom + delta * (pivot ? 1 : state.zoom)),
    );
    if (delta < 0 && next < 1.6 && state.summitCamera?.point) {
      const at = current.project(scene.frame.center);
      state.orbitPan = { x: at.x - home.w / 2, y: at.y - home.h / 2 };
      state.summitCamera = { key: "all", point: scene.frame.center, layout: scene.layout };
    }
    zoomAt(state, next, current, pivot);
    if (delta < 0 && next < 1.6) {
      const gain = Math.max(0, (next - 1) / Math.max(0.001, current.scale / home.fit - 1));
      state.orbitPan.x *= gain;
      state.orbitPan.y *= gain;
    }
    refresh();
  }
  return { draw, frame, zoom, stop };
}
