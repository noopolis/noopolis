import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { registryEntries } from "#registry";
import { skins } from "../../worlds/contract/index.ts";
import { presetCoverId, presetStats, registryCoverIds, skinCoverId } from "./preset-summary.ts";
import { presets, societyPresets } from "./presets.ts";
import { libraryKind } from "./projects.ts";
import { libraryDesign } from "./templates.ts";

const coversDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../public/covers");
const MAX_COVER_BYTES = 40_000;

test("every society, organization, team and world preset in the registry has a small committed cover file", () => {
  const allTemplates = [...societyPresets(), ...presets()];
  const expectedRegistryTemplates = registryEntries.filter(
    (entry) => entry.kind === "society" || entry.kind === "organization" || entry.kind === "team",
  );
  assert.equal(allTemplates.length, expectedRegistryTemplates.length);

  for (const template of allTemplates) {
    const coverId = presetCoverId(template);
    assert.ok(coverId, `Preset ${template.id} must resolve to a built-in cover id`);
    const file = path.join(coversDir, `${coverId}.avif`);
    assert.ok(existsSync(file), `Missing cover file for ${template.id}: ${file}`);
    const bytes = statSync(file).size;
    assert.ok(bytes > 2_000, `Cover file for ${template.id} looks empty (${bytes} B)`);
    assert.ok(bytes <= MAX_COVER_BYTES, `Cover file for ${template.id} exceeds ${MAX_COVER_BYTES} B (${bytes} B)`);
  }

  for (const skin of skins.all) {
    const coverId = skinCoverId(skin.id);
    assert.ok(coverId, `Skin ${skin.id} must resolve to a built-in cover id`);
    const file = path.join(coversDir, `${coverId}.avif`);
    assert.ok(existsSync(file), `Missing cover file for skin ${skin.id}: ${file}`);
  }

  // Custom and imported items have no built-in cover id and fall back to drawn covers.
  assert.equal(presetCoverId({ id: "custom-user-society" }), undefined);
  assert.equal(presetCoverId({ id: "society-amsterdam", shared: true }), undefined);
  assert.ok(registryCoverIds().size >= allTemplates.length);
});

test("each World card shows its own cover, even when two skins preview the same preset", () => {
  const skinCovers = skins.all.map((skin) => skinCoverId(skin.id));
  assert.equal(new Set(skinCovers).size, skinCovers.length, skinCovers.join(", "));
});

test("card numbers are computed dynamically from preset data and update when population or structure changes", () => {
  const berlinTemplate = societyPresets().find((t) => t.id === "society-berlin");
  assert.ok(berlinTemplate);
  const berlin = structuredClone(libraryDesign(berlinTemplate)!);
  const before = presetStats(berlin, "society");
  assert.equal(before.residents, berlin.people.length);
  assert.equal(before.crowd, 360000);
  assert.ok(before.vehicles > 0, "Berlin should report road vehicles");
  assert.ok(before.transitLines.some((l) => l.label === "U-Bahn line" && l.count === 4));
  assert.ok(before.transitLines.some((l) => l.label === "S-Bahn line" && l.count === 6));
  assert.ok(before.transitLines.some((l) => l.label === "tram line" && l.count === 5));
  assert.match(before.text, /360,000 in the crowd/);
  assert.match(before.text, /4 U-Bahn lines/);

  // Override population in the fixture and verify the computed crowd number changes accordingly.
  const modified = structuredClone(berlin);
  modified.populationSettings = {
    groups: [
      { id: "residents", label: "Mitte residents", size: { count: 1200 } },
    ],
  };
  const after = presetStats(modified, "society");
  assert.equal(after.crowd, 226200, "The root group override and the other population roots add up to 226,200");
  assert.match(after.text, /226,200 in the crowd/);
  assert.notEqual(after.text, before.text);

  // Removing a transit line changes the reported line count immediately.
  const fewerLines = structuredClone(berlin);
  fewerLines.liveSession = {
    ...fewerLines.liveSession,
    publicTransport: {
      ...fewerLines.liveSession?.publicTransport,
      lines: (fewerLines.liveSession?.publicTransport?.lines ?? []).filter((l) => l.id !== "u8"),
    },
  };
  const afterTransit = presetStats(fewerLines, "society");
  assert.match(afterTransit.text, /3 U-Bahn lines/);

  // Historical cities omit motor vehicles and transit lines because none exist in their model.
  const athensTemplate = societyPresets().find((t) => t.id === "society-athens");
  assert.ok(athensTemplate);
  const athens = presetStats(libraryDesign(athensTemplate)!, "society");
  assert.equal(athens.crowd, 20000);
  assert.equal(athens.vehicles, 0);
  assert.equal(athens.transitLines.length, 0);
  assert.doesNotMatch(athens.text, /vehicle|tram|U-Bahn|bus/);

  // Organizations and teams report members, rooms/building and roles.
  const newsroomTemplate = presets().find((t) => t.id === "preset-local-newsroom");
  assert.ok(newsroomTemplate);
  const newsroom = presetStats(libraryDesign(newsroomTemplate)!, libraryKind(newsroomTemplate));
  assert.equal(newsroom.residents, 5);
  assert.ok(newsroom.rooms > 0);
  assert.match(newsroom.text, /5 members/);
  assert.match(newsroom.text, /office room/);
  assert.match(newsroom.text, /5 roles/);

  const newsDeskTemplate = presets().find((t) => t.id === "preset-news-desk");
  assert.ok(newsDeskTemplate);
  const newsDesk = presetStats(libraryDesign(newsDeskTemplate)!, libraryKind(newsDeskTemplate));
  assert.match(newsDesk.text, /2 members/);
  assert.match(newsDesk.text, /1 office room/);
});
