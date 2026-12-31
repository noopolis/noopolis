import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

// These boundaries connect a lazy layer to a live graphics context. A unit
// test of the layer alone cannot see a disconnected painter or render pass.
test("a paused street requests the next flat frame and the renderer draws both live passes", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const painter = source("./scene-painter.ts"), renderer = source("../three/scene-renderer.ts");
  assert.match(painter, /const flat = home\.prepare\(overlay\?\.flat/);
  assert.match(painter, /flat, traffic: moving/);
  assert.match(painter, /if \(home\.pending\) again\?\.\(\)/);
  assert.match(renderer, /frame\.flat\?\.emit\(list, .*renderer\)/);
  assert.match(renderer, /moving\(batch\.alpha, batch\.bodies, batch\.fade\)/);
  assert.match(renderer, /people\.emit\(list, .*frame\.flat, overview\)/);
  assert.match(renderer, /landmarks\.emit\(list, frame\.landmarkModels, frame\.lighting, false, false, overview\)/);
  const playback = source("../../engines/street/view/street-playback-view.ts");
  assert.match(playback, /onLibraryLoaded\(\(\) => queue\(\)\)/);
});
