import { test } from "vitest";
import assert from "node:assert/strict";
import { dressedArchitecture, sceneLayout, setLayout, setSkin } from "./scene-kind.ts";
import type { Society } from "./schema.ts";

const world = (sceneRenderer: string): Society =>
  ({ id: "w", name: "W", description: "", teams: [], people: [], relations: [], projectType: "society", sceneRenderer });

test("another skin on the same engine keeps the layout; another engine or a template lays the world out afresh", () => {
  const s = world("city");
  setSkin(s, s, "roman-empire");
  assert.equal(s.sceneRenderer, "roman-empire");
  assert.equal(sceneLayout(s), "city");
  setSkin(s, s, "metropolis");
  assert.equal(sceneLayout(s), "city", "a second costume keeps the first layout");
  setSkin(s, s, "city");
  assert.equal(s.worldLayout, undefined, "back in the skin that laid it out, no pin is kept");
  setSkin(s, s, "roman-empire");
  setSkin(s, s, "building");
  assert.equal(s.worldLayout, undefined);
  assert.equal(sceneLayout(s), "building");
  const fresh = world("city");
  setSkin(fresh, fresh, "metropolis", { keepLayout: false });
  assert.equal(sceneLayout(fresh), "metropolis");
});

test("a skin dressing another skin's layout draws in its own art set; the skin that laid it out keeps the project's", () => {
  const s = world("metropolis");
  assert.equal(dressedArchitecture(s, "modern"), undefined);
  setSkin(s, s, "roman-empire");
  assert.equal(dressedArchitecture(s, "roman"), "roman");
  assert.equal(dressedArchitecture(s, "orbit"), undefined, "an art set that is no architecture kit draws as the layout does");
  setSkin(s, s, "metropolis");
  assert.equal(dressedArchitecture(s, "modern"), undefined);
});

test("setLayout switches the physical layout independently of the visual skin", () => {
  const s = world("city");
  setSkin(s, s, "amsterdam");
  assert.equal(s.sceneRenderer, "amsterdam");
  assert.equal(sceneLayout(s), "city", "switching skin keeps the existing layout by default");

  setLayout(s, s, "amsterdam");
  assert.equal(s.worldLayout, undefined, "matching the current skin clears the layout pin");
  assert.equal(sceneLayout(s), "amsterdam");

  setSkin(s, s, "berlin");
  assert.equal(s.sceneRenderer, "berlin");
  assert.equal(sceneLayout(s), "amsterdam", "subsequent skin change preserves the Amsterdam layout");

  setLayout(s, s, "city");
  assert.equal(s.sceneRenderer, "berlin");
  assert.equal(s.worldLayout, "city");
  assert.equal(sceneLayout(s), "city");
});
