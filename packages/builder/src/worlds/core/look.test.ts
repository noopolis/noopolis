import assert from "node:assert/strict";
import { test } from "vitest";
import {
  CEL_STORAGE_KEY, celShading, celShadingFor, isRenderLook, LOOK_STORAGE_KEY, lookChoices, pinCelShading, pinLook, pinnedLook, renderLook,
  setCelShading, setRenderLook,
} from "./look.ts";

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

test("cel shading is off by default, saved per browser, pinned for tests and only over current and pixel", (t) => {
  t.onTestFinished(() => {
    pinCelShading(null);
    setCelShading(false);
  });
  pinCelShading(null);
  assert.equal(celShading(), false);
  setCelShading(true);
  assert.equal(celShading(), true);
  assert.equal(celShadingFor("current"), true);
  assert.equal(celShadingFor("pixel"), true);
  assert.equal(celShadingFor("detailed"), false);
  pinCelShading(false);
  assert.equal(celShading(), false);
  pinCelShading(null);
  setCelShading(false);
  assert.equal(celShading(), false);
  assert.equal(CEL_STORAGE_KEY, "noopolis.cel");
});
