// Imperial Rome (AD 320) is a world-agnostic society: four Augustan regiones, 25 attested places, 16 households
// (domus and insulae), 48 Romans living a realistic hourly rhythm (salutatio, morning courts, afternoon baths,
// cena, nocturnal carts under Lex Iulia Municipalis, public fountain runs, vigiles night watch) and no coordinates.
import { test } from "vitest";
import assert from "node:assert/strict";
import {
  MAX_WORLD_UTF8_BYTES, applyBlueprint, compileProject, isHousehold, minuteOf, utf8ByteLength, validTrip, validateSociety,
  type ProjectFiles, type Society,
} from "@noopolis/model";
import { engineModule, liveSessionFiles, prepareSession, type LiveSession, type SessionInput } from "../live/index.ts";
import { romeSociety } from "./rome-society.ts";

const districtNames = {
  "forum-capitoline": "Forum Romanum & Capitoline",
  subura: "Subura & Velia",
  "colosseum-oppian": "Colosseum & Oppian",
  "palatine-circus": "Palatine, Circus Maximus & Tiber",
  "campus-martius": "Campus Martius & Via Lata",
  transtiberim: "Regio XIV Transtiberim & Tiber Island",
  aventine: "Regiones XII-XIII Aventine, Emporium & Piscina Publica",
  caelian: "Regiones I-II Caelian & Porta Capena",
  esquiline: "Regio V Esquiliae & Sessorium",
  quirinal: "Regiones VI-VII Alta Semita & Via Lata",
};

interface Compiled { simfile: string; warnings: string[] }
function compiled(project: Society): Compiled {
  const files: ProjectFiles = compileProject(project, liveSessionFiles);
  const rawSession = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
  assert.ok(rawSession, "the project compiles a live session");
  const session = JSON.parse(String(rawSession)) as { world: string; warnings: string[] };
  const simfile = files[session.world.startsWith("preview/") ? session.world : "preview/" + session.world] ?? files[session.world];
  assert.equal(typeof simfile, "string", "the session names its compiled Simfile");
  return { simfile: String(simfile), warnings: session.warnings };
}

function keys(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keys(item, found);
  else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) { found.add(key); keys(item, found); }
  return found;
}

test("Rome AD 320 declares ten districts of Augustan regiones, 131 places, 42 households, 174 Romans and no coordinates", () => {
  const s = validateSociety(romeSociety());
  assert.deepEqual(Object.fromEntries((s.districts ?? []).map((d) => [d.id, d.name])), districtNames);
  const homes = s.teams.filter(isHousehold), sites = s.teams.filter((t) => t.groupType === "Organization");
  assert.equal(homes.length, 42);
  assert.equal(sites.length, 116);
  assert.equal((s.outdoorPlaces ?? []).length, 15);
  assert.equal(s.people.length, 174);
  assert.equal(new Set(s.people.map((p) => p.name)).size, s.people.length);
  for (const district of Object.keys(districtNames)) {
    assert.ok(homes.filter((h) => h.parentId === district).length >= 4, district + " homes");
    const places = [...sites.filter((t) => t.cityDistrict === district), ...(s.outdoorPlaces ?? []).filter((p) => p.district === district)];
    assert.ok(places.length >= 4, district + " places");
  }
  const found = keys(s);
  for (const key of ["position", "overviewPosition", "x", "y", "z", "bounds", "coordinates"]) assert.equal(found.has(key), false, key);
  assert.equal(s.worldLayout, "rome");
  assert.equal(s.sceneRenderer, "rome");
  assert.equal(s.behavior, "behavior/historical-rome");
  assert.equal(s.liveSession?.startMinute, 630);
  assert.deepEqual(s.liveWeather, { mode: "climate", preset: "rome" });
  const districts = s.teams.filter((t) => !t.parentId);
  assert.ok(districts.every((d) => d.localRoomServers === true && (d.networks?.[0]?.rooms?.length ?? 0) >= 8), "each regio declares Moltnet rooms");
});

