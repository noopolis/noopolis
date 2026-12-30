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
import { DRIVABLE_WAYS, SIDEWALK_WIDTH, wayHalfWidth } from "./city-map-way-width.ts";
import { drawnPoints, isCarriageway } from "./city-way-drawn.ts";
import { AMPHITHEATRE_STAIRS, bayAngles } from "./pompeii-amphitheatre-plan.ts";
import { amphitheatreSeats, PLACE_M, spectatorId, type AmphitheatreSeat } from "./pompeii-amphitheatre-seats.ts";
import { LONGEST_WALK_MIN, spectatorsAt, type Spectator } from "./pompeii-amphitheatre-stands.ts";
import { MAST, drawAmphitheatreVelarium } from "./pompeii-amphitheatre-velarium.ts";
import { OUTSIDE_HOURS } from "./pompeii-amphitheatre-outside.ts";
import { openingOf, wayToSeat } from "./pompeii-amphitheatre-ways-in.ts";
import { AMPHITHEATRE_PLAN as P, amphitheatreFrame, drawAmphitheatre } from "./pompeii-landmark-amphitheatre.ts";
import { AMPHITHEATRE_RECORDS } from "./pompeii-amphitheatre-records.ts";
import { theatreNotes } from "./pompeii-theatre-notes.ts";
import { venueLifePoses } from "./pompeii-theatre-life.ts";
import { alongWay, bodyOf, movingPose, wayMinutes } from "./pompeii-venue-crowd.ts";
import { AMPHITHEATRE, VENUE_SCHEDULE, entryLine, venueBuilding, venueState } from "./pompeii-venue-schedule.ts";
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
const crowd = (minute: number): (Spectator & { seat: AmphitheatreSeat })[] => {
  const out: (Spectator & { seat: AmphitheatreSeat })[] = [];
  spectatorsAt(map, b, minute, (p, seat) => out.push({ ...p, seat }));
  return out;
};
const walks = (p: Spectator): boolean => p.stride !== undefined;
/** In their place, sitting or on their feet. */
const inPlace = (minute: number): number => crowd(minute).filter((p) => !walks(p) && !p.sells).length;
const uv = ([x = 0, , z = 0]: readonly number[]): readonly [number, number] => [((x - f.cx) * f.ux + (z - f.cz) * f.uz) * M, ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * M];

test("the number of people follows the clock: empty, filling, full, emptying, empty", () => {
  for (const minute of [hh(3), hh(10), hh(13), hh(18, 10), hh(22)]) assert.equal(people(minute).length + crowd(minute).length, 0, `nobody at ${minute}`);
  const counts = [hh(13, 25), hh(13, 45), hh(14, 5), hh(14, 24), hh(15)].map(inPlace);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i]! > counts[i - 1]!, `fills up: ${counts.join(", ")}`);
  assert.equal(counts.at(-1), seats.length);
  assert.ok(counts[1]! > seats.length * 0.2 && counts[1]! < seats.length * 0.7, `about half empty half an hour before: ${counts[1]}`);
  const leaving = [hh(16, 59), hh(17, 10), hh(17, 30), hh(17, 50), hh(17, 57)].map(inPlace);
  for (let i = 1; i < leaving.length; i++) assert.ok(leaving[i]! < leaving[i - 1]!, `empties: ${leaving.join(", ")}`);
  assert.equal(leaving.at(-1), 0);
});

test("on a day of games seven to nine places in ten are taken, some of them by people on their feet", () => {
  // Every place there is: the length of each row of the bowl, at one place to PLACE_M, aisles and gates and all.
  let places = 0;
  for (const tier of P.tiers) for (let row = 0; row < tier.rows; row++) {
    const r = tier.rStartM + row * tier.rowDepthM, a = P.arenaMajorM / 2 + r, c = P.arenaMinorM / 2 + r;
    places += (Math.PI * (3 * (a + c) - Math.sqrt((3 * a + c) * (a + 3 * c)))) / PLACE_M;
  }
  const share = seats.length / places;
  assert.ok(share > 0.7 && share < 0.9, `${seats.length} of ${places.toFixed(0)} places, ${share.toFixed(2)}`);
  const during = crowd(hh(15)), up = during.filter((p) => p.activity === "cheer" || p.activity === "applaud");
  assert.ok(up.length > 80 && up.length < seats.length / 10, `${up.length} on their feet`);
  const end = crowd(hh(14, 30) + 13).filter((p) => p.activity === "cheer" || p.activity === "applaud");
  assert.ok(end.length > up.length * 4, `${end.length} stand up as a fight ends`);
  const sellers = during.filter((p) => p.sells);
  assert.ok(sellers.length > 25, `${sellers.length} sellers on the aisles`);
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
  const { seat, ...person } = crowd(hh(15)).find((p) => p.posture === "seated")!, pose = movingPose({ ...person, id: spectatorId(seat) });
  assert.ok(Math.abs(pose.at[1]! + robotSeatHeight * PEOPLE_SCALE - seat.at[1]) < 1e-9, "the hips rest on the seat");
  const spots = new Set(seats.map((s) => s.at.map((n) => n.toFixed(2)).join()));
  assert.equal(spots.size, seats.length, "one person to a place");
});

