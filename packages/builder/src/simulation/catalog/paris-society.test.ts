// Paris is a world-agnostic society: real districts, places with affordances, households and routines, with no
// coordinates. The Paris world preset runs it as Paris; any other street world relocates it intact.
import { test } from "vitest";
import assert from "node:assert/strict";
import {
  MAX_WORLD_UTF8_BYTES, applyBlueprint, compileProject, isHousehold, sceneLayout, utf8ByteLength, validTrip, validateSociety,
  type ProjectFiles, type Society,
} from "@noopolis/model";
import { cityLayout } from "../../worlds/contract/index.ts";
import { liveSessionFiles } from "../live/index.ts";
import { parisSociety } from "./paris-society.ts";

const districtNames = {
  "ile-de-la-cite": "Ile de la Cite",
  "louvre-halles": "Louvre & Les Halles",
  marais: "Le Marais",
  "quartier-latin": "Quartier Latin & Saint-Germain",
  "bastille-lyon": "Bastille & Gare de Lyon",
  "champs-elysees-eiffel": "Champs-Elysees & Tour Eiffel",
};
const worlds = ["city", "amsterdam", "berlin", "tokyo", "metropolis", "roman-empire"];

interface Compiled { simfile: string; warnings: string[] }
function compiled(project: Society): Compiled {
  const files: ProjectFiles = compileProject(project, liveSessionFiles);
  const session = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
  assert.ok(session, "the project compiles a live session");
  const { world, warnings } = JSON.parse(String(session)) as { world: string; warnings: string[] };
  const simfile = files[world.startsWith("preview/") ? world : "preview/" + world] ?? files[world];
  assert.equal(typeof simfile, "string", "the session names its compiled Simfile");
  return { simfile: String(simfile), warnings };
}

// Every key anywhere in a value, so a stray coordinate cannot hide in a nested field.
function keys(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keys(item, found);
  else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) { found.add(key); keys(item, found); }
  return found;
}
const graph = (s: Society) => structuredClone({ teams: s.teams, people: s.people, relations: s.relations, outdoorPlaces: s.outdoorPlaces,
  districts: s.districts, polities: s.polities });

test("Paris declares five real districts, places with affordances, households and residents, and no coordinates", () => {
  const s = validateSociety(parisSociety());
  const groups = new Map(s.teams.map((team) => [team.id, team]));
  assert.deepEqual(Object.fromEntries((s.districts ?? []).map((d) => [d.id, d.name])), districtNames);
  assert.deepEqual(s.polities, [{ id: "ville-de-paris", name: "Ville de Paris" }]);
  for (const [id, name] of Object.entries(districtNames)) {
    const circle = groups.get(id);
    assert.equal(circle?.groupType, "Circle", id);
    assert.equal(circle.name, name);
    assert.equal(circle.parentId, null);
  }
  const homes = s.teams.filter(isHousehold), sites = s.teams.filter((t) => t.groupType === "Organization");
  assert.equal(homes.length, 22);
  assert.ok(s.people.length >= 66 && s.people.length <= 70, s.people.length + " residents");
  assert.equal(new Set(s.people.map((p) => p.name)).size, s.people.length);
  for (const district of Object.keys(districtNames)) {
    const expectedHomes = district === "champs-elysees-eiffel" ? 2 : 4;
    assert.equal(homes.filter((h) => h.parentId === district).length, expectedHomes, district + " homes");
    const places = [...sites.filter((t) => t.cityDistrict === district), ...(s.outdoorPlaces ?? []).filter((p) => p.district === district)];
    assert.equal(places.length, 4, district + " places");
  }
  for (const place of [...sites, ...(s.outdoorPlaces ?? [])]) {
    const affordances = place.affordances ?? [];
    assert.ok(affordances.length >= 1 && affordances.every((a) => a.satisfies.length && a.hours), place.id);
  }
  assert.ok([...sites, ...(s.outdoorPlaces ?? [])].filter((p) => (p.affordances?.length ?? 0) >= 2).length >= 15, "most places serve several needs");
  const offered = new Set([...sites, ...(s.outdoorPlaces ?? [])].flatMap((p) => (p.affordances ?? []).map((a) => a.kind)));
  for (const kind of ["worship", "eating", "social", "care", "adjudicate", "store_goods", "bank", "teach", "work", "rest"])
    assert.ok(offered.has(kind), kind);
  const found = keys(s);
  for (const key of ["position", "overviewPosition", "x", "y", "z", "bounds", "coordinates"]) assert.equal(found.has(key), false, key);
  assert.equal(s.blueprint, "paris");
  assert.equal(s.worldLayout, "paris");
  assert.equal(s.sceneRenderer, "paris");
  assert.equal(s.behavior, "behavior/paris-transit");
  assert.deepEqual(s.liveWeather, { mode: "climate", preset: "paris" });
  const lines = s.liveSession?.publicTransport?.lines ?? [];
  assert.ok(lines.length >= 20, lines.length + " real Paris lines");
  for (const mode of ["train", "subway", "bus"])
    assert.ok(lines.some((line) => line.mode === mode), "Paris runs " + mode);
});

