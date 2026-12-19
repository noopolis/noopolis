// Guard tests for Roman venue room preservation in city-layout.ts and desk-free non-civic furnishing.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { floorPlan } from "./city-layout.ts";
import { citySolids } from "./city-solids.ts";
import { furnishRomanPlanRoom } from "./roman-civic-interiors.ts";
import { isRomanDeskVenue, romanVenueType, type RomanVenueType } from "./roman-venue-programs.ts";

const worker = (id: string, role = "Artisan"): Person => ({
  id, name: id, role, teamIds: ["p1"], tools: [], traits: [],
  story: "", goal: "", instructions: "", runtime: { name: "picoclaw" },
});

const VENUE_CASES: readonly [use: string, name: string, expected: RomanVenueType][] = [
  ["market", "Lupanar of Africanus and Victor", "lupanar"],
  ["workshop", "Bakery of Modestus", "pistrinum"],
  ["workshop", "Fullonica of Stephanus", "fullonica"],
  ["workshop", "Oil Press of Sex. Numisius Iucundus", "oil-press"],
  ["workshop", "Castellum Aquae", "castellum"],
  ["workshop", "Quadriporticus of the Theatres", "palaestra"],
  ["cafe", "Hospitium of Vicolo del Lupanare", "hospitium"],
  ["cafe", "Hospitium of Sittius (Elephant Inn)", "hospitium"],
  ["cafe", "Thermopolium of Vetutius Placidus", "thermopolium"],
  ["market", "Forum Holitorium", "horreum"],
  ["market", "Salted-Fish Taberna", "taberna"],
  ["workshop", "Officina of the Potter", "officina"],
  ["baths", "Forum Baths", "bath-service"],
  ["temple", "Temple of Jupiter", "sacrarium"],
  ["theater", "Large Theatre", "postscaenium"],
  ["stadium", "Amphitheatre of Pompeii", "spoliarium"],
  ["fire-station", "Forum Custodes Post", "watch-post"],
  ["museum", "Building of Eumachia", "guild-hall"],
  ["city-hall", "Mensa Ponderaria", "mensa-ponderaria"],
  ["bank", "Argentaria of Caecilius Iucundus", "argentaria"],
  ["courthouse", "Basilica of Pompeii", "tribunal"],
  ["city-hall", "Curia of Pompeii", "council"],
  ["archive", "Tabularium", "archive"],
  ["school", "Ludus Litterarius", "classroom"],
];

test("every Roman venue type keeps its authentic room type through city-layout floorPlan", () => {
  const people = [worker("w1"), worker("w2")];
  for (const [use, name, expected] of VENUE_CASES) {
    assert.equal(romanVenueType(use, name), expected, `${use} / ${name} resolves to ${expected}`);
    const plan = floorPlan({ kind: "office", use, name, members: people, cityArchitecture: "roman" }, []);
    assert.ok(plan.rooms.length >= 1, `${name} produces at least one room`);
    for (const room of plan.rooms) {
      assert.equal(room.type, expected, `${name} keeps type ${expected} instead of office`);
      assert.doesNotMatch(room.name, /^Office \d+$/i, `${name} never collapses to Office 1`);
    }
    assert.equal(plan.rooms.flatMap((r) => r.people).length, people.length, `${name} seats all staff`);
  }
});

test("non-Roman places still keep modern office room planning in city-layout", () => {
  const people = [worker("m1"), worker("m2")];
  const modern = floorPlan({ kind: "office", use: "workshop", name: "Bike Workshop", members: people }, []);
  assert.ok(modern.rooms.some((r) => r.type === "office" && r.name === "Office 1"), "modern places unchanged");
});

test("no writing desk appears in any oven, kitchen, bedroom, cell, Lupanar or non-civic Roman venue", () => {
  const people = [worker("w1"), worker("w2")];
  const grid = { xs: [-0.8, 0.8], rows: [0], aisles: [-1.4, 1.4] };
  const forbiddenRooms: readonly [use: string, name: string, roomType: string, roomName: string][] = [
    ["workshop", "Bakery of Modestus", "kitchen", "Bread Oven"],
    ["workshop", "Bakery of Modestus", "pistrinum", "Kneading & Mill Court"],
    ["workshop", "Bakery of Modestus", "spare-office", "Offices"],
    ["market", "Lupanar of Africanus and Victor", "lupanar", "Cellae & Corridor"],
    ["market", "Lupanar of Africanus and Victor", "lupanar-cell", "Cella"],
    ["market", "Lupanar of Africanus and Victor", "spare-office", "Offices"],
    ["cafe", "Hospitium of Vicolo del Lupanare", "hospitium", "Guest Hall"],
    ["cafe", "Hospitium of Vicolo del Lupanare", "bedroom", "Guest Cubiculum"],
    ["cafe", "Hospitium of Vicolo del Lupanare", "archive", "Archive"],
    ["cafe", "Thermopolium of Vetutius Placidus", "kitchen", "Back Hearth"],
    ["cafe", "Thermopolium of Vetutius Placidus", "spare-office", "Offices"],
    ["workshop", "Quadriporticus of the Theatres", "bedroom", "Gladiator Cell"],
    ["workshop", "Quadriporticus of the Theatres", "kitchen", "Barracks Mess"],
    ["temple", "Temple of Isis", "bedroom", "Priests' Quarters"],
    ["baths", "Forum Baths", "bath-service", "Bath Attendants"],
    ["baths", "Stabian Baths", "bath", "Caldarium"],
    ["workshop", "Fullonica of Stephanus", "fullonica", "Fulling Workshop"],
    ["workshop", "Castellum Aquae", "castellum", "Distribution Chamber"],
    ["fire-station", "Forum Custodes Post", "watch-post", "Custodes Post"],
    ["city-hall", "Mensa Ponderaria", "mensa-ponderaria", "Measures Recess"],
    ["city-hall", "Mensa Ponderaria", "meeting", "Meeting room"],
    ["stadium", "Amphitheatre of Pompeii", "spoliarium", "Spoliarium"],
    ["theater", "Large Theatre", "postscaenium", "Postscaenium"],
  ];

  for (const [use, name, type, roomName] of forbiddenRooms) {
    const venue = romanVenueType(use, name);
    assert.equal(isRomanDeskVenue(venue), false, `${name} is not a civic desk venue`);
    const m = citySolids();
    const res = furnishRomanPlanRoom(
      { m, w: 4.5, d: 4.2, back: -1.8, front: 1.8 },
      { id: "test-place", kind: "office", use, name, cityArchitecture: "roman", unitSites: [], plan: { floors: [] } },
      { type, name: roomName, people },
      grid,
    );
    assert.equal(m.fixtures.length, 0, `${name} / ${roomName} emits zero modern kit fixtures`);
    assert.ok(
      res.seats.every((s) => s.station !== "Writing table"),
      `${name} / ${roomName} never places a writing table (got ${res.seats.map((s) => s.station).join(",")})`,
    );
  }

  for (const roomName of ["Cella penaria", "Wine Cellar"]) {
    const m = citySolids();
    const res = furnishRomanPlanRoom(
      { m, w: 4.5, d: 4.2, back: -1.8, front: 1.8 },
      { id: "test-shop", kind: "office", use: "shop", name: "Taberna", cityArchitecture: "roman", unitSites: [], plan: { floors: [] } },
      { type: "storage", name: roomName, people },
      grid,
    );
    assert.equal(m.fixtures.length, 0, `${roomName} has zero modern kit fixtures`);
    assert.ok(res.seats.every((s) => s.station === "Store"), `${roomName} furnishes as Roman storage, not a sanctuary`);
  }
});
