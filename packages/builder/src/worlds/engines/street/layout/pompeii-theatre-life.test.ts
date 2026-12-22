// Guards for the Large Theatre life pilot (lane pompeii-theatre-life). Each one fails on the base 7ba276bf5:
// open sky, a scheduled velarium, real passages, a seated audience by the clock, and an inferred schedule that says so.
// The Odeon stays roofed at every hour.
import assert from "node:assert/strict";
import { test } from "vitest";
import { periodCrowdOutfit } from "@noopolis/model";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { drawOdeon } from "./pompeii-landmark-venues.ts";
import { THEATRE_PLINTH, largeTheatreSolids } from "./pompeii-theatre-ad79.ts";
import { CAVEA, CAVEA_ROWS, CRYPTA_DOOR_ANGLES, STAIR_ANGLES, STAIR_HALF, THEATRE_ORG_U, THEATRE_ORG_V, theatreFrame } from "./pompeii-theatre-frame.ts";
import { theatreCast, theatreCounts, theatreFigures, venueLifePoses, type VenueCrowd } from "./pompeii-theatre-life.ts";
import { PARODOS_V, cryptaClearance, parodosClearance, parodosSpans } from "./pompeii-theatre-passages.ts";
import { NOTE_HALF, placeNotes, theatreNotes } from "./pompeii-theatre-notes.ts";
import { THEATRE_RECORDS } from "./pompeii-theatre-records.ts";
import { frameAt } from "./pompeii-theatre-solids.ts";
import { bodyOf } from "./pompeii-venue-crowd.ts";
import { VENUE_SCHEDULE, VENUES, entryLine, isWarm, venueBuilding, venueState, type VenueData } from "./pompeii-venue-schedule.ts";
import { citySolids, eyeCamera, inFootprint, robotSeatHeight } from "../../../shared/layout/index.ts";
import { shotSolids } from "./street-shot-solids.ts";
import type { Point3 } from "./street-path-types.ts";
import { activeVenueItems, collectVenueMeshes, type AwningKit } from "../three/pompeii-venue-meshes.ts";
import { drawnScene } from "../three/street-drawing.ts";
import type { NightPose } from "./red-window-figures.ts";

const map = cityMap("pompeii");
const theatre = venueBuilding(map, "large-theatre")!;
const hh = (h: number, m = 0): number => h * 60 + m;

const solids = largeTheatreSolids(map, theatre);
const quads = solids.faces.map((f) => f.points as Point3[]);
const fr = theatreFrame(theatre.rings[0] ?? []);
const y0 = landmarkBaseY(map, theatre) + THEATRE_PLINTH;
const world = (su: number, sv: number, y: number): Point3 => { const [x, z] = fr.at(su, sv); return [x, y0 + y, z]; };
const sight = shotSolids(solids.faces, [0, 0, 0], 1e9);
const open = (a: Point3, b: Point3): boolean => !sight.blocks(a, b);

test("the venue is found by its plot id and by name, never by index", () => {
  assert.ok(theatre, "Large Theatre found by r8-i7-p20");
  assert.match(theatre.name ?? "", /large theatre/i);
  const odeon = venueBuilding(map, "odeon");
  assert.match(odeon?.name ?? "", /odeon/i);
});

test("every schedule entry says attested or inferred, and every theatre time is inferred", () => {
  for (const e of VENUE_SCHEDULE) {
    assert.ok(e.basis === "attested" || e.basis === "inferred", `${e.id} carries a basis`);
    assert.ok(e.source.length > 10 && e.note.length > 5, `${e.id} gives its source and note`);
    assert.ok(e.endMin > e.startMin);
  }
  for (const e of VENUE_SCHEDULE.filter((x) => x.venue === "large-theatre")) assert.equal(e.basis, "inferred", `${e.id} is inferred: no source states a Pompeian show hour`);
  for (let minute = 0; minute < 1440; minute += 15) assert.match(venueState("large-theatre", { minute, warm: true }).label, /inferred/);
  for (const r of THEATRE_RECORDS) {
    for (const k of ["object", "context", "date", "location", "scale", "material", "surviving", "repairs", "source", "uncertainty", "label"] as const) assert.ok(r[k].length > 0, `${r.id} has ${k}`);
  }
});

