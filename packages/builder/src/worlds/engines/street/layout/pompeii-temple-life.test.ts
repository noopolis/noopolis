// Guards for the people of the four sanctuaries: the clock sets who is there, priests stand at the altar only during a
// rite, everybody stands on drawn floor clear of stone and of each other, and the data says what is attested.
import assert from "node:assert/strict";
import { test } from "vitest";
import { periodCrowdOutfit } from "@noopolis/model";
import { citySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { drawTempleOfIsis, isisCutawayFixtures } from "./pompeii-landmark-isis.ts";
import { drawTempleOfVenus } from "./pompeii-landmark-district.ts";
import { drawTempleOfApollo, drawTempleOfJupiter } from "./pompeii-landmark-forum.ts";
import { venusPlan } from "./pompeii-sacred-district-interiors.ts";
import { apolloPlan, jupiterPlan } from "./pompeii-sacred-forum-interiors.ts";
import { streetLevel } from "./pompeii-street-level.ts";
import { templeFigures } from "./pompeii-temple-life.ts";
import { TEMPLE_RECORDS, templeNotes } from "./pompeii-temple-records.ts";
import { TEMPLE_SITES } from "./pompeii-temple-sites.ts";
import { venueLifePoses } from "./pompeii-theatre-life.ts";
import { alongWay, bodyOf } from "./pompeii-venue-crowd.ts";
import { APOLLO, CAPITOLIUM, ISIS_TEMPLE, VENUS, VENUE_SCHEDULE, entryLine, venueBuilding, venueState, type VenueId } from "./pompeii-venue-schedule.ts";
import { stoneOf } from "./pompeii-venue-solids-test-support.ts";
import type { NightPose } from "./red-window-figures.ts";

const map = cityMap("pompeii"), hh = (h: number, m = 0): number => h * 60 + m;
const TEMPLES: readonly VenueId[] = [APOLLO, CAPITOLIUM, ISIS_TEMPLE, VENUS];
const buildingOf = (venue: VenueId) => venueBuilding(map, venue)!;
const people = (venue: VenueId, minute: number): NightPose[] => {
  const out: NightPose[] = [];
  venueLifePoses(map, minute, (p) => { if (p["venue"] === venue) out.push(p); });
  return out;
};
const role = (list: readonly NightPose[], name: string): NightPose[] => list.filter((p) => p.id.includes(`.${name}.`));
const drawn = (venue: VenueId) => {
  const m = citySolids(), b = buildingOf(venue);
  ({ [APOLLO]: drawTempleOfApollo, [CAPITOLIUM]: drawTempleOfJupiter, [ISIS_TEMPLE]: drawTempleOfIsis, [VENUS]: drawTempleOfVenus })[venue]!(m, map, b);
  return stoneOf(m.faces, 0.5);
};
const opened = (venue: VenueId): FloorFixtures[] => {
  const b = buildingOf(venue), frame = { x: 0, z: 0, yaw: 0, rings: b.rings, levels: [0], layout: { scale: 0 } } as unknown as PlaceFrame;
  if (venue === ISIS_TEMPLE) return isisCutawayFixtures(frame);
  return ({ [APOLLO]: apolloPlan, [CAPITOLIUM]: jupiterPlan, [VENUS]: venusPlan })[venue]!(map, b, [[]]).fixtures!(frame);
};

test("each rite fills and empties by the clock, with priests at the altar only then", () => {
  for (const [venue, before, half, full, late, after, least] of [
    [APOLLO, hh(6, 45), hh(7, 5), hh(7, 40), hh(8, 12), hh(23), 35], [CAPITOLIUM, hh(7, 45), hh(8), hh(8, 25), hh(8, 52), hh(9, 5), 20],
    [ISIS_TEMPLE, hh(5, 20), hh(5, 45), hh(6, 30), hh(7, 28), hh(23), 26], [VENUS, hh(7, 50), hh(10, 2), hh(10, 30), hh(11, 2), hh(23), 35],
  ] as const) {
    const standing = (minute: number): number => people(venue, minute).filter((p) => !p.moving).length;
    assert.equal(people(venue, before).length, 0, `${venue} before`);
    assert.equal(people(venue, after).length, 0, `${venue} after`);
    assert.ok(standing(full) >= least, `${venue}: ${standing(full)} people`);
    for (const minute of [half, late]) assert.ok(standing(minute) > 0 && standing(minute) < standing(full), `${venue} at ${minute}: ${standing(minute)}`);
    // One walk takes less than a minute, so a walker is looked for over ten minutes round the hour, not in one instant.
    for (const minute of [half, late]) assert.ok(Array.from({ length: 41 }, (_, i) => people(venue, minute - 5 + i / 4)).some((now) => now.some((p) => p.moving)), `${venue} at ${minute}: people walk in and out`);
    assert.ok(role(people(venue, full), "priest").length >= 1);
    for (let minute = 0; minute < 1440; minute += 9) if (!venueState(venue, { minute, warm: true }).fill) assert.equal(role(people(venue, minute), "priest").length + role(people(venue, minute), "worshipper").length, 0, `${venue} at ${minute}`);
  }
});

test("two services a day at Isis with priests in linen, a priestess at Venus, a few visitors in between", () => {
  const priests = role(people(ISIS_TEMPLE, hh(14, 20)), "priest");
  assert.equal(priests.length, 4);
  for (const p of priests) assert.equal(periodCrowdOutfit(p.id), "sacerdos-linen");
  assert.ok(role(people(ISIS_TEMPLE, hh(6, 40)), "worshipper").length === role(people(ISIS_TEMPLE, hh(14, 20)), "worshipper").length);
  assert.deepEqual(role(people(VENUS, hh(10, 30)), "priest").map((p) => bodyOf(p.id)), ["woman"]);
  for (const venue of [APOLLO, ISIS_TEMPLE, VENUS]) {
    const counts = Array.from({ length: 20 }, (_, i) => people(venue, hh(12) + i * 4).length);
    assert.ok(Math.max(...counts) >= 2 && Math.max(...counts) <= 6, `${venue}: ${counts.join(" ")}`);
  }
});

test("everybody stands and walks on what is drawn, clear of stone and of each other", () => {
  const faults: string[] = [];
  for (const site of TEMPLE_SITES) {
    const b = buildingOf(site.venue), stone = drawn(site.venue), ground = (x: number, z: number): number[] => { const h = stone.heights(x, z); return h.length ? h : [streetLevel(map, x, z)]; };
    const cut = stoneOf(opened(site.venue).flatMap((f) => [...f.faces]), 0.5), list = templeFigures(site, map, b);
    for (const f of list) {
      const [x, y, z] = f.at;
      if (!ground(x, z).some((h) => Math.abs(h - y) * M < 0.06)) faults.push(`${f.id} floats: ${ground(x, z).map((h) => ((h - y) * M).toFixed(2)).join(" ")}`);
      for (const [dx, dz] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]] as const) {
        if (ground(x + dx / M, z + dz / M).some((h) => (h - y) * M > 0.12 && (h - y) * M < 1.7)) faults.push(`${f.id} in stone`);
        if (cut.heights(x + dx / M, z + dz / M).some((h) => (h - y) * M > 0.3 && (h - y) * M < 1.7)) faults.push(`${f.id} in the opened building's stone`);
      }
      for (const g of list) if (g !== f && g.zone !== "visitor" && f.zone !== "visitor" && Math.hypot(g.at[0] - x, g.at[2] - z) * M < 0.5) faults.push(`${f.id} on ${g.id}`);
      if (f.way) for (let d = 0; d <= f.way.length; d += 0.1) {
        const p = alongWay(f.way, d)!.at, over = ground(p[0], p[2]);
        // A foot is 0.3 m long: a joint between pavement and doorstep narrower than that is stepped across.
        const near = [d - 0.06, d, d + 0.06].flatMap((e) => { const q = alongWay(f.way!, Math.min(f.way!.length, Math.max(0, e)))!.at; return ground(q[0], q[2]); });
        if (!near.some((h) => Math.abs(h - p[1]) * M < 0.2)) faults.push(`${f.id} walks ${Math.min(...near.map((h) => Math.abs(h - p[1]) * M)).toFixed(2)} m off the floor`);
        if (over.some((h) => (h - p[1]) * M > 0.25 && (h - p[1]) * M < 1.7)) faults.push(`${f.id} walks through stone at ${(d * M).toFixed(1)} of ${(f.way.length * M).toFixed(1)} m`);
      }
    }
    for (let minute = 300; minute < 1080; minute += 0.9) {
      const now = people(site.venue, minute);
      now.forEach((p, i) => { for (const q of now.slice(i + 1)) if (Math.hypot(p.at[0]! - q.at[0]!, p.at[2]! - q.at[2]!) * M < 0.35) faults.push(`${p.id} meets ${q.id}`); });
    }
  }
  assert.deepEqual([...new Set(faults)].slice(0, 40), [], `${new Set(faults).size} faults`);
});