test("residents commute, eat out and go out across districts, with family, colleague and room ties", () => {
  const s = validateSociety(parisSociety());
  const groups = new Map(s.teams.map((team) => [team.id, team]));
  const places = new Set([...s.teams.map((t) => t.id), ...(s.outdoorPlaces ?? []).map((p) => p.id)]);
  const districtOf = (id: string) => groups.get(id)?.cityDistrict ?? groups.get(id)?.parentId ?? s.outdoorPlaces?.find((p) => p.id === id)?.district;
  let crossings = 0;
  for (const person of s.people) {
    const trips = person.trips ?? [], home = person.teamIds[0] ?? "";
    assert.equal(groups.get(home)?.groupType, "Household", person.id);
    assert.ok(trips.length >= 2 && trips.every(validTrip), person.id);
    assert.equal(trips[0]?.from, home);
    assert.equal(trips.at(-1)?.to, home);
    trips.forEach((trip, i) => {
      assert.ok(places.has(trip.from) && places.has(trip.to), person.id + " " + trip.id);
      if (i) assert.equal(trip.from, trips[i - 1]?.to, person.id + " continues from where it was");
      if (districtOf(trip.from) !== districtOf(trip.to)) crossings++;
    });
  }
  const trips = s.people.flatMap((p) => p.trips ?? []);
  assert.deepEqual([...new Set(trips.map((t) => t.mode))].sort(), ["Bicycle", "Bus", "Walk"]);
  assert.ok(crossings >= 40, crossings + " trips cross a district line");
  for (const id of ["lunch", "evening-out", "afternoon-out"]) assert.ok(trips.some((t) => t.id === id), id);
  const parties = trips.filter((t) => t.party);
  assert.ok(parties.length >= 4 && parties.every((t) => parties.filter((o) => o.party === t.party && o.id === t.id).length >= 2));
  const types = new Set(s.relations.map((r) => r.type));
  for (const type of ["Is partnered with", "Cares for", "Is family of", "Is extended family of", "Works with"]) assert.ok(types.has(type), type);
  const rooms = s.teams.filter((t) => !t.parentId).flatMap((t) => t.networks?.flatMap((n) => n.rooms ?? []) ?? []);
  const members = s.teams.filter((t) => t.parentId).map((t) => t.id).sort();
  assert.deepEqual(rooms.map((r) => r.id).sort(), members, "one private room per household and place");
  assert.ok(rooms.every((r) => r.visibility === "private" && r.write_policy === "members"));
  assert.ok(s.teams.filter((t) => !t.parentId).every((t) => t.localRoomServers));
});

test("every other street world relocates the same districts, households, places and residents intact", () => {
  const base = validateSociety(parisSociety()), before = graph(base);
  for (const world of worlds) {
    const project = structuredClone(base);
    applyBlueprint(project, project, world);
    validateSociety(project);
    assert.deepEqual(graph(project), before, world + " keeps the society byte for byte");
    assert.notEqual(sceneLayout(project), "paris", world);
    const layout = cityLayout(project);
    for (const id of Object.keys(districtNames)) assert.equal(layout.districts.get(id)?.name, districtNames[id as keyof typeof districtNames], world);
    for (const site of [...base.teams.filter((t) => t.cityDistrict), ...(base.outdoorPlaces ?? [])])
      assert.equal(layout.places.get(site.id)?.district, "cityDistrict" in site ? site.cityDistrict : site.district, world + " " + site.id);
    for (const home of base.teams.filter(isHousehold)) assert.equal(layout.places.get(home.id)?.district, home.parentId, world + " " + home.id);
    const { simfile, warnings } = compiled(project);
    assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, world);
    if (world === "roman-empire") assert.ok(warnings.every((w) => /: no (bus|train|tram) route joins /.test(w)), warnings.join("\n"));
    else assert.deepEqual(warnings, [], world);
  }
});