test("the velarium is deployed on a warm performance day and furled at cold and off hours", () => {
  assert.equal(venueState("large-theatre", { minute: hh(11), warm: true }).velarium, "deployed");
  assert.equal(venueState("large-theatre", { minute: hh(9, 45), warm: true }).velarium, "deployed");
  assert.equal(venueState("large-theatre", { minute: hh(11), warm: false }).velarium, "furled", "cold performance hour");
  for (const h of [3, 7, 15, 20]) assert.equal(venueState("large-theatre", { minute: hh(h), warm: true }).velarium, "furled", `off hour ${h}`);
  assert.equal(isWarm({ sun: 0.9, rain: 0, wind: 0.2 }), true);
  assert.equal(isWarm({ sun: 0.9, rain: 0.6, wind: 0.2 }), false);
  assert.equal(isWarm({ sun: 0.1, rain: 0, wind: 0.2 }), false);
  const venues = collectVenueMeshes(map)!, awning = venues.awnings["large-theatre"]!;
  assert.ok(awning, "Pompeii builds the awning meshes");
  const sunny = { sun: 0.9, rain: 0, wind: 0.1 };
  const [ox, oz] = fr.at(0, 0), cam = eyeCamera([ox, y0 + 60, oz + 1], 0, Math.PI / 2 - 0.02, 60, 1280, 720, 400);
  assert.equal(activeVenueItems(venues, hh(11), sunny, cam)[0]?.mesh, awning.states.deployed);
  assert.equal(activeVenueItems(venues, hh(11), { ...sunny, rain: 0.8 }, cam)[0]?.mesh, awning.states.furled);
  assert.equal(activeVenueItems(venues, hh(15), sunny, cam)[0]?.mesh, awning.states.furled);
  assert.ok(awning.states.deployed.faces.length > awning.states.furled.faces.length * 0.5, "the deployed awning has its sail panels");
  // The deployed sails stretch over the cavea and orchestra: faces over the orchestra at the sail height.
  const lowest = Math.min(...awning.states.deployed.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
  assert.ok(lowest > 4, "sails hang clear above the seats");
  const furledTop = Math.max(...awning.states.furled.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
  assert.ok(Math.min(...awning.states.furled.faces.filter((f) => f.points.every((p) => (p[1] ?? 0) > 7.2 && (p[1] ?? 0) < furledTop - 0.1)).flatMap((f) => f.points.map((p) => p[1] ?? 0))) > 7, "furled bundles stay up at the rim");
});

test("open sky: no roof mesh over the cavea, nothing above the rim in the static building", () => {
  const rim = y0 + CAVEA.rimY;
  const above = quads.filter((q) => q.every((p) => (p[1] ?? 0) > rim + 0.01));
  assert.equal(above.length, 0, "no face stands wholly above the rim");
  // Nothing spans the cavea at any height above the top row: a vertical ray over each seat row is free.
  for (const row of CAVEA_ROWS) for (const a of [0.3, 1.0, Math.PI / 2, 2.2, 2.8]) {
    const [su, sv] = fr.polar(row.f0 + (row.f1 - row.f0) * 0.3, a), p = fr.at(su, sv);
    const from: Point3 = [p[0], y0 + row.y + 0.05, p[1]], to: Point3 = [p[0], y0 + CAVEA.rimY + 3, p[1]];
    assert.ok(open(from, to), `sky open over ${row.zone} row f=${row.f0.toFixed(3)} at ${a.toFixed(1)} from y ${from[1].toFixed(2)}`);
  }
});

test("the passages are real geometry: doors open from outside into the crypta, from the crypta into the cavea, and through the parodoi", () => {
  const floor = CAVEA.cryptaFloor + 0.3;
  for (const a of CRYPTA_DOOR_ANGLES) {
    const [o, i] = [frameAt(fr.rMax * 0.975, a), frameAt(fr.rMax * 0.84, a)];
    assert.ok(open(world(o[0], o[1], floor), world(i[0], i[1], floor)), `outer crypta door at ${(a * 57.3).toFixed(0)} deg opens`);
  }
  const wallA = Math.PI / 2 + 0.05;
  const [wo, wi] = [frameAt(fr.rMax * 0.975, wallA), frameAt(fr.rMax * 0.84, wallA)];
  assert.equal(open(world(wo[0], wo[1], floor), world(wi[0], wi[1], floor)), false, "negative control: the drum wall between doors is solid");
  for (const a of STAIR_ANGLES) {
    const [i, o] = [frameAt(fr.rMax * 0.84, a), frameAt(fr.rMax * 0.76, a)];
    assert.ok(open(world(i[0], i[1], floor), world(o[0], o[1], floor)), `vomitorium at ${(a * 57.3).toFixed(0)} deg opens into the media cavea`);
  }
  for (const span of parodosSpans(fr)) {
    const out = span.uOuter + span.side * 0.5, inn = span.uInner - span.side * 0.5;
    assert.ok(open(world(out, PARODOS_V, CAVEA.orchestraY + 0.35), world(inn, PARODOS_V, CAVEA.orchestraY + 0.35)), `parodos at side ${span.side} runs through to the orchestra`);
  }
  const crypta = cryptaClearance(fr), parodos = parodosClearance();
  assert.ok(crypta.width * M >= 1.8 && crypta.height * M >= 2.8, `crypta is walkable: ${(crypta.width * M).toFixed(1)} m wide, ${(crypta.height * M).toFixed(1)} m high`);
  assert.ok(crypta.doorWidth * M >= 1.2 && crypta.doorHeight * M >= 1.9, "crypta doors fit a person");
  assert.ok(parodos.width * M >= 2.4 && parodos.height * M >= 2.8, "parodoi are walkable");
  assert.equal(CRYPTA_DOOR_ANGLES.length, 4, "four outer doors (Mau p.144)");
  assert.equal(STAIR_ANGLES.length, 6, "six doors into the media cavea (Mau pp.143-144)");
  assert.equal(CAVEA_ROWS.filter((r) => r.zone === "ima").length, 4);
  assert.equal(CAVEA_ROWS.filter((r) => r.zone === "media").length, 20);
  assert.equal(CAVEA_ROWS.filter((r) => r.zone === "summa").length, 4);
});

test("clicking the theatre exterior opens an interior with the passages in it", () => {
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const placed = scene.buildings.get("large-theatre")!;
  assert.ok(placed?.frame, "the exterior is a clickable place with a floor");
  const sec = cutawayBuilder(scene.mesh)(placed, 0, 1, 0)!;
  assert.ok(sec, "the cutaway builds");
  const labels = sec.inside.labels.map((l) => l.name);
  for (const want of ["Orchestra", "Ima & Media Cavea", "Summa Cavea", "Tribunalia", "Crypta (covered corridor, 6 vomitoria)", "Parodos (vaulted entry to orchestra)"]) {
    assert.ok(labels.includes(want), `interior label "${want}" (got ${labels.join(" | ")})`);
  }
  assert.ok(labels.some((l) => /reconstructed/.test(l)), "reconstructions are marked in the viewer");
  assert.ok(sec.mesh.faces.length > 2500, `interior geometry is rich (${sec.mesh.faces.length} faces)`);
});

test("a seated audience by the clock, actors only while a performance runs", () => {
  const at = (h: number, m = 0) => theatreCounts(map, theatre, hh(h, m));
  const before = at(7), during = at(11), after = at(15);
  assert.equal(before.audience + before.actors, 0, "empty before the doors open");
  assert.equal(after.audience + after.actors, 0, "empty after the cavea has emptied");
  assert.ok(during.audience >= 400, `a full house during the show (${during.audience})`);
  assert.equal(during.actors, 7);
  for (const zone of ["ima", "media", "summa", "orchestra", "tribunalia"] as const) assert.ok(during[zone] > 0, `${zone} is seated`);
  assert.ok(during.ima / 100 > during.summa / 400, "the lower rows fill before the gallery");
  assert.equal(at(8, 45).actors, 0, "no actors while the doors are open");
  assert.ok(at(8, 45).audience > 0 && at(8, 45).audience < during.audience, "the cavea fills");
  assert.equal(at(13, 0).actors, 0, "no actors in the dispersal");
  assert.ok(at(13, 0).audience < during.audience, "the cavea empties");
});

test("every figure stands on a tread inside the footprint", () => {
  const table = theatreFigures(map, theatre);
  const rows = new Map(CAVEA_ROWS.map((r) => [r.zone + "." + CAVEA_ROWS.indexOf(r), r]));
  assert.ok(table.length > 600);
  for (const f of table) {
    assert.ok(inFootprint([f.at[0], f.at[2]], theatre.rings), `${f.id} inside the footprint`);
    const m = /^theatre\.(ima|media|summa)\.(\d+)\./.exec(f.id);
    if (m) assert.ok(Math.abs(f.at[1] - (y0 + rows.get(m[1] + "." + m[2])!.y)) < 1e-9, `${f.id} sits on its tread`);
  }
  const state = venueState("large-theatre", { minute: hh(11), warm: true });
  assert.equal(theatreCast(table, state).length, theatreCounts(map, theatre, hh(11)).audience + 7);
});

test("poses come out only for Pompeii and only at the scheduled hours", () => {
  const poses: NightPose[] = [];
  venueLifePoses(map, hh(11), (p) => poses.push(p));
  assert.ok(poses.length > 400 && poses.every((p) => p.mode === "walk" && !p.offstage));
  assert.ok(poses.some((p) => p.posture === "seated") && poses.some((p) => p.posture === "standing"));
  const none: NightPose[] = [];
  venueLifePoses(map, hh(7), (p) => { if (p["venue"] === "large-theatre") none.push(p); });
  venueLifePoses(map, hh(3), (p) => none.push(p));
  venueLifePoses(map, -1, (p) => none.push(p));
  for (const city of ["rome", "athens"] as const) venueLifePoses(cityMap(city), hh(11), (p) => none.push(p));
  assert.equal(none.length, 0, "the theatre is empty off hours, everything at night, and nothing in Rome or Athens");
});

test("the Odeon stays roofed at every hour", () => {
  assert.equal(VENUES["odeon"]?.roofed, true);
  for (let minute = 0; minute < 1440; minute += 5) {
    const s = venueState("odeon", { minute, warm: true });
    assert.equal(s.roofed, true);
    assert.equal(s.velarium, "none");
  }
  const odeon = venueBuilding(map, "odeon")!;
  assert.ok(odeon);
  const m = citySolids();
  drawOdeon(m, map, odeon);
  const wallTop = landmarkBaseY(map, odeon) + 0.3 + 3.55;
  const roof = m.faces.filter((f) => f.points.some((p) => (p[1] ?? 0) > wallTop + 0.5));
  assert.ok(roof.length >= 4, `the Odeon roof stands above its walls (${roof.length} faces)`);
});

test("the viewer shows the AD 79 hypothesis, the audience sample, a line per schedule entry and the summa gap", () => {
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const labels = cutawayBuilder(scene.mesh)(scene.buildings.get("large-theatre")!, 0, 1, 0)!.inside.labels.map((l) => l.name);
  assert.ok(labels.some((l) => /^Hypothesis: theatre repaired and in use in AD 79/.test(l)), "the AD 79 hypothesis is labelled");
  const sample = labels.find((l) => /^Audience \(inferred\)/.test(l));
  assert.ok(sample, "the audience sample is labelled");
  const drawn = theatreCounts(map, theatre, hh(11)).audience, said = Number(/about (\d+) figures/.exec(sample ?? "")?.[1]);
  assert.ok(Math.abs(said - drawn) / drawn < 0.05, `the label says about ${said}, the model draws ${drawn}`);
  for (const e of VENUE_SCHEDULE.filter((x) => x.venue === "large-theatre")) assert.ok(labels.includes(`Venue hours: ${entryLine(e)}`), `a schedule line for ${e.id}`);
  assert.ok(labels.some((l) => /^Summa gallery outside passage: not modelled/.test(l)), "the summa passage gap is labelled");
  assert.deepEqual(theatreNotes().filter((n) => !labels.includes(n)), [], "every note reaches the viewer");
});

test("the tribunalia figures sit on a bisellium: a surface lies just under each, and nobody hovers", () => {
  const seated = theatreFigures(map, theatre).filter((f) => f.zone === "tribunalia");
  assert.equal(seated.length, 4);
  for (const f of seated) {
    assert.ok(sight.blocks([f.at[0], f.at[1] + 0.01, f.at[2]], [f.at[0], f.at[1] - 0.1, f.at[2]]), `${f.id} has a seat under it`);
  }
});

test("the shins of everyone on the tribunalia hang free in front of the seat, down to the marble", () => {
  for (const f of theatreFigures(map, theatre).filter((q) => q.zone === "tribunalia")) for (const side of [-0.05, 0.05]) for (const ahead of [0.15, 0.19, 0.24]) {
    const c = Math.cos(f.heading), s = Math.sin(f.heading), x = f.at[0] + c * ahead - s * side, z = f.at[2] + s * ahead + c * side, floor = f.at[1] - f.step!;
    assert.ok(!sight.blocks([x, f.at[1] - 0.005, z], [x, floor + 0.005, z]) && !sight.blocks([f.at[0] + c * 0.11 - s * side, floor + 0.08, f.at[2] + s * 0.11 + c * side], [x, floor + 0.08, z]), `${f.id} has a leg in stone`);
    assert.ok(sight.blocks([x, floor + 0.005, z], [x, floor - 0.02, z]), `${f.id} has no floor under a foot`);
  }
});

test("the audience dresses for its place: togas in front, no fighter or soldier on a seat, players in costume", () => {
  for (const f of theatreFigures(map, theatre)) {
    const outfit = periodCrowdOutfit(f.id);
    if (f.zone === "orchestra") assert.equal(outfit, "toga", f.id);
    if (f.zone === "stage") assert.equal(outfit, "histrio", f.id);
    else assert.ok(!/^(gladiator|miles|histrio|sacerdos)/.test(outfit), `${f.id} wears ${outfit}`);
    if (["tunica-femina", "stola-palla"].includes(outfit)) assert.equal(bodyOf(f.id), "woman", f.id);
  }
});

test("everyone who watches is carried: the hips on the row, chair or bisellium and the feet on the floor below it", () => {
  const seated: NightPose[] = [];
  venueLifePoses(map, hh(11), (p) => { if (p["venue"] === "large-theatre" && p.posture === "seated") seated.push(p); });
  assert.ok(seated.length > 400);
  for (const p of seated) {
    const hips = p.at[1]! + robotSeatHeight * (p.scale ?? 1), step = (p["rest"] as { step?: number } | undefined)?.step ?? 0;
    assert.ok(sight.blocks([p.at[0]!, hips + 0.01, p.at[2]!], [p.at[0]!, hips - 0.02, p.at[2]!]), `${p.id} has stone or wood right under the hips`);
    assert.ok(step >= 0.119 && step <= 0.2, `${p.id}: the floor for the feet lies ${step} under the seat`);
  }
});

test("nobody stands in an aisle: every cavea figure keeps clear of the six stairs, and the rows still fill up to them", () => {
  const [x0, z0] = fr.at(0, 0), [x1, z1] = fr.at(1, 0), [x2, z2] = fr.at(0, 1);
  const gap = (f: { at: readonly number[] }): { arc: number; radius: number } => {
    const su = ((f.at[0]! - x0) * (x1 - x0) + (f.at[2]! - z0) * (z1 - z0)), sv = ((f.at[0]! - x0) * (x2 - x0) + (f.at[2]! - z0) * (z2 - z0));
    const a = Math.atan2(sv - THEATRE_ORG_V, su - THEATRE_ORG_U), radius = Math.hypot(su - THEATRE_ORG_U, sv - THEATRE_ORG_V);
    return { arc: Math.min(...STAIR_ANGLES.map((s) => Math.abs(s - a))) * radius, radius };
  };
  const bowl = theatreFigures(map, theatre).filter((f) => f.zone === "ima" || f.zone === "media" || f.zone === "summa");
  assert.ok(bowl.length > 500);
  let nearest = Infinity;
  for (const f of bowl) {
    const { arc } = gap(f);
    assert.ok(arc >= STAIR_HALF, `${f.id} stands ${arc.toFixed(2)} units from a stair, inside its ${STAIR_HALF} half width`);
    nearest = Math.min(nearest, arc);
  }
  assert.ok(nearest < STAIR_HALF + 0.45, `rows fill up to the aisles (nearest figure ${nearest.toFixed(2)} units from a stair)`);
});

test("a second venue plugs in as data only: fill, actors and awning come from its table", () => {
  const data: VenueData = {
    venues: {
      ...VENUES,
      amphitheatre: { id: "amphitheatre", name: "Amphitheatre", plod: "r2-i6-p1", area: "Amphitheatre", roofed: false, velarium: true, fills: { games: "full", "gates-open": "ramp-up" }, actorsIn: ["games"] },
    },
    schedule: [
      ...VENUE_SCHEDULE,
      { id: "amphitheatre.gates", venue: "amphitheatre", days: ["ludi"], startMin: 7 * 60, endMin: 8 * 60, type: "gates-open", basis: "inferred", source: "test data", note: "test data" },
      { id: "amphitheatre.games", venue: "amphitheatre", days: ["ludi"], startMin: 8 * 60, endMin: 12 * 60, type: "games", basis: "attested", source: "test data", note: "test data" },
    ],
  };
  const gates = venueState("amphitheatre", { minute: hh(7, 30), warm: true }, data), games = venueState("amphitheatre", { minute: hh(10), warm: true }, data);
  assert.ok(gates.fill > 0.1 && gates.fill < 0.95 && !gates.actors && gates.velarium === "deployed");
  assert.equal(games.fill, 1);
  assert.equal(games.actors, true);
  assert.equal(games.velarium, "deployed");
  assert.equal(venueState("amphitheatre", { minute: hh(10), warm: false }, data).velarium, "furled");
  assert.equal(venueState("amphitheatre", { minute: hh(15), warm: true }, data).fill, 0);
  assert.match(games.label, /attested/);
  // The theatre at the same hour reads its own table, untouched by the new venue.
  assert.equal(venueState("large-theatre", { minute: hh(10), warm: true }, data).actors, true);
  assert.equal(venueState("odeon", { minute: hh(10), warm: true }, data).fill, 0);
  assert.throws(() => venueState("baths", { minute: 0, warm: true }, data));
});

test("a second venue draws as data: its people, its awning and its notes come from its table rows and kits", () => {
  // The dummy amphitheatre stands on the Odeon's plot of the real map. Nothing in the drawing code names it.
  const data: VenueData = {
    venues: { ...VENUES, amphitheatre: { id: "amphitheatre", name: "Amphitheatre", plod: "r2-i6-p1", area: "Odeon", roofed: false, velarium: true, fills: { games: "full" }, actorsIn: ["games"] } },
    schedule: [...VENUE_SCHEDULE, { id: "amphitheatre.games", venue: "amphitheatre", days: ["ludi"], startMin: 8 * 60, endMin: 12 * 60, type: "games", basis: "attested", source: "test data", note: "test data" }],
  };
  const spot = (id: string, zone: string, rank: number) => ({ id, zone, at: [1, 2, 3] as const, heading: 0, posture: "seated" as const, activity: "listening", rank });
  const crowd: VenueCrowd = { figures: () => [spot("a.1", "tier", 0.1), spot("a.2", "arena", 0.1)], shell: () => [0, 0, 5, 5], density: { tier: 1 }, actorZone: "arena" };
  const poses: NightPose[] = [];
  venueLifePoses(map, hh(10), (p) => poses.push(p), data, { amphitheatre: crowd });
  assert.deepEqual(poses.map((p) => [p["venue"], p.id, p["shell"] === undefined]), [["amphitheatre", "a.1", false], ["amphitheatre", "a.2", true]], "the crowd and its actors come out, tagged with the venue");
  const off: NightPose[] = [];
  venueLifePoses(map, hh(15), (p) => off.push(p), data, { amphitheatre: crowd });
  assert.equal(off.length, 0, "empty outside its hours");
  const base = collectVenueMeshes(map)!.awnings["large-theatre"]!;
  const kit: AwningKit = () => base;
  const venues = collectVenueMeshes(map, data, { amphitheatre: kit })!;
  assert.deepEqual(Object.keys(venues.awnings), ["amphitheatre"], "its awning is built by its kit");
  const [ox, oz] = fr.at(0, 0), cam = eyeCamera([ox, y0 + 60, oz + 1], 0, Math.PI / 2 - 0.02, 60, 1280, 720, 400);
  const sunny = { sun: 0.9, rain: 0, wind: 0.1 };
  assert.equal(activeVenueItems(venues, hh(10), sunny, cam, data)[0]?.mesh, base.states.deployed, "deployed in its hours on a warm day");
  assert.equal(activeVenueItems(venues, hh(10), { ...sunny, rain: 0.8 }, cam, data)[0]?.mesh, base.states.furled);
  assert.deepEqual(theatreNotes("amphitheatre", data, []), ["Venue hours: games 08:00 to 12:00 (attested)"], "its schedule line comes from the table");
});

test("the viewer notes stand on open ground: no other building lies under any note, and none shares a spot", () => {
  const labels = theatreNotes(), spots = placeNotes(map, theatre, (su, sv) => fr.at(su, sv), labels.length);
  assert.equal(spots.length, labels.length);
  const others = map.buildings.filter((o) => o !== theatre && !o.hidden && !o.outline && o.partOf === undefined);
  for (const [k, spot] of spots.entries()) {
    for (let du = -NOTE_HALF; du <= NOTE_HALF; du += 1) {
      const [x, z] = fr.at(spot.su + du, spot.sv);
      assert.equal(others.some((o) => inFootprint([x, z], o.rings)), false, `note ${k} is clear of other buildings at ${du}`);
    }
  }
  const keys = new Set(spots.map((s) => `${s.su.toFixed(1)}/${s.sv.toFixed(1)}/${s.y.toFixed(1)}`));
  assert.equal(keys.size, spots.length, "no two notes stand on the same spot");
  // Negative control: the old column behind the stage at u=7 ran under a neighbour.
  const old = [-1, -2.2, -3.4, -4.6, -5.8, -7].some((sv) => { for (let du = -NOTE_HALF; du <= NOTE_HALF; du += 1) { const [x, z] = fr.at(7 + du, sv); if (others.some((o) => inFootprint([x, z], o.rings))) return true; } return false; });
  assert.equal(old, true, "negative control: the previous column was under a neighbour");
});
