import { expect, test } from "vitest";
import type { Point2 } from "../../../shared/layout/index.ts";
import { readRoofInk, RoofCover } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { useMeasuredDoral } from "../layout/doral-venue-test-support.ts";
import { WallStyle } from "../layout/facade-bays.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { drawPlatformRoof } from "./city-backdrop-roofs.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { villaFinish, villaPoint, VILLAS } from "./doral-villas.ts";

function distance([x, z]: Point2, [u, v]: Point2, [w, y]: Point2): number {
  const dx = w - u, dz = y - v;
  const t = Math.max(0, Math.min(1, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(u + dx * t - x, v + dz * t - z);
}

test("each villa entrance joins a real wall to a mapped footpath", () => {
  useMeasuredDoral();
  const map = cityMap("doral"), paths = map.ways.filter(w => w.kind === "footway" || w.kind === "pedestrian");
  for (const [id, door, , path] of VILLAS) {
    const b = map.buildings[id]!, ring = b.rings[0]!;
    expect(ring.some((p, i) => distance(villaPoint(door), p, ring.at(i - 1)!) < .002), `wall ${id}`).toBe(true);
    expect(paths.some(w => w.points.some((p, j) => j > 0 && distance(villaPoint(path), p, w.points[j - 1]!) < .002)), `walk ${id}`).toBe(true);
    const shell = { ...shellOf(b, b, map.city) };
    villaFinish(shell);
    expect(shell.style).toBe(WallStyle.block);
    expect(Math.min(...shell.wall)).toBeGreaterThan(.78);
    if (shell.platform) expect(shell.platform.deck).toEqual(shell.roof);
    expect(shell.gable || shell.platform ? shell.roof[0] - shell.roof[2] > .25 : Math.min(...shell.roof) > .9).toBe(true);
  }
});

test("pitched villa roofs carry a raised cap and a separate return above the wall", () => {
  useMeasuredDoral();
  const map = cityMap("doral");
  let slopes = 0;
  for (const [id] of VILLAS) {
    const b = map.buildings[id]!, shell = { ...shellOf(b, b, map.city) };
    villaFinish(shell);
    const pitch = shell.platform ?? shell.gable;
    if (!pitch) continue;
    expect(pitch.coping).toBeTypeOf("function");
    slopes++;
  }
  expect(slopes).toBeGreaterThan(0);
});

test("pitched Doral villa roofs emit flat pantile slope tags while plain platforms stay untagged", () => {
  useMeasuredDoral();
  const map = cityMap("doral");
  const b = map.buildings[VILLAS[0][0]]!;
  const doral = { ...shellOf(b, b, map.city) };
  villaFinish(doral);
  expect(doral.platform).toBeDefined();
  const doralSink = new BackdropSink(4096, "doral");
  drawPlatformRoof(doralSink, doral);
  let pantiles = 0;
  for (let i = 0; i < doralSink.floats; i += 6) {
    const [, lay] = readRoofInk([doralSink.data[i + 3]!, doralSink.data[i + 4]!, doralSink.data[i + 5]!]);
    if (lay?.cover === RoofCover.pantile && Math.hypot(lay.gx, lay.gz) > 0.05) pantiles++;
  }
  expect(pantiles).toBeGreaterThan(0);
  const plainSink = new BackdropSink(4096, "berlin");
  const plainPlatform = { ...doral.platform! };
  delete plainPlatform.coping;
  drawPlatformRoof(plainSink, { ...doral, platform: plainPlatform });
  let plainTagged = 0;
  for (let i = 0; i < plainSink.floats; i += 6) {
    const [, lay] = readRoofInk([plainSink.data[i + 3]!, plainSink.data[i + 4]!, plainSink.data[i + 5]!]);
    if (lay?.cover) plainTagged++;
  }
  expect(plainTagged).toBe(0);
});