test("officials sit lowest and women highest", () => {
  const some = seats.filter((_, i) => i % 5 === 0), wears = (...roles: string[]): Set<string> => new Set(some.filter((s) => roles.includes(s.role)).map((s) => periodCrowdOutfit(spectatorId(s))));
  assert.deepEqual([...wears("rank", "freeborn")].sort(), ["toga", "tunica-citizen"]);
  assert.ok(seats.every((s) => (s.tier === "ima") === ["rank", "freeborn"].includes(s.role)));
  assert.ok([...wears("women")].every((o) => ["tunica-femina", "stola-palla"].includes(o)));
  for (const s of some) assert.equal(bodyOf(spectatorId(s)), s.role === "women" ? "woman" : "man", s.base);
  for (const p of [...people(hh(14, 28)), ...people(hh(15))]) if (/gladiator|umpire|horn/.test(p.id)) assert.equal(bodyOf(p.id), "man", p.id);
  const heights = (role: string): number[] => seats.filter((s) => s.role === role).map((s) => s.at[1]);
  assert.ok(Math.min(...heights("women")) > Math.max(...heights("media")));
});

test("nobody sits with their knees in a fire basket on the arena wall", () => {
  const baskets = Array.from({ length: P.bays }, (_, i) => i).filter((i) => i % 6 === 3).map((i) => f.ringAt(0.43, bayAngles(i)[1]));
  for (const s of seats) for (const reach of [0, 0.3, 0.6]) {
    const x = s.at[0] + Math.cos(s.heading) * reach / M, z = s.at[2] + Math.sin(s.heading) * reach / M;
    for (const [bx, bz] of baskets) assert.ok(Math.hypot(x - bx, z - bz) * M > 0.5, `${s.base} in a basket`);
  }
});

test("everybody walks in on drawn floor, through drawn openings, with room for the head", () => {
  const faults: string[] = [], tall = 1.7 / M;
  for (const s of seats.filter((_, i) => i % 16 === 0)) {
    const way = wayToSeat(map, b, s);
    assert.ok(wayMinutes(way) < LONGEST_WALK_MIN, `${s.base} walks ${wayMinutes(way).toFixed(1)} minutes`);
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
  let earth = 0, paths = 0, pavements = 0;
  const deg = new Map<string, number>(), nk = (p: readonly [number, number]): string => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  for (const w of map.ways) for (const p of w.points) deg.set(nk(p), (deg.get(nk(p)) ?? 0) + 1);
  for (const s of seats.filter((_, i) => i % 40 === 0)) for (const [x, y, z] of wayToSeat(map, b, s).legs[0]!.points) {
    const [u, v] = uv([x, y, z]);
    if (AMPHITHEATRE_STAIRS.some((st) => Math.hypot(u - st.footUV[0], v - st.footUV[1]) < 1.5)) break;
    if ((u / 74) ** 2 + (v / 53) ** 2 < 1 || (u > 40 && v < 46)) continue;
    const over = (y - GROUND_Y - map.groundOffset(x, z)) * M, within = (more: number, drivable = false): boolean => map.ways.some((w) => {
      if (drivable && !DRIVABLE_WAYS.has(w.kind)) return false;
      const pts = isCarriageway(w) ? drawnPoints(map.ways, w) : w.points;
      return pts.some((p, i) => {
        if (i === 0) return false;
        const a = pts[i - 1]!, proj = projectOnSegment([x, z], a, p);
        if (proj.distance > wayHalfWidth(w) + more) return false;
        const cap = (i === 1 && proj.t === 0 && (deg.get(nk(a)) ?? 0) <= 1) || (i === pts.length - 1 && proj.t === 1 && (deg.get(nk(p)) ?? 0) <= 1);
        if (!cap) return true;
        const dx = p[0] - a[0], dz = p[1] - a[1], len = Math.hypot(dx, dz) || 1;
        const past = proj.t === 0 ? ((a[0] - x) * dx + (a[1] - z) * dz) / len : ((x - p[0]) * dx + (z - p[1]) * dz) / len;
        return past <= 0.15;
      });
    });
    const onPath = within(0), beside = over > 0.32 && within(SIDEWALK_WIDTH, true);
    if (beside) { pavements++; assert.ok(over > 0.35 && over < 0.5, `on a street's raised pavement ${over.toFixed(2)}`); } else if (onPath) { paths++; assert.ok(over > 0.05 && over < 0.32, `on a path ${over.toFixed(2)}`); } else { earth++; assert.ok(over >= 0 && over < 0.11, `on the earth ${over.toFixed(2)} m up at ${u.toFixed(0)}, ${v.toFixed(0)}`); }
  }
  assert.ok(earth > 200 && paths > 100 && pavements > 20, `${earth} on earth, ${paths} on paths, ${pavements} on pavements`);
});

test("nobody is seen through for longer than a third of a second", () => {
  const faint = (minute: number): Set<string> => new Set(people(minute).filter((p) => Number(p.alpha ?? 1) < 1).map((p) => p.id)
    .concat(crowd(minute).filter((p) => (p.alpha ?? 1) < 1).map((p) => p.seat.base)));
  for (const minute of [OUTSIDE_HOURS.from + 0.001, hh(13, 40), hh(14, 24), hh(15), hh(17, 3), hh(17, 9)]) {
    const before = faint(minute), after = faint(minute + 0.3 / 60);
    assert.deepEqual([...before].filter((id) => after.has(id)), [], `at ${minute}`);
  }
});

test("some hundred people stream out in the first minutes, by every entrance and flight of stairs, none inside another", () => {
  const openings = new Set(seats.map(openingOf));
  assert.ok(openings.size >= 8, [...openings].join(", "));
  for (const minute of [hh(17, 1), hh(17, 2), hh(17, 4)]) {
    const walkers = crowd(minute).filter(walks);
    assert.ok(walkers.length > 200, `${walkers.length} on their way out at ${minute}`);
    assert.deepEqual(new Set(walkers.map((p) => openingOf(p.seat))), openings);
  }
  const out = [hh(17, 3), hh(17, 6)].flatMap((m) => crowd(m).filter(walks)).map((p) => uv(p.at));
  assert.ok(out.some(([u, v]) => u < -50 && Math.abs(v) < 3), "through the north entrance");
  assert.ok(out.some(([u, v]) => u > 45 && v > 5 && v < 36), "through the south entrance");
  assert.ok(out.filter(([, v]) => v > 51).length > 5, "down the outside stairs");
  let near: string[] = [];
  for (let minute = hh(13, 16); minute < hh(18); minute += minute < hh(14, 40) || minute > hh(16, 55) ? 2.63 : 13.7) near = near.concat(collisions(minute));
  assert.deepEqual(near.slice(0, 8), [], `${near.length} pairs`);
});

/** Pairs closer than two bodies need: a walker to a walker, or to someone in their place. */
function collisions(minute: number): string[] {
  const all = crowd(minute), cells = new Map<string, typeof all>(), out: string[] = [], cell = (x: number, z: number): string => `${Math.floor(x * M)},${Math.floor(z * M)}`;
  for (const p of all) { const key = cell(p.at[0], p.at[2]), list = cells.get(key); if (list) list.push(p); else cells.set(key, [p]); }
  for (const p of all) if (walks(p) || p.sells) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const q of cells.get(cell(p.at[0] + i / M, p.at[2] + j / M)) ?? []) {
    const d = Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) * M;
    if (q.index !== p.index && Math.abs(q.at[1] - p.at[1]) * M < 1 && d < (walks(q) || q.sells ? 0.4 : 0.28)) out.push(`${p.seat.base} and ${q.seat.base} ${d.toFixed(2)} m apart at ${minute.toFixed(1)}`);
  }
  return out;
}

