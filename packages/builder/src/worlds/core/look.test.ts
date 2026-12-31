import assert from "node:assert/strict";
import { test, vi } from "vitest";
import {
  CEL_STORAGE_KEY, celShading, celShadingFor, chosenLook, isRenderLook, LOOK_STORAGE_KEY, lookChoices, pinCelShading, pinLook, pinnedLook, renderLook,
  setCelShading, setRenderLook, setReplayDefaultLook,
} from "./look.ts";

test("a new browser starts detailed while an offline layout still uses the plain map", (t) => {
  t.onTestFinished(() => { pinLook(null); vi.unstubAllGlobals(); });
  pinLook(null);
  assert.equal(renderLook(), "current");
  vi.stubGlobal("location", { search: "" });
  assert.equal(chosenLook(), null);
  assert.equal(renderLook(), "detailed");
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

test("choosing Current writes a durable preference and explicit looks override the automatic one", (t) => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  t.onTestFinished(() => { vi.unstubAllGlobals(); });
  for (const look of ["pixel", "detailed", "current"] as const) {
    setRenderLook(look);
    assert.equal(values.get(LOOK_STORAGE_KEY), look);
    assert.equal(chosenLook(), look);
    assert.equal(renderLook(), look);
  }
  vi.stubGlobal("location", { search: "?look=pixel" });
  assert.equal(renderLook(), "pixel");
  vi.stubGlobal("location", { search: "" });
  assert.equal(renderLook(), "current");
  values.clear();
  assert.equal(renderLook(), "detailed");
  assert.equal(values.size, 0);
  assert.equal(chosenLook(), null);
});

test("many people in one view share one address lookup and see a changed address immediately", t => {
  const query = vi.spyOn(URLSearchParams.prototype, "get");
  t.onTestFinished(() => { query.mockRestore(); vi.unstubAllGlobals(); });
  vi.stubGlobal("location", { search: "?look=pixel&sample=1" });
  for (let n = 0; n < 200; n++) assert.equal(pinnedLook(), "pixel");
  vi.stubGlobal("location", { search: "?look=detailed&sample=2" });
  assert.equal(pinnedLook(), "detailed");
  assert.equal(query.mock.calls.filter(([key]) => key === "look").length, 2);
});

test("captures and replays without a look keep Current while normal visitor pages stay automatic", (t) => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  t.onTestFinished(() => { setReplayDefaultLook(null); pinLook(null); vi.unstubAllGlobals(); });
  vi.stubGlobal("location", { search: "?project=berlin&quality=high&capture=landing" });
  assert.equal(chosenLook(), "current");
  assert.equal(renderLook(), "current");
  values.set(LOOK_STORAGE_KEY, "detailed");
  assert.equal(renderLook(), "detailed");
  values.clear();
  vi.stubGlobal("location", { search: "?project=scene-covid-couple&rumor=/replay.json" });
  assert.equal(renderLook(), "current");
  vi.stubGlobal("location", { search: "?project=berlin" });
  assert.equal(chosenLook(), null);
  assert.equal(renderLook(), "detailed");
  setReplayDefaultLook("current");
  assert.equal(renderLook(), "current");
  values.set(LOOK_STORAGE_KEY, "pixel");
  assert.equal(renderLook(), "pixel");
  values.clear();
  setReplayDefaultLook(null);
  assert.equal(chosenLook(), null);
  assert.equal(renderLook(), "detailed");
  const liveLoc = { search: "?project=berlin" };
  vi.stubGlobal("location", liveLoc);
  assert.equal(chosenLook(), null);
  liveLoc.search = "?project=berlin&capture=landing&lighting=standard";
  assert.equal(chosenLook(), null);
  assert.equal(renderLook(), "detailed");
});
