// Guards for the Amphitheatre's people: they follow the clock, sit on the drawn seats with their feet on the drawn
// treads, come and go through drawn openings on drawn floor, and say on screen what is attested and what is inferred.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { periodCrowdOutfit } from "@noopolis/model";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y, PEOPLE_SCALE } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import { AMPHITHEATRE_STAIRS, bayAngles } from "./pompeii-amphitheatre-plan.ts";
import { amphitheatreSeats } from "./pompeii-amphitheatre-seats.ts";
import { wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { LONGEST_WALK_MIN } from "./pompeii-amphitheatre-life.ts";
import { AMPHITHEATRE_PLAN as P, amphitheatreFrame, drawAmphitheatre } from "./pompeii-landmark-amphitheatre.ts";
import { AMPHITHEATRE_RECORDS } from "./pompeii-amphitheatre-records.ts";
import { theatreNotes } from "./pompeii-theatre-notes.ts";
import { venueLifePoses } from "./pompeii-theatre-life.ts";
import { alongWay, bodyOf, wayMinutes } from "./pompeii-venue-crowd.ts";
import { AMPHITHEATRE, VENUE_SCHEDULE, entryLine, venueBuilding } from "./pompeii-venue-schedule.ts";
import { stoneOf } from "./pompeii-venue-solids-test-support.ts";
import type { NightPose } from "./red-window-figures.ts";
import { robotSeatHeight } from "../../../shared/layout/index.ts";

const map = cityMap("pompeii"), b = venueBuilding(map, AMPHITHEATRE)!, f = amphitheatreFrame(map, b);
const drawn = citySolids();
drawAmphitheatre(drawn, map, b);
const stone = stoneOf(drawn.faces), seats = amphitheatreSeats(map, b);
const hh = (h: number, m = 0): number => h * 60 + m;
const people = (minute: number): NightPose[] => {
  const out: NightPose[] = [];
  venueLifePoses(map, minute, (p) => { if (p["venue"] === AMPHITHEATRE) out.push(p); });
  return out;
};
const seated = (minute: number): number => people(minute).filter((p) => p.posture === "seated").length;
const uv = ([x = 0, , z = 0]: readonly number[]): readonly [number, number] => [((x - f.cx) * f.ux + (z - f.cz) * f.uz) * M, ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * M];

test("the number of people follows the clock: empty, filling, full, emptying, empty", () => {
  for (const minute of [hh(3), hh(10), hh(13), hh(18, 10), hh(22)]) assert.equal(people(minute).length, 0, `nobody at ${minute}`);
  const counts = [hh(13, 25), hh(13, 45), hh(14, 5), hh(14, 24), hh(15)].map(seated);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i]! > counts[i - 1]!, `fills up: ${counts.join(", ")}`);
  assert.equal(counts.at(-1), seats.length);
  assert.ok(seats.length > 1200 && seats.length < 2600, `a sample of the crowd, ${seats.length} people`);
  const leaving = [hh(16, 59), hh(17, 10), hh(17, 30), hh(17, 50)].map(seated);
  for (let i = 1; i < leaving.length; i++) assert.ok(leaving[i]! < leaving[i - 1]!, `empties: ${leaving.join(", ")}`);
  assert.equal(leaving.at(-1), 0);
});

test("gladiators are on the sand only in the procession and the games, two and two, and never inside each other", () => {
  const fighters = (minute: number): NightPose[] => people(minute).filter((p) => p.id.includes("gladiator"));
  assert.equal(fighters(hh(14)).length, 0);
  assert.ok(fighters(hh(14, 28)).length >= 12, "the procession");
  assert.equal(fighters(hh(17, 5)).length, 0);
  for (let minute = hh(14, 32); minute < hh(16, 55); minute += 0.7) {
    const now = fighters(minute), spots = people(minute).filter((p) => p.posture !== "seated").map((p) => uv(p.at));
    assert.equal(now.length % 2, 0, `in pairs at ${minute}`);
    for (const p of now) assert.match(periodCrowdOutfit(p.id), /^gladiator-/);
    for (const [i, p] of spots.entries()) for (const q of spots.slice(i + 1)) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.55, `two people in one place at ${minute.toFixed(1)}`);
    for (const p of now) {
      const [u, v] = uv(p.at);
      assert.ok((u / (P.arenaMajorM / 2 - 0.6)) ** 2 + (v / (P.arenaMinorM / 2 - 0.6)) ** 2 < 1 || (u < -30 && Math.abs(v) < 1.6), `on the sand or in the north entrance (${u.toFixed(1)}, ${v.toFixed(1)})`);
    }
  }
});

