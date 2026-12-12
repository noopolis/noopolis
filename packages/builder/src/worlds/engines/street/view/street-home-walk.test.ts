import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { WALK_MPS } from "../layout/street-walk-pace.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { fixtureFootprint, floorInPlan, indoorWalk, isFixtureName, streetLocator, streetNavigation, toPlan, type HouseRoutineSpot, type Placed, type WalkFloor } from "../../../shared/layout/index.ts";
import { HomeWalks } from "./street-home-walk.ts";

function flight(speed: number) {
  const floor = (index: number): WalkFloor => ({ index, base: index * 3, sy: 1, hallZ: 0,
    stairAisle: undefined, aisle: undefined, stairs: { at: [3, 0, 0], foot: [2, 0, 0], top: [4, 3, 0] },
    passages: [{ room: 0, bounds: [-3, 1, 1, 5], door: [-1, index * 3, 1] }] });
  const inside = { id: "home", floor: 0 };
  const anchor: Placed = { at: [-2, 0, 4], inside, household: "home", interiorScale: 1,
    indoor: indoorWalk({ id: "home", entrance: [-1, 0, 6] }, floor) };
  const sofa: HouseRoutineSpot = { at: [-2, .22, 3], heading: 0, scale: 1, floorY: 0, aisleX: -2, inside, posture: "seated", room: "living" };
  const bed: HouseRoutineSpot = { ...sofa, room: "bedroom", inside: { id: "home", floor: 1 }, at: [-2, 3.35, 3], floorY: 3 };
  const base = { id: "resident", mode: "walk", interiorScale: 1 }, walks = new HomeWalks();
  walks.frame(0, 5 / speed);
  walks.arrive("home", "living", base, anchor, sofa);
  let pose = walks.arrive("home", "bedroom", base, anchor, bed);
  const stations = new Set<string>(), track: number[][] = [];
  for (let frame = 1; frame <= 1800 && pose.moving; frame++) {
    walks.frame(frame / 60 * speed / 5, 5 / speed);
    pose = walks.cached("resident", "home", "bedroom")!;
    track.push(pose.at!);
    stations.add(String(pose["surface"]));
    if (frame === 30) {
      walks.frame(frame / 60 * speed / 5, 5 / speed);
      assert.deepEqual(walks.cached("resident", "home", "bedroom")!.at, pose.at, "pause holds the walk");
    }
  }
  assert.ok(stations.has("doorway") && stations.has("hall") && stations.has("stairs") && stations.has("landing"));
  assert.deepEqual(pose.at, bed.at);
  assert.equal(pose["posture"], "seated");
  for (let i = 1; i < track.length; i++) {
    assert.ok(Math.hypot(track[i]![0]! - track[i-1]![0]!, track[i]![2]! - track[i-1]![2]!) < .024, "one natural step per frame");
  }
  return track;
}

test("a resident walks through doors and climbs the flight at the same visible pace at 1x and 10x", () => {
  const slow = flight(1), fast = flight(10);
  assert.equal(fast.length, slow.length);
  for (let i = 0; i < fast.length; i++) for (let axis = 0; axis < 3; axis++)
    assert.ok(Math.abs(fast[i]![axis]! - slow[i]![axis]!) < 1e-8);
});

test("a scheduled common-room visit starts from the resident's seat and survives the arrival tick", () => {
  const walks = new HomeWalks(), inside = { id: "building", floor: 0 };
  const walk = indoorWalk({ id: inside.id, entrance: [0, 0, 5] }, index => ({
    index, base: 0, sy: 1, hallZ: 0, aisle: undefined, stairs: undefined, stairAisle: undefined,
    passages: [{ room: 0, bounds: [-4, 0, 1, 4], door: [-2, 0, 1] }, { room: 1, bounds: [0, 4, 1, 4], door: [2, 0, 1] }],
  }));
  const home: Placed = { at: [-3, 0, 3], inside, indoor: walk, household: "home" };
  const common: Placed = { at: [3, 0, 3], inside, indoor: walk };
  const seat: HouseRoutineSpot = { at: [-2, .2, 2], heading: 1, scale: 1, floorY: 0, inside, posture: "seated", room: "kitchen" };
  const person = { id: "resident", mode: "walk" };
  walks.frame(0, .5);
  walks.arrive("home", "kitchen", person, home, seat);
  const record = walks.residentFrame({ ...person, moving: true, from: "home", to: "home/common" }, key => key === "home" ? home : common);
  assert.equal(record.place, "home/common");
  const departure = walks.arrive(record.place, "day", { ...person, at: common.at }, common);
  assert.deepEqual([departure.at![0], departure.at![2]], [seat.at[0], seat.at[2]]);
  walks.frame(.2, .5);
  assert.ok(walks.cached(person.id, record.place, "day")?.moving);
});

