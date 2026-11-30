import { test } from "vitest";
import assert from "node:assert/strict";
import { createSkinCatalog } from "../skins/catalog.ts";
import { skinRules } from "../skins/renderers.ts";
import {
  REGISTRY_FORMAT, behaviorEntrySchema, organizationEntrySchema, parseEntryRef, parseRegistryIndex, skinEntrySchema, type SkinEntry,
} from "./entries.ts";

const common = { name: "Desk", description: "", version: "0.1.0", order: 1, tags: [] };
const skin = (slug: string, engine: SkinEntry["look"]["engine"]): SkinEntry => skinEntrySchema.parse({
  kind: "skin", slug, ...common, look: { engine, artSet: "modern" }, picker: { tab: slug, icon: "home" },
  preview: "organization/desk", vocabulary: { bus: "chariot" }, transport: { bus: { name: "Chariot" } },
  networks: { rail: { drawAs: "water" } },
});

test("references name a kind and slug, optionally pinned to a version", () => {
  assert.deepEqual(parseEntryRef("organization/local-newsroom@0.1.0"), { kind: "organization", slug: "local-newsroom", version: "0.1.0" });
  assert.deepEqual(parseEntryRef("skin/city"), { kind: "skin", slug: "city" });
  assert.throws(() => parseEntryRef("planet/mars"), /Not an entry reference/);
});

test("each kind's schema rejects what that kind cannot be", () => {
  const org = { kind: "organization", slug: "desk", ...common, skin: "skin/building" };
  assert.ok(organizationEntrySchema.safeParse({ ...org, source: "source" }).success);
  assert.equal(organizationEntrySchema.safeParse(org).success, false, "neither source nor world");
  assert.equal(organizationEntrySchema.safeParse({ ...org, source: "source", world: { generator: "x" } }).success, false);
  assert.equal(organizationEntrySchema.safeParse({ ...org, source: "source", skin: "society/x" }).success, false);
  assert.equal(organizationEntrySchema.safeParse({ ...org, source: "source", extra: 1 }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...skin("city", "street"), transport: { hovercraft: { name: "Hover" } } }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...skin("city", "street"), networks: { canal: { drawAs: "water" } } }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...skin("city", "street"), networks: { rail: { drawAs: "lava" } } }).success, false);
  // A skin dresses vehicles, surfaces and furniture only from the models and styles engines can draw.
  const dressed = { ...skin("city", "street"), transport: { bus: { name: "Carriage", model: "carriage" } },
    networks: { road: { surface: "stone-paving" }, rail: { surface: "cart-ruts" } }, furniture: { lamp: "torch", crossing: "stepping-stones" } };
  assert.ok(skinEntrySchema.safeParse(dressed).success);
  assert.equal(skinEntrySchema.safeParse({ ...dressed, transport: { bus: { name: "Bus", model: "zeppelin" } } }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...dressed, networks: { road: { surface: "lava" } } }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...dressed, furniture: { lamp: "neon" } }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...dressed, furniture: { signal: "none" } }).success, false);
  assert.equal(skinEntrySchema.safeParse({ ...skin("city", "street"), behavior: {} }).success, false, "a skin carries no behavior");
  const behavior = { kind: "behavior", slug: "slow", ...common, settings: { transport: { bus: { speed: 6, fleet: 1 } } } };
  assert.ok(behaviorEntrySchema.safeParse(behavior).success);
  assert.equal(behaviorEntrySchema.safeParse({ ...behavior, settings: { transport: { tram: { fleet: 2 } } } }).success, false);
  assert.equal(behaviorEntrySchema.safeParse({ ...behavior, settings: { transport: { cart: { speed: 2 } } } }).success, false);
  assert.equal(behaviorEntrySchema.safeParse({ ...behavior, settings: { travelModes: ["cart"] } }).success, false);
  assert.ok(organizationEntrySchema.safeParse({ ...org, source: "source", behavior: "behavior/slow" }).success);
  assert.equal(organizationEntrySchema.safeParse({ ...org, source: "source", behavior: "skin/city" }).success, false);
});

test("an index resolves every reference and honours version pins", () => {
  const org = { kind: "organization", slug: "desk", ...common, skin: "skin/city", source: "source" };
  const index = { format: REGISTRY_FORMAT, entries: [org, skin("city", "street")] };
  assert.equal(parseRegistryIndex(index).entries.length, 2);
  assert.throws(() => parseRegistryIndex({ ...index, entries: [org] }), /missing entry: skin\/city/);
  assert.throws(() => parseRegistryIndex({ ...index, entries: [{ ...org, skin: "skin/city@0.2.0" }, skin("city", "street")] }), /pins/);
  assert.throws(() => parseRegistryIndex({ ...index, entries: [org, org, skin("city", "street")] }), /Duplicate/);
});

test("the skin catalog joins every rule with one entry drawn by the same engine", () => {
  const entries = skinRules.map((rule) => skin(rule.id, rule.engine === "street" ? "street" : rule.engine === "building" ? "building" : "hierarchy"));
  const catalog = createSkinCatalog(entries);
  assert.equal(catalog.get("city")?.vocabulary.bus, "chariot");
  assert.deepEqual(catalog.choices[0], ["", "Automatic (match the project)"]);
  assert.throws(() => createSkinCatalog(entries.slice(1)), /No registry skin entry for mind/);
  assert.throws(() => createSkinCatalog([...entries.slice(0, -1), skin("hierarchy", "street")]), /hierarchy engine/);
  assert.throws(() => createSkinCatalog([...entries, skin("atlantis", "street")]), /No skin rule/);
});
