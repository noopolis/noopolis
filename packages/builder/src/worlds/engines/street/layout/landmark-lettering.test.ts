import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { lettering, letteringWidth } from "./landmark-lettering.ts";

test("a masthead's ampersand, apostrophe, full stop and hyphen are lettered, not left as spaces", () => {
  for (const char of "&'.-") {
    const m = citySolids();
    lettering(m, char, [0, 0], 0, [1, 0], [0, 1], 0.1, 0.05, "#0f0f0f");
    assert.ok(m.faces.length, JSON.stringify(char) + " draws");
  }
  assert.equal(letteringWidth("CLANK&SLOP"), 59);
});
