import assert from "node:assert/strict";
import { test } from "vitest";
import { assertCityLandmarkIsolation } from "./city-landmark-import-graph.ts";

const rome = "/src/worlds/engines/street/layout/rome-landmark-builders.ts";
const amsterdam = "/src/worlds/engines/street/layout/amsterdam-landmark-builders.ts";
const output = {
  "assets/services-base.js": { type: "chunk", imports: ["assets/registry-shared.js"] },
  "assets/registry-shared.js": { type: "chunk", imports: [] as string[] },
  "assets/amsterdam-entry.js": { type: "chunk", modules: { [amsterdam]: {} }, imports: [] as string[] },
  "assets/rome-entry.js": { type: "chunk", modules: { [rome]: {} } },
};

test("the generic startup graph and a city's own entry exclude other landmark factories", () => {
  assert.doesNotThrow(() => assertCityLandmarkIsolation(output));
  assert.throws(() => assertCityLandmarkIsolation({ ...output,
    "assets/registry-shared.js": { type: "chunk", imports: ["assets/rome-entry.js"] },
  }), /services-base.*statically loads rome/);
  assert.throws(() => assertCityLandmarkIsolation({ ...output,
    "assets/amsterdam-entry.js": { ...output["assets/amsterdam-entry.js"], imports: ["assets/rome-entry.js"] },
  }), /amsterdam-entry.*statically loads rome/);
});

test("shared startup cannot include a city's map corrections or visit geometry", () => {
  for (const [city, module] of [["rome", "rome-area-colossei"], ["pompeii", "pompeii-house-cutaway"]]) {
    const id = "/src/worlds/engines/street/layout/" + module + ".ts";
    assert.throws(() => assertCityLandmarkIsolation({ ...output,
      "assets/registry-shared.js": { type: "chunk", modules: { [id]: {} } },
    }), new RegExp("services-base.*statically loads " + city));
  }
});
