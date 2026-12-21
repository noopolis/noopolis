import assert from "node:assert/strict";
import { test } from "vitest";
import { illuminated, outlook } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { roomLightOf } from "./room-light.ts";
import { roomLightChunk } from "./room-light-chunks.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

// A round room of radius 4: glazing all round, two pendants over tables and a big lit pane in the shell outside.
function room(glazed: boolean) {
  const m = cityMesh();
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, x = 4 * Math.cos(a), z = 4 * Math.sin(a);
    if (glazed) m.box(x, .3, z, .4, 1.2, .02, outlook("#8fa2b2"), -a);
  }
  for (const x of [-1.5, 1.5]) m.box(x, 1.6, 0, .18, .12, .18, illuminated("#f2c27a"));
  m.box(0, 0, 6, 3, 2, .05, illuminated("#26333d"));
  m.deriveVertices(Infinity);
  return roomLightOf(new Float32Array(m.vertices));
}

test("a room that looks out through glazing is lit by its windows and its own pendants, and a lit pane is no lamp", () => {
  const light = room(true);
  assert.ok(light, "the glazed room carries lights");
  const lights = Array.from({ length: light.count }, (_, i) => [...light.lights.slice(i * 4, i * 4 + 4)]);
  const lamps = lights.filter(([, , , w]) => w! > 0), windows = lights.filter(([, , , w]) => w! < 0);
  assert.equal(lamps.length, 2, "one lamp under each pendant, none for the big lit pane");
  for (const [x, y] of lamps) assert.ok(Math.abs(Math.abs(x!) - 1.5) < .05 && y! < 1.66, "each lamp hangs just under its shade");
  assert.ok(windows.length >= 8 && windows.length <= 16, "the glazing spreads round the room in a handful of windows");
  for (const [x, , z] of windows) assert.ok(Math.abs(Math.hypot(x!, z!) - 4) < .6, "each window light sits on the glazing");
});

test("a room without glazing keeps the even indoor light", () => {
  assert.equal(room(false), null);
});

test("an ancient unglazed room with period oil lamps extracts localized oil-lamp pools", () => {
  const m = cityMesh();
  for (const x of [-1.5, 1.5]) m.box(x, 1.2, 0, .06, .11, .06, illuminated("#f4b759"));
  m.deriveVertices(Infinity);
  const verts = new Float32Array(m.vertices);
  assert.equal(roomLightOf(verts, false), null);
  const light = roomLightOf(verts, true);
  assert.ok(light && light.count === 2, "ancient oil-lamp room extracts 2 localized lamps");
  assert.ok(light.lights[3]! > 1.5 && light.lights[7]! > 1.5, "oil lamps use oil-only marker > 1.5");
});

test("the room light is one capped loop in the scene shader, and glazing never glows as a lamp at night", () => {
  assert.match(roomLightChunk, /for\(int i=0;i<32;i\+\+\)/);
  assert.ok(sceneFragmentShader.includes("step(lampFlag,2.5)"), "glazing (lamp flag 3) is kept out of the night glow");
  assert.ok(sceneFragmentShader.includes("roomLight(lightPoint,N)"));
});