test("every spectator sits on stone with feet on the tread below: none floats, none is inside stone", () => {
  let floating = 0, buried = 0, feet = 0;
  for (const s of seats) {
    const [x, y, z] = s.at, body = stone.heights(x, z);
    if (!body.some((h) => Math.abs(h - y) < 0.004)) floating++;
    if (body.some((h) => h > y + 0.01 && h < y + 0.9 / M)) buried++;
    const reach = 0.42 / M, tread = stone.heights(x + Math.cos(s.heading) * reach, z + Math.sin(s.heading) * reach);
    if (!tread.some((h) => Math.abs(h - (y - s.step!)) < 0.006)) feet++;
  }
  assert.deepEqual({ floating, buried, feet }, { floating: 0, buried: 0, feet: 0 });
  const pose = people(hh(15)).find((p) => p.posture === "seated")!, seat = seats.find((s) => s.id === pose.id)!;
  assert.ok(Math.abs(pose.at[1]! + robotSeatHeight * PEOPLE_SCALE - seat.at[1]) < 1e-9, "the hips rest on the seat");
  const spots = new Set(seats.map((s) => s.at.map((n) => n.toFixed(2)).join()));
  assert.equal(spots.size, seats.length, "one person to a place");
});

test("officials sit lowest and women highest", () => {
  const wears = (zone: string): Set<string> => new Set(seats.filter((s) => s.zone === zone).map((s) => periodCrowdOutfit(s.id)));
  assert.deepEqual([...wears("ima")].sort(), ["toga", "tunica-citizen"]);
  assert.ok([...wears("women")].every((o) => ["tunica-femina", "stola-palla"].includes(o)));
  for (const s of seats) assert.equal(bodyOf(s.id), s.zone === "women" ? "woman" : "man", s.id);
  for (const p of [...people(hh(14, 28)), ...people(hh(15))]) if (/gladiator|umpire|horn/.test(p.id)) assert.equal(bodyOf(p.id), "man", p.id);
  assert.ok(Math.min(...seats.filter((s) => s.zone === "women").map((s) => s.at[1])) > Math.max(...seats.filter((s) => s.zone === "media").map((s) => s.at[1])));
});

test("nobody sits with their knees in a fire basket on the arena wall", () => {
  const baskets = Array.from({ length: P.bays }, (_, i) => i).filter((i) => i % 6 === 3).map((i) => f.ringAt(0.43, bayAngles(i)[1]));
  for (const s of seats) for (const reach of [0, 0.3, 0.6]) {
    const x = s.at[0] + Math.cos(s.heading) * reach / M, z = s.at[2] + Math.sin(s.heading) * reach / M;
    for (const [bx, bz] of baskets) assert.ok(Math.hypot(x - bx, z - bz) * M > 0.5, `${s.id} in a basket`);
  }
});