test("Roman daily rhythm covers dawn salutatio, morning courts, afternoon baths, cena, fountains and nocturnal carts", () => {
  const s = validateSociety(romeSociety());
  const allTrips = s.people.flatMap((p) => (p.trips ?? []).map((t) => ({ person: p, trip: t })));
  for (const { person, trip } of allTrips) assert.ok(validTrip(trip), person.id + " " + trip.id);

  // Lex Iulia Municipalis: wheeled supply carts move only before dawn (< 06:00) or after late afternoon (>= 17:30).
  const cartTrips = allTrips.filter(({ trip }) => trip.mode === "Cart");
  assert.ok(cartTrips.length >= 4, "nocturnal supply carts run");
  for (const { person, trip } of cartTrips) {
    const dep = minuteOf(trip.departure);
    assert.ok(dep < minuteOf("06:00") || dep >= minuteOf("17:30"), `${person.name} cart at ${trip.departure}`);
  }
  // Dawn salutatio visits to patron domus between 06:00 and 07:30, and all 6 domus expose the salutatio affordance.
  assert.ok(allTrips.some(({ trip }) => trip.id === "salutatio-out" && minuteOf(trip.departure) >= minuteOf("06:15") && minuteOf(trip.departure) < minuteOf("07:00")));
  const salutatioPlaces = s.teams.filter((t) => (t.affordances ?? []).some((a) => a.kind === "salutatio"));
  assert.equal(salutatioPlaces.length, 15, "all 15 senatorial/priestly domus host morning salutatio");
  // Afternoon baths at Thermae Traiani between 12:30 and 17:30.
  assert.ok(allTrips.some(({ trip }) => trip.id === "afternoon-baths" && trip.to === "rome-thermae" && minuteOf(trip.departure) >= minuteOf("12:30")));
  // Daily water fetching at public lacus fountains.
  assert.ok(allTrips.some(({ trip }) => trip.id === "fountain-water" && ["subura-lacus", "colosseum-plaza", "forum-boarium"].includes(trip.to)));
  // Four public gardens each have gardeners at work and people walking in them after midday.
  for (const garden of ["cm-nemus-augusti", "tr-horti-caesaris", "eq-campus-esquilinus", "eq-horti-maecenatis"]) {
    const visits = allTrips.filter(({ trip }) => trip.to === garden);
    assert.equal(visits.filter(({ trip }) => trip.id === "morning-work").length, 2, garden + " gardeners");
    assert.ok(visits.filter(({ trip }) => trip.id === "garden-walk").length >= 5, garden + " walkers");
  }
  // Vigiles night watch patrols after dusk.
  assert.ok(allTrips.some(({ trip }) => trip.id === "night-patrol" && minuteOf(trip.departure) >= minuteOf("19:00")));
  // Evening cena dining visits.
  assert.ok(allTrips.some(({ trip }) => trip.id === "cena-out" && minuteOf(trip.departure) >= minuteOf("17:00")));
  // Period transport modes only (no modern cars, buses, trains or trams).
  assert.deepEqual([...new Set(allTrips.map(({ trip }) => trip.mode))].sort(), ["Cart", "Horse", "Walk"]);
});

test("Rome compiles cleanly to a Simfile under 1 MB with zero warnings and relocates onto other street worlds", { timeout: 60000 }, () => {
  const rome = validateSociety(romeSociety());
  const { simfile, warnings } = compiled(rome);
  assert.deepEqual(warnings, []);
  const bytes = utf8ByteLength(simfile);
  assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, bytes + " bytes");

  // Relocating Rome onto a generic street world keeps all households and people valid.
  const onCity = structuredClone(rome);
  applyBlueprint(onCity, onCity, "city");
  validateSociety(onCity);
  assert.equal(onCity.people.length, rome.people.length);
  assert.equal(onCity.teams.length, rome.teams.length);
});

test("Rome live session opens cleanly in the simulation engine (no invalid Spawnfile manifest)", { timeout: 60000 }, async () => {
  const rome = validateSociety(romeSociety());
  const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")) as {
    createSession(input: SessionInput): LiveSession;
  };
  for (const crowd of [false, true]) {
    const prep = prepareSession(rome, crowd);
    assert.ok(prep.input, `crowd=${String(crowd)} prepared SessionInput`);
    const session = createSession(prep.input);
    const first = session.step();
    assert.equal(first.frame.tick, 0, `crowd=${String(crowd)} opens at tick 0`);
  }
});
