// Guards for the people of the three great baths: the clock sets who is there, women and men keep their own hours and
// rooms, seats and ways are real, nobody undressed, and people under a roof are drawn only while the building is open.
import assert from "node:assert/strict";
import { test } from "vitest";
import { periodCrowdOutfit } from "@noopolis/model";
import { citySolids, inFootprint, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ringOf } from "./pompeii-bath-hall-kit.ts";
import { FORUM_SUITES, OPENED_LIFT, STABIAN_SUITES, bathFloor } from "./pompeii-bath-life.ts";
import { BATH_RECORDS, bathNotes } from "./pompeii-bath-records.ts";
import { STABIAN_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { placeAt, tourStops, tourWays, type BathTour } from "./pompeii-bath-tour.ts";
import { centralBathsCutaway, drawCentralBathsUnfinished } from "./pompeii-central-baths.ts";
import { forumBathCutaway } from "./pompeii-forum-baths.ts";
import { stabianBathCutaway } from "./pompeii-stabian-baths.ts";
import { venueLifePoses } from "./pompeii-theatre-life.ts";
import { alongWay, bodyOf } from "./pompeii-venue-crowd.ts";
import { CENTRAL_BATHS, FORUM_BATHS, STABIAN_BATHS, VENUE_SCHEDULE, entryLine, venueBuilding, type VenueId } from "./pompeii-venue-schedule.ts";
import { stoneOf, type Stone } from "./pompeii-venue-solids-test-support.ts";
import type { NightPose } from "./red-window-figures.ts";

const map = cityMap("pompeii"), hh = (h: number, m = 0): number => h * 60 + m;
type Cut = (map: CityMap, b: MapBuilding) => (frame: PlaceFrame) => FloorFixtures[];
const flat = { x: 0, z: 0, yaw: 0, rings: [], levels: [0], layout: { scale: 0 } } as unknown as PlaceFrame;
const opened = (venue: VenueId, cut: Cut) => {
  const b = venueBuilding(map, venue)!, fixtures = cut(map, b)(flat);
  return { b, stone: stoneOf(fixtures.flatMap((f) => [...f.faces]), 0.5), labels: fixtures.flatMap((f) => f.labels.map((l) => l.name)), floor: bathFloor(map, b) };
};
const BATHS = { [STABIAN_BATHS]: opened(STABIAN_BATHS, stabianBathCutaway), [FORUM_BATHS]: opened(FORUM_BATHS, forumBathCutaway), [CENTRAL_BATHS]: opened(CENTRAL_BATHS, centralBathsCutaway) };
const people = (venue: VenueId, minute: number): NightPose[] => {
  const out: NightPose[] = [];
  venueLifePoses(map, minute, (p) => { if (p["venue"] === venue) out.push(p); });
  return out;
};
const inside = (venue: VenueId, minute: number): NightPose[] => people(venue, minute).filter((p) => p["indoors"] !== undefined);
const tops = (stone: Stone, x: number, z: number, floor: number): number[] => stone.heights(x, z).map((h) => (h - floor) * M);

test("the baths fill and empty by the clock", () => {
  for (const venue of [STABIAN_BATHS, FORUM_BATHS]) {
    for (const minute of [hh(3), hh(6, 50), hh(12, 45), hh(19, 5), hh(23)]) assert.equal(people(venue, minute).length, 0, `${venue} is shut at ${minute}`);
    const day = [hh(7, 6), hh(9), hh(13, 5), hh(16), hh(18, 55)].map((minute) => inside(venue, minute).length);
    assert.ok(day[0]! < day[1]! && day[2]! < day[3]! && day[4]! < day[3]!, `${venue}: ${day.join(", ")}`);
    assert.ok(day[1]! >= 9 && day[3]! >= 12 && day[3]! < 40, `${venue}: ${day.join(", ")}`);
    assert.equal(people(venue, hh(9)).length, day[1], "the court is empty while the women bathe in their own rooms");
    assert.ok(people(venue, hh(16)).length > day[3]!, "and has people in the afternoon");
  }
});

test("women in the morning in the women's rooms, men in the afternoon in the men's, and everyone wears a tunic or a toga", () => {
  for (const [venue, suites] of [[STABIAN_BATHS, STABIAN_SUITES], [FORUM_BATHS, FORUM_SUITES]] as const) {
    const women = suites[0]!.tour.job;
    for (const [minute, body] of [[hh(9), "woman"], [hh(11, 30), "woman"], [hh(14, 30), "man"], [hh(17), "man"]] as const) {
      const now = people(venue, minute);
      assert.ok(now.length > 8);
      for (const p of now) {
        assert.equal(bodyOf(p.id), body, `${p.id} at ${minute}`);
        assert.match(periodCrowdOutfit(p.id), /^(tunica-|toga$)/);
      }
    }
    const rooms = venue === STABIAN_BATHS ? ["12", "11", "10", "9"] : ["h", "g", "f"];
    const seated = inside(venue, hh(9)).filter((p) => p.posture === "seated");
    assert.ok(seated.length > 4);
    for (const p of seated) assert.ok(rooms.some((id) => inFootprint([p.at[0]!, p.at[2]!], [ringOf(women.spaces, id)])), `${p.id} is in a women's room`);
  }
});

test("nobody bathes at the Central Baths: builders work by day, with a rest at noon", () => {
  for (let minute = 0; minute < 1440; minute += 15) for (const p of people(CENTRAL_BATHS, minute)) {
    assert.match(p.id, /^central-baths\.(site|carrier)/);
    assert.match(periodCrowdOutfit(p.id), /^(tunica-opifex|tunica-servus|worker-cloak)$/);
  }
  assert.deepEqual([hh(6), hh(12, 30), hh(18)].map((m) => people(CENTRAL_BATHS, m).length), [0, 0, 0]);
  assert.ok(people(CENTRAL_BATHS, hh(10)).length >= 12);
});

const tours: readonly [VenueId, BathTour][] = [...STABIAN_SUITES.map((s) => [STABIAN_BATHS, s.tour] as const), ...FORUM_SUITES.map((s) => [FORUM_BATHS, s.tour] as const)].map(([v, t]) => [v, t]);
test("every bather's place is on a drawn seat or floor, and each room has a place for everyone in it", () => {
  for (const [venue, tour] of tours) for (const stop of tourStops(tour)) {
    assert.ok(stop.most <= stop.places.length, `${tour.id} ${stop.room}: ${stop.most} people, ${stop.places.length} places`);
    const { stone, floor } = BATHS[venue]!, base = floor - OPENED_LIFT - 0.03 / M;
    for (const p of stop.places) {
      const [x, z] = placeAt(tour, stop.room, p), over = tops(stone, x, z, base).filter((h) => h < 1.7);
      assert.ok(Math.abs(Math.max(...over) - p.y) < 0.05, `${tour.id} ${stop.room} ${p.u}: wants ${p.y}, stone ${over.map((h) => h.toFixed(2)).join(" ")}`);
    }
  }
});

test("nobody who sits in a bath has the back or a shoulder in the wall: it stays 3 cm clear", () => {
  // The back of a seated body lies 15 cm behind its hips, and its shoulders reach 24 cm to either side.
  const clear = (0.15 + 0.03) / M, aside = 0.24 / M, faults: string[] = [];
  for (const [venue, tour] of tours) for (const stop of tourStops(tour)) for (const p of stop.places) {
    if (p.step === undefined) continue;
    const { stone, floor } = BATHS[venue]!, [x, z] = placeAt(tour, stop.room, p), [tx, tz] = placeAt(tour, stop.room, { u: p.to[0], v: p.to[1] }), long = Math.hypot(tx - x, tz - z), dx = (tx - x) / long, dz = (tz - z) / long;
    for (const up of [0.25, 0.4, 0.55]) for (const side of [-aside, 0, aside]) {
      const y = floor - OPENED_LIFT + (p.y + up) / M;
      if (stone.crossed([x, y, z], [x - dx * clear - dz * side, y, z - dz * clear + dx * side])) faults.push(`${tour.id} ${stop.room} ${p.u}, ${p.v.toFixed(2)}`);
    }
  }
  assert.deepEqual([...new Set(faults)], []);
});

test("bathers walk on free floor and through drawn doorways", () => {
  const faults: string[] = [];
  for (const [venue, tour] of tours) {
    const { stone, floor } = BATHS[venue]!, base = floor - OPENED_LIFT - 0.03 / M;
    for (const { label, way, minutes } of tourWays(tour, floor)) {
      if (minutes > tour.walkMin) faults.push(`${label} takes ${minutes.toFixed(1)} minutes`);
      // The first and last steps are the ones off or onto a bench or a rim.
      for (let d = 0.38; d <= way.length - 0.38; d += 0.08) {
        const at = alongWay(way, d)!.at, over = tops(stone, at[0], at[2], base);
        if (!over.length) faults.push(`${label} no floor at ${at[0].toFixed(1)}, ${at[2].toFixed(1)}`);
        if (over.some((h) => h > 0.2 && h < 1.7)) faults.push(`${label} blocked at ${at[0].toFixed(1)}, ${at[2].toFixed(1)}`);
      }
    }
  }
  assert.deepEqual([...new Set(faults)].slice(0, 20), []);
});

test("nobody stands inside a wall, a post or another person", () => {
  const faults: string[] = [];
  const shell = citySolids(), site = venueBuilding(map, CENTRAL_BATHS)!;
  drawCentralBathsUnfinished(shell, map, site);
  const outside = stoneOf(shell.faces, 0.5);
  for (const venue of [STABIAN_BATHS, FORUM_BATHS, CENTRAL_BATHS]) {
    const { stone, floor } = BATHS[venue]!, base = floor - OPENED_LIFT - 0.03 / M;
    for (let minute = hh(7); minute < hh(19); minute += 3.3) {
      const now = people(venue, minute);
      now.forEach((p, i) => {
        const [x = 0, , z = 0] = p.at, where = `${p.id} at ${x.toFixed(2)}, ${z.toFixed(2)}`;
        if (p.posture !== "seated" && !p.moving) for (const [dx, dz] of [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]] as const) {
          // The swimming tank is the one place where a surface may cut the body: its water, half a metre deep.
          const swims = venue === STABIAN_BATHS && inFootprint([x, z], [ringOf(STABIAN_SPACES, "d")]);
          if (tops(stone, x + dx / M, z + dz / M, base).some((h) => h > (swims ? 0.52 : 0.2) && h < 1.7)) faults.push("in stone " + where);
          if (venue === CENTRAL_BATHS && tops(outside, x + dx / M, z + dz / M, base).some((h) => h > 0.3 && h < 1.7)) faults.push("in the shell " + where);
        }
        for (const q of now.slice(i + 1)) if (!p.moving && !q.moving && Math.hypot(x - q.at[0]!, z - q.at[2]!) * M < 0.4) faults.push(`${q.id} on ${where}`);
      });
    }
  }
  assert.deepEqual([...new Set(faults)].slice(0, 20), []);
});