test("in the games sails hang from the masts over the sunny side, over every head", () => {
  const awning = citySolids(), furled = citySolids();
  drawAmphitheatreVelarium(awning, f, "deployed");
  drawAmphitheatreVelarium(furled, f, "furled");
  const points = awning.faces.flatMap((face) => face.points).map(([x = 0, y = 0, z = 0]) => [x * M, y * M, z * M] as const);
  const cloth = awning.faces.filter((face) => face.paint.rgb.every((v) => v > 0.6)).flatMap((face) => face.points);
  assert.ok(cloth.length > 500 && cloth.reduce((n, p) => n + p[2]!, 0) / cloth.length > 10 / M, "over the south");
  const top = Math.max(...seats.map((s) => s.at[1])), low = Math.min(...points.map((p) => p[1]));
  assert.ok(low > (top - f.arenaY) * M + 1.9, `the lowest rope hangs ${(low - (top - f.arenaY) * M).toFixed(1)} m over the highest seat`);
  const masts = drawn.faces.flatMap((face) => face.points).map((p) => p[1]!), mast = (Math.max(...masts) - f.arenaY) * M;
  assert.ok(Math.abs(MAST.topM - mast) < 0.4, `hung at ${MAST.topM} m, masts end at ${mast.toFixed(2)} m`);
  assert.equal(venueState(AMPHITHEATRE, { minute: hh(15), warm: true }).velarium, "deployed");
  assert.equal(venueState(AMPHITHEATRE, { minute: hh(11), warm: true }).velarium, "furled");
  assert.ok(furled.faces.length < awning.faces.length / 4);
});

test("the hours are inferred and say so", () => {
  const entries = VENUE_SCHEDULE.filter((e) => e.venue === AMPHITHEATRE);
  assert.equal(entries.length, 4);
  for (const e of entries) { assert.equal(e.basis, "inferred"); assert.match(e.source, /^inferred: /); assert.match(entryLine(e), /inferred/); }
  const notes = theatreNotes(AMPHITHEATRE, undefined, AMPHITHEATRE_RECORDS);
  assert.equal(notes.filter((n) => n.startsWith("Venue hours: ") && n.endsWith("(inferred)")).length, 4);
  assert.ok(notes.some((n) => /Spectators \(inferred\)/.test(n)) && notes.some((n) => /Awning \(inferred form\)/.test(n)));
});
