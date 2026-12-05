import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety } from "../../../../simulation/catalog/amsterdam-society.ts";
import { floorInWorld } from "../../../shared/layout/city-floors.ts";
import { inFootprint, rectInside } from "../../../shared/layout/footprint-geometry.ts";
import type { Point2 } from "../../../shared/layout/footprint-geometry.ts";
import { roomPieces } from "../../../shared/layout/footprint-floor.ts";
import { GROUND, STOREY, storeysOf } from "../../../shared/layout/footprint-plan.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { toPlan } from "../../../shared/layout/place-frame.ts";
import type { PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { amsterdamMapScene } from "./amsterdam-map-scene.ts";
import type { StreetBuilding } from "./street-scene.ts";

const project = amsterdamSociety(), scene = amsterdamMapScene(project, true, true);
const framed = [...scene.buildings.values()].filter((b): b is StreetBuilding & { frame: PlaceFrame } => !!b.frame);

// Whether a world point stands on a building's footprint, `slack` units in from its walls at most outside.
function onFootprint(frame: PlaceFrame, at: readonly number[], slack = 0): boolean {
  const [x, , z] = toPlan(frame, at), p: Point2 = [x - frame.x, z - frame.z];
  if (inFootprint(p, frame.rings)) return true;
  return !!slack && [[slack, 0], [-slack, 0], [0, slack], [0, -slack]].some(([dx, dz]) => inFootprint([p[0] + dx!, p[1] + dz!], frame.rings));
}

test("every Amsterdam building lays its floors out along its own footprint, most of them at an angle", () => {
  assert.equal(framed.length, [...scene.buildings.values()].filter((b) => b.kind !== "park").length);
  const turned = framed.filter(({ frame }) => Math.abs(Math.sin(2 * frame.yaw)) > .05);
  assert.ok(turned.length >= 10, turned.length + " buildings stand at an angle");
});

test("every room is a piece of the footprint and its furniture stands inside that piece", () => {
  for (const building of framed) {
    const { frame } = building;
    building.plan.floors.forEach((rooms, floor) => {
      const pieces = roomPieces(frame, rooms);
      assert.equal(pieces.length, rooms.length, building.id + " floor " + floor);
      for (const { piece, rect, room } of pieces) {
        const what = building.id + " floor " + floor + " " + room.name;
        assert.ok(piece.length >= 1, what + " has a piece");
        // Each convex part of the piece lies inside the footprint: its centre and corners, nudged toward the centre.
        for (const part of piece) {
          const cx = part.reduce((sum, p) => sum + p[0], 0) / part.length, cz = part.reduce((sum, p) => sum + p[1], 0) / part.length;
          for (const [x, z] of [...part, [cx, cz] as Point2]) assert.ok(inFootprint([x + (cx - x) * .01, z + (cz - z) * .01], frame.rings), what + " stays in the footprint");
        }
        assert.ok(rectInside(rect, frame.rings), what + " furniture area is clear");
      }
    });
  }
});

test("a building at an angle seats its people and lays its sleepers inside its footprint", () => {
  let seats = 0, beds = 0;
  for (const building of framed) building.plan.floors.forEach((_, floor) => {
    const drawn = floorInWorld(building, floor);
    for (const seat of drawn.seats) { seats++; assert.ok(onFootprint(building.frame, seat.at), building.id + " seat " + seat.p.id); }
    for (const bed of drawn.beds) { beds++; assert.ok(onFootprint(building.frame, bed.at), building.id + " bed " + bed.id); }
    for (const body of drawn.robotBodies) assert.ok(onFootprint(building.frame, body.at), building.id + " robot " + body.id);
  });
  assert.ok(seats > 40 && beds > 40, seats + " seats, " + beds + " beds");
});

test("residents walk in from the street to their seats and beds without leaving the building", () => {
  const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
  let walks = 0;
  for (const person of project.people) {
    const anchor = locate(undefined, person.id);
    if (anchor.offstage || !anchor.inside || !anchor.indoor) continue;
    const building = scene.buildings.get(anchor.inside.id);
    if (!building?.frame) continue;
    assert.ok(onFootprint(building.frame, anchor.at), person.id + " sits inside");
    const walk = anchor.indoor(undefined, anchor);
    const end = walk(1).at;
    assert.ok(Math.hypot(end[0] - anchor.at[0], end[2] - anchor.at[2]) < 1e-6, person.id + " reaches the seat");
    for (const step of [.1, .3, .5, .7, .9]) assert.ok(onFootprint(building.frame, walk(step).at, .3), person.id + " walks inside");
    walks++;
    const household = scene.memberships.get(person.id)?.find((site) => site.kind === "house");
    const bed = household && locate.bed(household.id, person.id);
    if (bed) assert.ok(onFootprint(building.frame, bed.at), person.id + " sleeps inside");
  }
  assert.ok(walks > 40, walks + " walks");
});

// The landmarks that lay their floors out by a program of their own (amsterdam-map-landmarks.ts), and its storeys.
const programs: Readonly<Record<string, number>> = { "oude-kerk": 1, stadhuis: 3 };

test("a building has as many floors as its height holds, the ground floor a little taller, and stairs on each", () => {
  for (const building of framed) {
    const { frame } = building, levels = frame.levels, count = building.plan.floors.length;
    assert.ok(levels.at(-1)! <= building.shell.base + building.shell.height + 1e-9, building.id + " floors end under its roof");
    assert.equal(levels.length, count + 1);
    const nave = building.plan.floors[0]?.some((room) => room.type === "nave");
    const program = programs[building.id];
    assert.ok(program ? count === program : nave ? count === 1 : count >= storeysOf(levels[0]!, levels.at(-1)!), building.id + " fills its height");
    const ground = levels[1]! - levels[0]!, upper = count > 1 ? levels[2]! - levels[1]! : ground / GROUND;
    assert.ok(Math.abs(ground / upper - GROUND) < 1e-9, building.id + " ground floor");
    if (count > 1) for (let floor = 0; floor < count; floor++) assert.ok(floorInWorld(building, floor, undefined).stairs, building.id + " stairs " + floor);
  }
  const tall = framed.find((b) => b.id === "home-van-dijk")!;
  assert.ok(tall.plan.floors.length >= 3, "a canal house stacks its floors");
});

test("the Oude Kerk's nave is its plan's hall, from the organ to the choir, its rooms and chapels either side", () => {
  const church = framed.find((b) => b.id === "oude-kerk")!, { frame } = church;
  assert.equal(church.plan.floors.length, 1);
  const [rooms = []] = church.plan.floors, { hall, hallRun } = frame.layout;
  assert.ok(rooms.some((room) => room.people.length), "its people keep their rooms beside the nave");
  assert.ok(rooms.some((room) => room.type === "chapel"), "chapels line the nave");
  // The three aisles under the long roofs: about 35 metres across and 60 long, a storey's height many times over.
  assert.ok(hall[1] - hall[0] > 12 && hall[1] - hall[0] < 17, "nave and aisles " + (hall[1] - hall[0]) * 2.4 + " m wide");
  assert.ok(hallRun[1] - hallRun[0] > 25, "the nave runs the church's length");
  assert.ok(frame.levels[1]! - frame.levels[0]! > 4 * STOREY, "the nave rises through the church");
  for (const { strip, room } of roomPieces(frame, rooms))
    assert.ok(strip[3] <= hall[0] + 1e-6 || strip[2] >= hall[1] - 1e-6, room.name + " stands beside the nave, not in it");
  const names = (frame.fixtures?.[0]?.labels ?? []).map((label) => label.name);
  for (const name of ["Nave", "Organ", "Choir", "Pulpit"]) assert.ok(names.includes(name), name);
});
