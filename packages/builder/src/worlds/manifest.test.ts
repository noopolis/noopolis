import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "vitest";
import { engineIds } from "@noopolis/model";
import { skins } from "./contract/skins.ts";
import { worldEngines } from "./manifest.ts";

test("every engine folder is in the manifest, under the id registry skins name", () => {
  const folders = readdirSync(new URL("./engines/", import.meta.url), { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  assert.deepEqual(Object.keys(worldEngines).sort(), folders, "Add the engine folder to worlds/manifest.ts");
  assert.deepEqual([...engineIds].sort(), folders);
  for (const [id, engine] of Object.entries(worldEngines)) assert.equal(engine.id, id);
});

test("the street, building and hierarchy skins map onto their three engines", () => {
  const byEngine = Object.fromEntries(engineIds.map((id) => [id, skins.all.filter((skin) => skin.engine === id).map((skin) => skin.id).sort()]));
  assert.deepEqual(Object.keys(byEngine).sort(), [...engineIds].sort());
  for (const id of engineIds) assert.ok(byEngine[id]!.length > 0, id + " has a skin");
  assert.equal(new Set(skins.all.map((skin) => skin.id)).size, skins.all.length, "skin ids are unique");
});
