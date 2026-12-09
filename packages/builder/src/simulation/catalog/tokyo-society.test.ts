import assert from "node:assert/strict";
import { test } from "vitest";
import {
  MAX_WORLD_UTF8_BYTES, applyBlueprint, compileProject, isHousehold, sceneLayout, utf8ByteLength, validTrip, validateSociety,
  type ProjectFiles, type Society,
} from "@noopolis/model";
import { cityLayout, streetContext } from "../../worlds/contract/index.ts";
import { liveSessionFiles } from "../live/index.ts";
import { registryDocument } from "./projects.ts";
import { tokyoSociety } from "../cities/index.ts";

const districtNames = {
  kokyo: "Kokyo & Uchibori",
  marunouchi: "Marunouchi & Otemachi",
  kanda: "Kanda & Ochanomizu",
  nihonbashi: "Nihonbashi & Yaesu",
  ginza: "Ginza & Higashi-Ginza",
  ningyocho: "Ningyocho & Kabutocho",
};

function compiled(project: Society): { simfile: string; warnings: string[] } {
  const files: ProjectFiles = compileProject(project, liveSessionFiles);
  const session = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
  assert.ok(session, "the project compiles a live session");
  const { world, warnings } = JSON.parse(String(session)) as { world: string; warnings: string[] };
  const simfile = files[world.startsWith("preview/") ? world : "preview/" + world] ?? files[world];
  assert.equal(typeof simfile, "string", "the session names its compiled Simfile");
  return { simfile: String(simfile), warnings };
}

function keys(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keys(item, found);
  else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) { found.add(key); keys(item, found); }
  return found;
}

test("Tokyo declares six real districts, 18 places, 18 households and 54 residents with no raw coordinates", () => {
  const s = validateSociety(tokyoSociety());
  assert.deepEqual(Object.fromEntries((s.districts ?? []).map((d) => [d.id, d.name])), districtNames);
  const homes = s.teams.filter(isHousehold), sites = s.teams.filter((t) => t.groupType === "Organization");
  assert.equal(homes.length, 18);
  assert.equal(sites.length + (s.outdoorPlaces?.length ?? 0), 18);
  assert.equal(s.people.length, 54);
  assert.equal(new Set(s.people.map((p) => p.name)).size, s.people.length);
  for (const district of Object.keys(districtNames)) {
    assert.equal(homes.filter((h) => h.parentId === district).length, 3, district + " homes");
  }
  for (const place of [...sites, ...(s.outdoorPlaces ?? [])]) {
    assert.ok((place.affordances?.length ?? 0) >= 1, place.id);
  }
  const found = keys(s);
  for (const key of ["position", "overviewPosition", "x", "y", "z", "bounds", "coordinates"]) assert.equal(found.has(key), false, key);
  assert.equal(s.blueprint, "tokyo");
  assert.equal(s.behavior, "behavior/tokyo-transit");
  const lines = s.liveSession?.publicTransport?.lines ?? [];
  assert.ok(lines.length >= 15, lines.length + " real Tokyo lines");
  for (const mode of ["train", "subway"])
    assert.ok(lines.some((line) => line.mode === mode), "Tokyo runs " + mode);
});

test("residents have valid round-trip commutes and the Simfile compiles under 1 MB with zero warnings", () => {
  const s = validateSociety(tokyoSociety());
  const groups = new Map(s.teams.map((team) => [team.id, team]));
  const places = new Set([...s.teams.map((t) => t.id), ...(s.outdoorPlaces ?? []).map((p) => p.id)]);
  for (const person of s.people) {
    const trips = person.trips ?? [], home = person.teamIds[0] ?? "";
    assert.equal(groups.get(home)?.groupType, "Household", person.id);
    assert.ok(trips.length >= 2 && trips.every(validTrip), person.id);
    assert.equal(trips[0]?.from, home);
    assert.equal(trips.at(-1)?.to, home);
    for (const trip of trips) assert.ok(places.has(trip.from) && places.has(trip.to), person.id + " " + trip.id);
  }
  const { simfile, warnings } = compiled(s);
  assert.deepEqual(warnings, []);
  assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES);
  const fromRegistry = validateSociety(registryDocument("society/tokyo"));
  assert.equal(fromRegistry.people.length, s.people.length);
});

test("Tokyo relocates cleanly onto another street blueprint", () => {
  const base = tokyoSociety();
  applyBlueprint(base, base, "city");
  const relocated = validateSociety(base);
  assert.equal(sceneLayout(relocated), "city");
  const context = streetContext(relocated)();
  assert.ok(context);
  const layout = cityLayout(relocated);
  assert.ok(layout.places.size >= 30);
});
