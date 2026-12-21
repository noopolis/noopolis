// Every kind of place puts its people where a body fits: staff and guests stand on the floor of a room, clear of the
// furniture, and whoever sits sits on a seat. Checked on a grid lot and on a real footprint, for the staff's seats and
// for every place a guest can be shown to (a venue's own guest places and the open floor where it lays out none).
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { floorInPlan } from "./city-floors.ts";
import { floorPlan } from "./city-layout.ts";
import type { MeshFace } from "./city-solids.ts";
import { footprintFloor } from "./footprint-floor.ts";
import { planFootprint } from "./footprint-plan.ts";
import { interiorMesh } from "./city-interiors.ts";
import type { CutawayPlace, PlanRoom } from "./interior-types.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { floorVisitorSpaces } from "./visitor-spaces.ts";
import type { RoomSpot } from "./visitor-spaces.ts";
import { inOneStep } from "../../core/index.ts";

const person = (id: string, role: string, child = false): Person => ({ id, name: id, role, story: "", goal: "", instructions: "",
  tools: [], teamIds: ["place"], ...(child && { householdRole: "child" }) });
const staff = [person("ana", "Baker"), person("ben", "Clerk"), person("cy", "Assistant")];
const KINDS: readonly [kind: string, use: string, members: Person[]][] = [
  ...["bakery", "cafe", "bar", "restaurant", "grocery", "market", "pharmacy", "clinic", "library", "community-centre", "gym",
    "cinema", "office"].map((use): [string, string, Person[]] => [use === "office" ? "office" : "office", use, staff]),
  ["school", "school", [person("teacher", "Teacher"), person("pupil-1", "Pupil", true), person("pupil-2", "Pupil", true)]],
  ["house", "house", [person("mum", "Resident"), person("kid", "Pupil", true)]],
];

interface Body { at: readonly number[]; seated: boolean; seatTop?: number | undefined; what: string }
// A face's extent: left, right, back, front, top and bottom.
const bound = (face: MeshFace): [number, number, number, number, number, number] => {
  const xs = face.points.map((p) => p[0] ?? 0), ys = face.points.map((p) => p[1] ?? 0), zs = face.points.map((p) => p[2] ?? 0);
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), Math.max(...ys), Math.min(...ys)];
};
const touches = ([l, r, n, f]: readonly number[], x: number, z: number, radius: number): boolean =>
  x + radius > (l ?? 0) && x - radius < (r ?? 0) && z + radius > (n ?? 0) && z - radius < (f ?? 0);

// What is wrong with each body's spot on a floor at `base`, `k` world units to the interior metre. A standing body is a
// column .15 m round from its knees (.3 m) to its head (1.4 m); a seated one sits on a top at its seat's height with
// nothing higher within .12 m of it.
function misplaced(faces: readonly MeshFace[], rooms: readonly (readonly number[])[], bodies: readonly Body[], base: number, k: number): string[] {
  const solid = faces.filter((face) => !face.figure).map(bound);
  const wrong: string[] = [];
  for (const { at: [x = 0, , z = 0], seated, seatTop, what } of bodies) {
    if (!rooms.some(([l = 0, r = 0, n = 0, f = 0]) => x >= l + .15 * k && x <= r - .15 * k && z >= n + .15 * k && z <= f - .15 * k))
      wrong.push(what + " is off the floor of every room");
    else if (seated) {
      const top = base + (seatTop ?? .65) * k;
      if (!solid.some((b) => Math.abs(b[4] - top) < .06 * k && touches(b, x, z, 0)))
        wrong.push(what + " sits on no seat");
      else if (solid.some((b) => b[4] > top + .12 * k && b[5] < base + 1.4 * k && touches(b, x, z, .12 * k)))
        wrong.push(what + " sits inside furniture");
    } else {
      if (solid.some((b) => b[4] > base + .3 * k && b[5] < base + 1.4 * k && touches(b, x, z, .15 * k)))
        wrong.push(what + " stands inside furniture");
    }
  }
  return wrong;
}

const guestBodies = (spots: readonly RoomSpot[], base: number, k: number, kind: string): Body[] => spots.map((spot, i) => ({
  at: spot.at, seated: !!spot.sits, seatTop: spot.sits ? (spot.at[1] - base) / k + robotSeatHeight : undefined, what: kind + " guest " + i }));

function rooms(kind: string, use: string, members: Person[]): PlanRoom[][] {
  return floorPlan({ kind, use, members }, []).floors;
}

test("on a grid lot, every kind of place stands and seats its people on the floor and clear of its furniture", () => {
  const wrong: string[] = [];
  for (const [kind, use, members] of KINDS) {
    const floors = rooms(kind, use, members), local = interiorMesh({ id: "place", kind, use, unitSites: [], plan: { floors } }, 0);
    const place: CutawayPlace = { id: "place", kind, use, unitSites: [], plan: { floors }, x: 0, z: 0,
      shell: { width: local.width + .32, depth: local.depth + .32, height: 2.3 * floors.length, base: 0, first: 0, end: 0 } };
    const floor = floorInPlan(place, 0), spaces = floorVisitorSpaces(floor, () => inOneStep(() => floor.faces));
    const bounds = floor.passages.map((passage) => passage.bounds);
    const guests = floor.passages.flatMap((passage) => spaces(passage).points());
    if (use !== "office" && use !== "house") assert.ok(floor.passages.some((passage) => passage.guests?.length), kind + "/" + use + " lays out guest places");
    wrong.push(...misplaced(floor.faces, bounds, [
      ...floor.seats.map((seat): Body => ({ at: seat.at, seated: !!seat.seated, seatTop: seat.seatTop, what: use + " " + seat.p.id })),
      ...guestBodies(guests, floor.base, floor.sy, use),
    ], floor.base, floor.sy));
  }
  assert.deepEqual(wrong, []);
});

test("on a real footprint, every kind of place stands and seats its people on the floor and clear of its furniture", () => {
  const wrong: string[] = [];
  for (const [kind, use, members] of KINDS) {
    const { frame, floors } = planFootprint<PlanRoom>({
      rings: [[[0, 0], [24, 0], [24, 12], [0, 12]]], door: [12, 0], base: 0, eave: 3, kind, scale: .8, storeys: 1,
      floors: [rooms(kind, use, members).flat()], spare: (floor, slot) => ({ type: "spare-office", name: "Spare " + floor + "/" + slot, people: [] }),
    });
    const place = { id: "place", kind, use, unitSites: [], plan: { floors }, frame, x: 12, z: 6,
      shell: { width: 24, depth: 12, base: 0, height: 3, first: 0, end: 0 } };
    const floor = footprintFloor(place, 0), spaces = floorVisitorSpaces(floor, () => inOneStep(() => floor.faces));
    const bounds = floor.passages.map((passage) => passage.bounds);
    const guests = floor.passages.flatMap((passage) => spaces(passage).points());
    wrong.push(...misplaced(floor.faces, bounds, [
      ...floor.seats.map((seat): Body => ({ at: seat.at, seated: !!seat.seated, seatTop: seat.seatTop, what: use + " " + seat.p.id })),
      ...guestBodies(guests, floor.base, floor.sy, use),
    ], floor.base, floor.sy));
  }
  assert.deepEqual(wrong, []);
});
