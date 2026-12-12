import { describe, expect, it } from "vitest";
import { sceneCamera } from "../layout/index.ts";
import { keepPanOver, panBackInside, panKeeper } from "./pan-bounds.ts";

// A flat top-down camera: one world unit is one pixel, shifted by the pan.
const camera = (pan: { x: number; y: number }) => ({
  w: 200, h: 100,
  project: (p: readonly number[]) => ({ x: (p[0] ?? 0) + pan.x, y: (p[2] ?? 0) + pan.y }),
});
const area: [number, number, number, number] = [0, 200, 0, 100];

describe("dragging stays over the area the view may show", () => {
  it("leaves a pan that keeps the middle of the view over the area", () => {
    expect(panBackInside(camera({ x: 60, y: -30 }), area)).toEqual({ x: 0, y: 0 });
  });

  it("pulls a pan that dragged the area off the middle back to its edge", () => {
    const pan = { x: 400, y: -300 };
    const view = keepPanOver(area, pan, () => camera(pan));
    expect(pan).toEqual({ x: 100, y: -50 });
    expect(panBackInside(view, area)).toEqual({ x: 0, y: 0 });
  });

  it("lets a camera flight move freely", () => {
    const pan = { x: 400, y: 0 };
    keepPanOver(area, pan, () => camera(pan), true);
    expect(pan).toEqual({ x: 400, y: 0 });
  });

  it("holds a view a flight left past the area exactly where it is, and lets it be dragged only back", () => {
    const keep = panKeeper(), pan = { x: 0, y: 0 };
    keep(area, pan, () => camera(pan));
    // A flight carries the middle of the view 40 past the right edge, then stops (the tour is interrupted).
    pan.x = -140;
    keep(area, pan, () => camera(pan), true);
    keep(area, pan, () => camera(pan));
    expect(pan).toEqual({ x: -140, y: 0 });
    pan.x -= 30; // further out: held at the spot the flight left
    keep(area, pan, () => camera(pan));
    expect(pan).toEqual({ x: -140, y: 0 });
    pan.x += 30; // back toward the area: allowed, and the hold shrinks behind it
    keep(area, pan, () => camera(pan));
    pan.x -= 20;
    keep(area, pan, () => camera(pan));
    expect(pan).toEqual({ x: -110, y: 0 });
    pan.x = 0; // back over the area: the plain limit again
    keep(area, pan, () => camera(pan));
    pan.x = -400;
    keep(area, pan, () => camera(pan));
    expect(pan).toEqual({ x: -100, y: 0 });
  });

  it("keeps a high floor under the same pixel when a low orbit looks past the map edge", () => {
    const focus = [85, 86, 20] as const;
    const pan = { x: 22, y: -12 }, keep = panKeeper();
    for (const yaw of [0, 1.5, 3, 4.5]) {
      const pose = { yaw, tilt: .14, zoom: 2, orbitPan: pan };
      const build = () => sceneCamera([75, 95, 10, 30], 2, pose, 1080, 720, false, focus);
      const view = keep(area, pan, build);
      expect(view.project(focus).x).toBeCloseTo(562);
      expect(view.project(focus).y).toBeCloseTo(348);
    }
  });

  it("uses ground level for an overview even when the skyline lifts its centre", () => {
    const pose = { yaw: 0, tilt: .2, zoom: 1, orbitPan: { x: 0, y: 0 } };
    const build = () => sceneCamera(area, 80, pose, 800, 600);
    const view = keepPanOver(area, pose.orbitPan, build);
    expect(view.project([100, 0, 0]).y).toBeCloseTo(300);
  });

  it("limits a drag at the map edge on the focused floor, including after a flight", () => {
    const pan = { x: 0, y: 0 }, keep = panKeeper();
    const pose = { yaw: 0, tilt: .2, zoom: 2, orbitPan: pan };
    const build = () => sceneCamera(area, 12, pose, 800, 600, false, [100, 80, 20]);
    const edge = [100, 80, 0];
    const start = keep(area, pan, build, true);
    expect(keep(area, pan, build).project(edge)).toEqual(start.project(edge));
    pan.y += 500;
    expect(keep(area, pan, build).project(edge).y).toBeCloseTo(300);
  });
});
