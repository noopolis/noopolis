import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { cityMapFiles, setCityMapFiles } from "#city-maps";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { compileSession } from "../../../../simulation/live/index.ts";

test("Amsterdam compiles the same session without the visual roofs or yards", async () => {
  const project = validateSociety(registryDocument("society/amsterdam"));
  const files = cityMapFiles("amsterdam");
  assert.ok(files?.roofs && files.yards);
  const full = await compileSession(project);
  assert.ok(full.input && full.key, full.error);
  try {
    setCityMapFiles("amsterdam", { ...files, map: { ...files.map } });
    const input = cityMapFiles("amsterdam");
    assert.ok(input);
    delete input.roofs;
    delete input.yards;
    const opening = await compileSession(project);
    assert.ok(opening.input && opening.key, opening.error);
    assert.ok(opening.key === full.key, "layout, routes, obstacles and seeds keep the same session key");
    assert.ok(JSON.stringify(opening.input) === JSON.stringify(full.input), "the serialized prepared input matches byte for byte");
  } finally {
    setCityMapFiles("amsterdam", files);
  }
});