test("the hours are inferred and say so in the open building", () => {
  for (const venue of [STABIAN_BATHS, FORUM_BATHS, CENTRAL_BATHS]) {
    const entries = VENUE_SCHEDULE.filter((e) => e.venue === venue), { labels } = BATHS[venue]!;
    assert.ok(entries.length >= 2);
    for (const e of entries) { assert.equal(e.basis, "inferred"); assert.match(e.source, /^inferred: /); assert.ok(labels.includes(`Venue hours: ${entryLine(e)}`), e.id); }
    for (const r of BATH_RECORDS[venue]!) assert.ok(labels.includes(r.label), r.label);
    assert.deepEqual(bathNotes(venue).filter((n) => !labels.includes(n)), []);
  }
});

test("the yard of the Central Baths is trodden earth: its colour is none the renderer lays roof tiles on", () => {
  const m = citySolids(), b = venueBuilding(map, CENTRAL_BATHS)!, tiled = ([r = 0, g = 0, b = 0]: readonly number[]): boolean => r > g * 1.12 && r > b * 1.25;
  drawCentralBathsUnfinished(m, map, b);
  const yard = [...m.faces].filter((face) => face.points.every((p) => p[1] === face.points[0]![1] && Math.abs(p[1]! - bathFloor(map, b)) < 0.1)
    && Math.hypot(face.points[0]![0]! - face.points[2]![0]!, face.points[0]![2]! - face.points[2]![2]!) * M > 5);
  assert.ok(yard.length > 0);
  for (const face of yard) assert.ok(!tiled(face.paint.rgb), face.paint.css);
});
