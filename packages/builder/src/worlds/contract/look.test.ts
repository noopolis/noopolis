import assert from "node:assert/strict";
import { test } from "vitest";
import { isRenderLook, LOOK_STORAGE_KEY, lookChoices, pinLook, pinnedLook, renderLook, setRenderLook } from "./look.ts";

test("look defaults to current and exposes current, detailed, and pixel choices", (t) => {
  t.onTestFinished(() => pinLook(null));
  pinLook(null);
  assert.equal(renderLook(), "current");
  assert.equal(pinnedLook(), null);
  assert.deepEqual(lookChoices.map((c) => c.id), ["current", "detailed", "pixel"]);
  assert.equal(isRenderLook("current"), true);
  assert.equal(isRenderLook("detailed"), true);
  assert.equal(isRenderLook("pixel"), true);
  assert.equal(isRenderLook("other"), false);
});

test("pinLook overrides saved choice and restores cleanly", (t) => {
  t.onTestFinished(() => {
    pinLook(null);
    setRenderLook("current");
  });
  setRenderLook("pixel");
  assert.equal(renderLook(), "pixel");
  pinLook("detailed");
  assert.equal(pinnedLook(), "detailed");
  assert.equal(renderLook(), "detailed");
  pinLook(null);
  assert.equal(renderLook(), "pixel");
  setRenderLook("current");
  assert.equal(renderLook(), "current");
  assert.equal(LOOK_STORAGE_KEY, "noopolis.look");
});