test("each entry says attested with its source or inferred, and the opened temple shows it", () => {
  for (const venue of TEMPLES) {
    const labels = opened(venue).flatMap((f) => f.labels.map((l) => l.name)), entries = VENUE_SCHEDULE.filter((e) => e.venue === venue);
    assert.ok(entries.length >= 4);
    for (const e of entries) {
      if (e.basis === "attested") assert.match(e.source, /Mau 1899/); else assert.match(e.source, /^inferred/);
      assert.ok(labels.includes(`Venue hours: ${entryLine(e)}`), e.id);
    }
    for (const r of TEMPLE_RECORDS[venue]!) assert.ok(labels.includes(r.label), r.label);
    assert.deepEqual(templeNotes(venue).filter((n) => !labels.includes(n)), []);
  }
  assert.ok(VENUE_SCHEDULE.some((e) => e.venue === ISIS_TEMPLE && e.type === "afternoon-service" && e.basis === "attested"));
});

test("a priest wears the toga, a priestess the stola, and no man in the court wears a woman's dress", () => {
  for (const venue of TEMPLES) for (const f of templeFigures(TEMPLE_SITES.find((site) => site.venue === venue)!, map, buildingOf(venue))) {
    const outfit = periodCrowdOutfit(f.id), womans = outfit === "stola-palla" || outfit === "tunica-femina";
    if (f.zone === "priest") assert.equal(outfit, venue === ISIS_TEMPLE ? "sacerdos-linen" : bodyOf(f.id) === "man" ? "toga" : "stola-palla", f.id);
    if (womans) assert.equal(bodyOf(f.id), "woman", `${f.id} in ${outfit}`);
  }
});
