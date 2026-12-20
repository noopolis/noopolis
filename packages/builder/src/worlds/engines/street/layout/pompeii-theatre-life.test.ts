// Guards for the Large Theatre life pilot (lane pompeii-theatre-life). Each one fails on the base 7ba276bf5:
// open sky, a scheduled velarium, real passages, a seated audience by the clock, and an inferred schedule that says so.
// The Odeon stays roofed at every hour.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { drawOdeon } from "./pompeii-landmark-venues.ts";
import { THEATRE_PLINTH, largeTheatreSolids } from "./pompeii-theatre-ad79.ts";
import { CAVEA, CAVEA_ROWS, CRYPTA_DOOR_ANGLES, STAIR_ANGLES, theatreFrame } from "./pompeii-theatre-frame.ts";
import { theatreCast, theatreCounts, theatreFigures, theatreLifePoses } from "./pompeii-theatre-life.ts";
import { PARODOS_V, cryptaClearance, parodosClearance, parodosSpans } from "./pompeii-theatre-passages.ts";
import { THEATRE_RECORDS } from "./pompeii-theatre-records.ts";
import { frameAt } from "./pompeii-theatre-solids.ts";
import { VENUE_SCHEDULE, VENUES, isWarm, venueBuilding, venueState } from "./pompeii-venue-schedule.ts";
import { citySolids, inFootprint } from "../../../shared/layout/index.ts";
import type { Point3 } from "./street-path-types.ts";
import { activeVenueItems, collectVenueMeshes } from "../three/pompeii-venue-meshes.ts";
import { drawnScene } from "../three/street-drawing.ts";
import type { NightPose } from "./red-window-figures.ts";

const map = cityMap("pompeii");
const theatre = venueBuilding(map, "large-theatre")!;
const hh = (h: number, m = 0): number => h * 60 + m;

// Does the segment a-b cross the polygon? Fan triangles, Moller-Trumbore on the segment.
function segmentHits(a: Point3, b: Point3, poly: readonly Point3[]): boolean {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  for (let i = 1; i + 1 < poly.length; i++) {
    const p0 = poly[0]!, p1 = poly[i]!, p2 = poly[i + 1]!;
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]] as const, e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]] as const;
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]] as const;
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [a[0] - p0[0], a[1] - p0[1], a[2] - p0[2]] as const, u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]] as const;
    const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (t > 1e-6 && t < 1 - 1e-6) return true;
  }
  return false;
}

const solids = largeTheatreSolids(map, theatre);
const quads = solids.faces.map((f) => f.points as Point3[]);
const fr = theatreFrame(theatre.rings[0] ?? []);
const y0 = landmarkBaseY(map, theatre) + THEATRE_PLINTH;
const world = (su: number, sv: number, y: number): Point3 => { const [x, z] = fr.at(su, sv); return [x, y0 + y, z]; };
const open = (a: Point3, b: Point3): boolean => !quads.some((q) => segmentHits(a, b, q));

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
  const venues = collectVenueMeshes(map)!;
  assert.ok(venues, "Pompeii builds the awning meshes");
  const sunny = { sun: 0.9, rain: 0, wind: 0.1 };
  assert.equal(activeVenueItems(venues, hh(11), sunny)[0]?.mesh, venues.states.deployed);
  assert.equal(activeVenueItems(venues, hh(11), { ...sunny, rain: 0.8 })[0]?.mesh, venues.states.furled);
  assert.equal(activeVenueItems(venues, hh(15), sunny)[0]?.mesh, venues.states.furled);
  assert.ok(venues.states.deployed.faces.length > venues.states.furled.faces.length * 0.5, "the deployed awning has its sail panels");
  // The deployed sails stretch over the cavea and orchestra: faces over the orchestra at the sail height.
  const lowest = Math.min(...venues.states.deployed.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
  assert.ok(lowest > 4, "sails hang clear above the seats");
  const furledTop = Math.max(...venues.states.furled.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
  assert.ok(Math.min(...venues.states.furled.faces.filter((f) => f.points.every((p) => (p[1] ?? 0) > 7.2 && (p[1] ?? 0) < furledTop - 0.1)).flatMap((f) => f.points.map((p) => p[1] ?? 0))) > 7, "furled bundles stay up at the rim");
});

test("open sky: no roof mesh over the cavea, nothing above the rim in the static building", () => {
  const rim = y0 + CAVEA.rimY;
  const above = quads.filter((q) => q.every((p) => (p[1] ?? 0) > rim + 0.01));
  assert.equal(above.length, 0, "no face stands wholly above the rim");
  // Nothing spans the cavea at any height above the top row: a vertical ray over each seat row is free.
  for (const row of CAVEA_ROWS) for (const a of [0.3, 1.0, Math.PI / 2, 2.2, 2.8]) {
    const [su, sv] = fr.polar(row.f0 + (row.f1 - row.f0) * 0.3, a), p = fr.at(su, sv);
    const from: Point3 = [p[0], y0 + row.y + 0.05, p[1]], to: Point3 = [p[0], y0 + CAVEA.rimY + 3, p[1]];
    const hit = quads.find((q) => segmentHits(from, to, q));
    assert.ok(!hit, `sky open over ${row.zone} row f=${row.f0.toFixed(3)} at ${a.toFixed(1)}; hit ${JSON.stringify(hit?.map((v) => v.map((n) => Math.round(n * 100) / 100)))} from y ${from[1].toFixed(2)}`);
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
  for (const want of ["Orchestra", "Ima & Media Cavea", "Summa Cavea", "Tribunalia", "Crypta (covered corridor, 6 vomitoria)", "Parodos (vaulted entry to orchestra)", "Venue times: inferred, no source states them"]) {
    assert.ok(labels.includes(want), `interior label "${want}" (got ${labels.join(" | ")})`);
  }
  assert.ok(labels.some((l) => /reconstructed/.test(l)), "hypotheses are marked in the viewer");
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
  theatreLifePoses(map, hh(11), (p) => poses.push(p));
  assert.ok(poses.length > 400 && poses.every((p) => p.mode === "walk" && !p.offstage));
  assert.ok(poses.some((p) => p.posture === "seated") && poses.some((p) => p.posture === "standing"));
  const none: NightPose[] = [];
  theatreLifePoses(map, hh(7), (p) => none.push(p));
  theatreLifePoses(map, -1, (p) => none.push(p));
  for (const city of ["rome", "athens"] as const) theatreLifePoses(cityMap(city), hh(11), (p) => none.push(p));
  assert.equal(none.length, 0, "empty off hours, and nothing in Rome or Athens");
});

test("the Odeon stays roofed at every hour", () => {
  assert.equal(VENUES.odeon.roofed, true);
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
