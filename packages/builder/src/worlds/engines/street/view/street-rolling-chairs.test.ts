import assert from "node:assert/strict";
import { test } from "vitest";
import type { NormalizedLiveFrame } from "../../../core/index.ts";
import { furnishOfficeSet, indoorWalk, placeRollingChair, rollingChair, useKitDetail, type HouseRoutineSpot, type Placed, type WalkFloor } from "../../../shared/layout/index.ts";
import { cityMesh, preloadInteriorKit, type CityMesh } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { HomeWalks, type HomeRequest } from "./street-home-walk.ts";
import { appendRollingChairs, syncAbsentSeats } from "./street-live-helpers.ts";
import type { StreetCut } from "./street-playback-types.ts";

const k = .7093023255813954, floor = (index: number): WalkFloor => ({ index, base: 0, sy: 1, hallZ: 0, stairAisle: undefined, aisle: undefined,
  stairs: { at: [3, 0, 0], foot: [2, 0, 0], top: [4, 3, 0] }, passages: [{ room: 0, bounds: [-4, 1, 1, 7], door: [-1, 0, 1] }] });
const inside = { id: "home", floor: 0 }, rest = { kind: "desk" as const, floor: .5 * k, top: .27 * k };
const anchor: Placed = { at: [-2, 0, 4], inside, household: "home", interiorScale: 1, indoor: indoorWalk({ id: "home", entrance: [-1, 0, 8] }, floor) };
const frame = { agents: [] } as unknown as NormalizedLiveFrame;
type Point = readonly number[];
const centre = (points: readonly Point[]): number[] => [0, 1, 2].map((a) => points.reduce((sum, p) => sum + (p[a] ?? 0), 0) / points.length);

test("a rolling chair shows exactly once while people sit on it, stand up, swap and leave, and never jumps", async () => {
  await preloadInteriorKit();
  const prior = useKitDetail("near");
  try {
    // The desk's chair and a neighbour's at the next desk, as the room draws them.
    const chair = rollingChair("office-chair", [-3, 0, 2], Math.PI / 2, [k, k, k], 1, "kit/home/desk-0");
    const neighbour = rollingChair("office-chair", [-3, 0, 3.4], Math.PI / 2, [k, k, k], 1, "kit/home/desk-1");
    const room = cityMesh(), still = cityMesh();
    for (const c of [chair, neighbour]) placeRollingChair(room, c, 0, 0, c.id + "/off");
    // Tucked in and down, the moving copy is the room's chair exactly, so handing over between them shows nothing.
    placeRollingChair(still, { ...chair, height: chair.travel[1] }, 0, 0);
    assert.deepEqual(still.faces.map((face) => face.points), room.faces.filter((face) => face.figure === chair.id + "/off").map((face) => face.points));
    const seat = (c: typeof chair): HouseRoutineSpot => ({ at: [c.at[0], c.cushion - .01 * k, c.at[2] - .01], heading: c.heading, scale: k, floorY: 0, aisleX: -1,
      inside, posture: "seated", room: "bedroom", rest, chair: c });
    const desk = seat(chair), sofa: HouseRoutineSpot = { ...desk, at: [-1, .134, 6], heading: 0, room: "living", rest: { kind: "chair", floor: .5 }, chair: undefined };
    const spots = { bedroom: desk, living: sofa }, robot = (id: string) => id === "robot";
    // A person sits at the desk, is called away mid-sit and back, stands and leaves; the robot then takes the chair.
    const plan = (who: string, tick: number): { phase: keyof typeof spots; since?: HomeRequest } => {
      const turns: [number, keyof typeof spots][] = who === "person" ? [[0, "living"], [2, "bedroom"], [8.3, "living"], [9.1, "bedroom"], [30.5, "living"]]
        : [[0, "living"], [45.2, "bedroom"], [80.7, "living"]];
      const index = turns.findLastIndex(([at]) => at <= tick), [at, phase] = turns[index]!, before = turns[index - 1];
      return { phase, ...(before && { since: { tick: at, from: { place: "home", phase: before[1], spot: spots[before[1]] } } }) };
    };
    const walks = new HomeWalks(robot), byId = new Map<string, StreetPose>(), seats = new WeakMap<CityMesh, Set<string>>();
    let last: number[] | undefined, moved = 0, handovers = 0, wasMoving = false;
    for (let step = 0; step <= 60 * 110; step++) {
      const tick = step / 60;
      walks.frame(tick, 1);
      byId.clear();
      for (const id of ["person", "robot"]) {
        const now = plan(id, tick), base = { id, mode: "walk", interiorScale: 1 };
        // The robot waits away from the house until the person has left the chair.
        if (id === "robot" && tick < 45) continue;
        const pose = walks.cached(id, "home", now.phase) ?? walks.arrive("home", now.phase, base, anchor, spots[now.phase], now.since);
        byId.set(id, { ...pose, inside });
      }
      const cut: StreetCut = { id: "home", first: 0, end: 0, amount: 1, inside: { index: 0, fixtures: [] }, layers: [{ mesh: room, alpha: 1, floor: 0 }] };
      syncAbsentSeats(cut, frame, byId, seats);
      const drawn = appendRollingChairs(cut, frame, byId)!, hidden = drawn.layers[0]!.hidden ?? new Set<string>();
      const extra = drawn.layers.slice(1).flatMap((layer) => layer.mesh.faces);
      const roomChair = (c: typeof chair) => hidden.has(c.id + "/off") ? [] : room.faces.filter((face) => face.figure === c.id + "/off");
      // The neighbour's chair never moves and always shows.
      assert.ok(roomChair(neighbour).length > 0, "neighbour shows at " + tick);
      const shown = roomChair(chair).length ? 1 : 0, copies = extra.length ? 1 : 0;
      assert.equal(shown + copies, 1, "one chair at tick " + tick.toFixed(3) + ": room " + shown + ", moving " + copies);
      const points = (copies ? extra : roomChair(chair)).flatMap((face) => face.points), at = centre(points);
      if (last) assert.ok(Math.hypot(at[0]! - last[0]!, at[1]! - last[1]!, at[2]! - last[2]!) < .012, "no jump at tick " + tick.toFixed(3));
      if (copies !== +wasMoving) handovers++;
      if (copies) moved++;
      wasMoving = !!copies;
      last = at;
    }
    assert.ok(moved > 60 * 8 && handovers >= 4, "the chair moved for " + moved + " frames over " + handovers + " handovers");
  } finally { useKitDetail(prior); }
});