test("everybody walks in on drawn floor, through drawn openings, with room for the head", () => {
  const faults: string[] = [], tall = 1.7 / M;
  for (const s of seats.filter((_, i) => i % 4 === 0)) {
    const way = wayToSeat(map, b, s);
    assert.ok(wayMinutes(way) < LONGEST_WALK_MIN, `${s.id} walks ${wayMinutes(way).toFixed(1)} minutes`);
    let before: readonly number[] | undefined;
    for (let d = 0; d <= way.length; d += 0.12) {
      const p = alongWay(way, d);
      if (!p) { before = undefined; continue; }
      const [x, y, z] = p.at, [u, v] = uv(p.at), where = `${s.tier}.${s.row}.${s.bay} at (${u.toFixed(1)}, ${v.toFixed(1)})`;
      const inside = (u / 66.5) ** 2 + (v / 51) ** 2 < 1, over = stone.heights(x, z);
      // Bays are drawn with straight edges, which leaves joints a hand wide: a foot is longer than that.
      const sole = [-0.05, 0, 0.05].flatMap((r) => stone.heights(x + Math.cos(p.heading) * r, z + Math.sin(p.heading) * r));
      if (inside && !sole.some((h) => Math.abs(h - y) < 0.09)) faults.push("no floor " + where);
      if (over.some((h) => h > y + 0.2 && h < y + tall)) faults.push("head " + where);
      // The last step through a corridor door goes into its dark: nobody is drawn beyond it.
      const atDoor = Math.abs(Math.abs(u) - 45.2) < 0.6 && Math.abs(v) > 1.6;
      if (before && !atDoor && stone.crossed([before[0]!, before[1]! + 0.45, before[2]!], [x, y + 0.45, z])) faults.push("wall " + where);
      before = p.at;
    }
  }
  assert.deepEqual([...new Set(faults)].slice(0, 25), [], `${faults.length} faults`);
});

test("people outside walk on the ground that is drawn, not a hand over it", () => {
  let earth = 0, paths = 0;
  for (const s of seats.filter((_, i) => i % 9 === 0)) for (const [x, y, z] of wayToSeat(map, b, s).legs[0]!.points) {
    const [u, v] = uv([x, y, z]);
    if (AMPHITHEATRE_STAIRS.some((st) => Math.hypot(u - st.footUV[0], v - st.footUV[1]) < 1.5)) break;
    if ((u / 74) ** 2 + (v / 53) ** 2 < 1 || (u > 40 && v < 46)) continue;
    const over = (y - GROUND_Y - map.groundOffset(x, z)) * M, onPath = map.ways.some((w) => w.points.some((p, i) => i > 0 && projectOnSegment([x, z], w.points[i - 1]!, p).distance <= wayHalfWidth(w)));
    if (onPath) { paths++; assert.ok(over > 0.05 && over < 0.32, `on a path ${over.toFixed(2)}`); } else { earth++; assert.ok(over >= 0 && over < 0.11, `on the earth ${over.toFixed(2)} m up at ${u.toFixed(0)}, ${v.toFixed(0)}`); }
  }
  assert.ok(earth > 200 && paths > 100, `${earth} on earth, ${paths} on paths`);
});

test("arrivals reach their seat as it fills, and come by every entrance", () => {
  const walkers = [hh(13, 40), hh(13, 50), hh(14), hh(14, 10)].flatMap((m) => people(m).filter((p) => p.moving)).map((p) => uv(p.at));
  assert.ok(walkers.length > 60, `${walkers.length} on their way`);
  assert.ok(walkers.some(([u, v]) => u < -50 && Math.abs(v) < 3), "through the north entrance");
  assert.ok(walkers.some(([u, v]) => u > 45 && v > 5 && v < 36), "through the south entrance");
  assert.ok(walkers.filter(([, v]) => v > 51).length > 0, "up the outside stairs");
  const seatIds = new Set(people(hh(14)).filter((p) => p.posture === "seated").map((p) => p.id));
  assert.equal(people(hh(14)).filter((p) => p.moving && seatIds.has(p.id)).length, 0, "nobody walks and sits at once");
});

test("the hours are inferred and say so", () => {
  const entries = VENUE_SCHEDULE.filter((e) => e.venue === AMPHITHEATRE);
  assert.equal(entries.length, 4);
  for (const e of entries) { assert.equal(e.basis, "inferred"); assert.match(e.source, /^inferred: /); assert.match(entryLine(e), /inferred/); }
  const notes = theatreNotes(AMPHITHEATRE, undefined, AMPHITHEATRE_RECORDS);
  assert.equal(notes.filter((n) => n.startsWith("Venue hours: ") && n.endsWith("(inferred)")).length, 4);
  assert.ok(notes.some((n) => /Spectators \(inferred\)/.test(n)) && notes.some((n) => /not modelled/.test(n)));
});