test("sleep starts after the walk and the waking stretch finishes before walking away", () => {
  const walks = new HomeWalks(), inside = { id: "flat", floor: 0 };
  const home: Placed = { at: [0, 0, 3.8], inside, household: "flat", indoor: indoorWalk({ id: "flat", entrance: [0, 0, 3] },
    () => ({ index: 0, base: 0, sy: 1, hallZ: 4.3, aisle: undefined, stairs: undefined, stairAisle: undefined,
      passages: [{ room: 0, bounds: [-3, 3, 0, 4], door: [0, 0, 4] }] })) };
  const bed: HouseRoutineSpot = { inside, posture: "sleeping", room: "bedroom", scale: 1, floorY: 0, at: [0, .39, 1.2], heading: -Math.PI / 2,
    cover: { id: "a", edge: 1, height: .25, width: 1.4, offset: 0, length: 1.81 } };
  const base = { id: "a", mode: "walk" };
  walks.frame(0, 1);
  walks.arrive("flat", "day", base, home);
  assert.ok(walks.arrive("flat", "sleep", base, home, bed).moving);
  const at = (tick: number, phase: "day" | "sleep") => { walks.frame(tick, 1); return walks.cached("a", "flat", phase)!; };
  const gettingIn = Array.from({ length: 100 }, (_, i) => at((i + 1) / 10, "sleep"));
  for (const p of gettingIn.filter(p => p.moving))
    assert.ok(Math.abs(p.at![0]!) >= .7 || p.at![2]! > 2.67, "walk around the mattress");
  assert.ok(gettingIn.some(p => p.bed && p.bed.exit > .75));
  assert.equal(gettingIn.at(-1)?.bed?.exit, 0);
  assert.ok(!walks.arrive("flat", "day", base, home).moving);
  assert.ok(at(11, "day").bed!.stretch > 0);
  for (let t = 12; t <= 16; t++) assert.ok(!at(t, "day").moving);
  assert.equal(at(16, "day").bed!.fold, 1);
  assert.ok(!at(17, "day").moving);
  assert.ok(at(18, "day").moving);
});

test("resident paths through the Almagro flat keep both people apart", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const anchors = home.members.map(p => locate(home.id, p.id));
  const walks = new HomeWalks();
  const floor = floorInPlan(home.building, home.floor);
  const blocks = floor.fixtures?.flatMap(f => f.name !== "rug" && isFixtureName(f.name) ?
    [{ name: f.name, bounds: fixtureFootprint(f.name, [f.at[0]!, f.at[1]!, f.at[2]!], f.heading, f.scale) }] : []) ?? [];
  assert.ok(blocks.length);
  const violations = new Set<string>();
  let active = "", tick = 0;
  let previous: StreetPose[] = [];
  // Play each change at twenty frames per second. Advance past idle minutes once everyone has arrived.
  for (let minute = 0; minute < 1440; minute++) {
    const phases = home.members.map(p => locate.housePhase(home.id, minute, p.id));
    if (phases.join("/") === active) continue;
    active = phases.join("/");
    const targets = home.members.map(p => locate.houseSpot(home.id, p.id, minute)!);
    const starts = previous.map(p => p.at!);
    let closest = Infinity;
    for (let frame = 0; frame < 1200; frame++) {
      walks.frame(tick++ / 20, 1, minute);
      const poses = home.members.map(({ id }, i) => {
        const anchor = anchors[i]!, phase = phases[i]!;
        assert.ok(!anchor.offstage);
        return walks.cached(id, home.id, phase) ?? walks.arrive(home.id, phase, { id, interiorScale: anchor.interiorScale }, anchor, targets[i]);
      });
      const [a, b] = poses.map(p => p.at!);
      closest = Math.min(closest, Math.hypot(a![0]! - b![0]!, a![2]! - b![2]!));
      for (const [i, pose] of poses.entries()) {
        if (pose.moving) {
          const [x, , z] = toPlan(floor.frame!, pose.at!);
          for (const { name, bounds: [left, right, back, front] } of blocks) {
            if (x <= left || x >= right || z <= back || z >= front) continue;
            const seat = name === "bed" || name === "sofa-seat" || name === "dining-chair";
            if (seat && [starts[i], targets[i]!.at].some(at =>
              at && Math.hypot(at[0]! - pose.at![0]!, at[2]! - pose.at![2]!) < .36 * targets[i]!.scale)) continue;
            violations.add(pose.id + " " + minute + " " + name);
          }
        }
        const from = previous[i];
        if (!from || pose.bed || from.bed) continue; // Bed motion measures the body relative to the pillow.
        const lateral = Math.hypot(pose.at![0]! - from.at![0]!, pose.at![2]! - from.at![2]!);
        assert.ok(lateral <= targets[i]!.scale * WALK_MPS / 20 + .0001, pose.id + " jumped at " + minute);
      }
      previous = poses;
      if (poses.every((p, i) => !p.moving && !p.bed?.exit && p.at!.every((n, k) => Math.abs(n - targets[i]!.at[k]!) < .0001)))
        break;
    }
    for (const [i, p] of previous.entries()) assert.deepEqual(p.at, targets[i]!.at, p.id + " reaches " + phases[i] + " at " + minute);
    // The two hip contact patches each extend .18 body metres to either side.
    if (closest < .36 * Math.min(...targets.map(spot => spot.scale))) violations.add(minute + " " + active + " closest " + closest.toFixed(3));
  }
  assert.deepEqual([...violations], []);
}, 120_000);
