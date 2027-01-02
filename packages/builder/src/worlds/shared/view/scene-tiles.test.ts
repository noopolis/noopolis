import { strict as assert } from "node:assert";
import { test } from "vitest";
import { MapTile, type SceneFrame, type TileDraw } from "../three/index.ts";
import { OpeningPaint } from "./scene-tiles.ts";

const tile = (key: number): TileDraw => ({ tile: new MapTile(0, key, 0, { flats: new Float32Array() }), flats: [], facades: [] });
const first = tile(1), next = tile(2);
const view = {} as SceneFrame["view"];
function scene(tiles: TileDraw[]): SceneFrame {
  return { view, ratio: 1, reach: 10, lighting: { gain: [1, 1, 1], glow: 0 }, backdrop: { tiles, released: [], ghosts: null },
    base: null, traffic: [], layers: [], districts: null, atmosphere: null };
}

test("a stationary opening draws each tile change and the last picture", () => {
  const opening = new OpeningPaint();
  const draws = [scene([]), scene([]), scene([first]), scene([{ ...first }]), scene([first, next]), scene([first, next]), undefined]
    .map(frame => opening.draw(frame));
  assert.deepEqual(draws, [true, false, true, false, true, false, true]);
});

test("replaced tiles, shadows, fades, releases and a moving camera invalidate the opening", () => {
  const opening = new OpeningPaint(), frame = scene([first]);
  assert.ok(opening.draw(frame));
  assert.ok(!opening.draw(scene([first])));
  assert.ok(opening.draw(scene([tile(1)])));
  assert.ok(opening.draw(scene([first])));
  assert.ok(opening.draw({ ...frame, backdrop: { ...frame.backdrop!, shadowTiles: [next] } }));
  assert.ok(opening.draw(frame));
  assert.ok(opening.draw(scene([{ ...first, fade: .5 }])));
  assert.ok(opening.draw(frame));
  assert.ok(opening.draw({ ...frame, backdrop: { ...frame.backdrop!, released: [next.tile] } }));
  assert.ok(opening.draw(frame));
  assert.ok(opening.draw({ ...frame, view: { ...view } }));
  assert.ok(opening.draw({ ...frame, ratio: 2 }));
  assert.ok(opening.draw(undefined));
  assert.ok(opening.draw(frame));
});

test("a download permits skips but an upload still advances and its completion draws at once", () => {
  const opening = new OpeningPaint(), frame = scene([first]);
  assert.deepEqual([false, true, true, true, true, true, false].map(busy => opening.draw(frame, busy)),
    [true, true, false, false, true, false, true]);
});