test("the furnished two-desk office wires moving chair IDs, updates on detail change and restores on floor change or clear", async () => {
  await preloadInteriorKit();
  const prior = useKitDetail("near");
  try {
    const room = cityMesh();
    const fitted = furnishOfficeSet({ m: room, w: 8, back: -3, front: 3, owner: "office" }, {
      type: "office", set: "pods", name: "Office",
      people: [
        { id: "one", name: "One", role: "R", teamIds: ["t"], tools: [], traits: [], story: "", goal: "", instructions: "", runtime: { name: "picoclaw" } },
        { id: "two", name: "Two", role: "R", teamIds: ["t"], tools: [], traits: [], story: "", goal: "", instructions: "", runtime: { name: "picoclaw" } },
      ],
    })!;
    const chairs = room.fixtures.filter((f) => f.name === "office-chair");
    assert.equal(chairs.length, 2);
    assert.equal(new Set(chairs.map((c) => c.id).filter(Boolean)).size, 2);
    assert.equal(fitted.seats.filter((s) => s.chair?.id).length, 2);
    const [seat0, seat1] = fitted.seats;
    const ownFig = seat0!.chair!.id + "/off", nbrFig = seat1!.chair!.id + "/off";
    assert.ok(room.figures.has(ownFig) && room.figures.has(nbrFig));

    const officeInside = { id: "office", floor: 0 };
    const byId = new Map<string, StreetPose>([["one", {
      id: "one", at: seat0!.at, heading: seat0!.chair!.heading, inside: officeInside, posture: "seated",
      sit: { settled: .5, stand: [seat0!.x - .5, .14, seat0!.z], facing: seat0!.chair!.heading, roll: 1, chair: seat0!.chair },
    }]]);
    const seats = new WeakMap<CityMesh, Set<string>>();
    const cut: StreetCut = { id: "office", first: 0, end: 0, amount: 1, inside: { index: 0, fixtures: room.fixtures }, layers: [{ mesh: room, alpha: 1, floor: 0 }] };
    syncAbsentSeats(cut, frame, byId, seats);
    const nearDrawn = appendRollingChairs(cut, frame, byId)!;
    assert.ok(nearDrawn.layers[0]!.hidden?.has(ownFig) && !nearDrawn.layers[0]!.hidden?.has(nbrFig));
    const nearFaces = nearDrawn.layers.slice(1).flatMap((l) => l.mesh.faces).length;
    assert.ok(nearFaces > 0);

    // Detail change via overlay.detail rebuilds even when global kitDetail stays near.
    const farCut: StreetCut = { ...cut, detail: "far" };
    const farOverlayFaces = appendRollingChairs(farCut, frame, byId)!.layers.slice(1).flatMap((l) => l.mesh.faces).length;
    assert.ok(farOverlayFaces > 0 && farOverlayFaces < nearFaces, `overlay far (${farOverlayFaces}) < near (${nearFaces})`);
    assert.equal(appendRollingChairs({ ...cut, detail: "near" }, frame, byId)!.layers.slice(1).flatMap((l) => l.mesh.faces).length, nearFaces);

    // Detail change must rebuild rather than reuse cached near geometry.
    useKitDetail("far");
    const farFaces = appendRollingChairs(cut, frame, byId)!.layers.slice(1).flatMap((l) => l.mesh.faces).length;
    assert.ok(farFaces > 0 && farFaces < nearFaces, `far (${farFaces}) < near (${nearFaces})`);
    useKitDetail("near");
    assert.equal(appendRollingChairs(cut, frame, byId)!.layers.slice(1).flatMap((l) => l.mesh.faces).length, nearFaces);

    // Floor change restores floor 0's static chair; returning to floor 0 resumes the moving chair.
    const cutFloor1: StreetCut = { id: "office", first: 0, end: 1, amount: 1, inside: { index: 1, fixtures: [] }, layers: [{ mesh: room, alpha: 1, floor: 0 }, { mesh: cityMesh(), alpha: 1, floor: 1 }] };
    syncAbsentSeats(cutFloor1, frame, byId, seats);
    assert.ok(!cutFloor1.layers[0]!.hidden?.has(ownFig));
    assert.equal(appendRollingChairs(cutFloor1, frame, byId)!.layers.length, 2);

    // Clearing playback restores the room's own chair and drops the moving layer.
    syncAbsentSeats(cut, null, byId, seats);
    assert.ok(!cut.layers[0]!.hidden?.has(ownFig));
    assert.equal(appendRollingChairs(cut, null, byId)!.layers.length, 1);
  } finally { useKitDetail(prior); }
});
