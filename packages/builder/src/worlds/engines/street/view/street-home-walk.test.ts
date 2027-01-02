import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { WALK_MPS } from "../layout/street-walk-pace.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { settleMindHomes, clearMindHomeSpots, noteMindControlled, noteMindHomeAction, noteMindSimTime, noteMindTyping, fixtureFootprint, floorInPlan, indoorWalk, isFixtureName, streetLocator, streetNavigation, toPlan, type HouseRoutineSpot, type Placed, type WalkFloor } from "../../../shared/layout/index.ts";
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

test("a walk to a seat ends on planted feet and the walk after standing starts from them", () => {
  const floor = (index: number): WalkFloor => ({ index, base: 0, sy: 1, hallZ: 0, stairAisle: undefined, aisle: undefined,
    stairs: { at: [3, 0, 0], foot: [2, 0, 0], top: [4, 3, 0] }, passages: [{ room: 0, bounds: [-4, 1, 1, 7], door: [-1, 0, 1] }] });
  const inside = { id: "home", floor: 0 }, rest = { kind: "chair" as const, floor: .5 };
  const anchor: Placed = { at: [-2, 0, 4], inside, household: "home", interiorScale: 1, indoor: indoorWalk({ id: "home", entrance: [-1, 0, 8] }, floor) };
  const desk: HouseRoutineSpot = { at: [-3, .5, 2], heading: 0, scale: 1, floorY: 0, aisleX: -3, inside, posture: "seated", room: "bedroom", rest };
  const sofa: HouseRoutineSpot = { ...desk, at: [-1, .5, 6], room: "living" };
  const walks = new HomeWalks(), base = { id: "resident", mode: "walk", interiorScale: 1 };
  let tick = 0;
  const play = (phase: "bedroom" | "living", spot: HouseRoutineSpot) => {
    walks.frame(tick, 1);
    const poses = [walks.arrive("home", phase, base, anchor, spot)];
    for (let frame = 0; frame < 900; frame++) { walks.frame(tick += 1 / 60, 1); poses.push(walks.cached("resident", "home", phase)!) }
    return poses.filter((pose) => pose.moving);
  };
  play("living", sofa);
  for (const walk of [play("bedroom", desk), play("living", sofa)]) {
    assert.ok(walk.length > 30, "the walk plays");
    for (const pose of [walk[0]!, walk.at(-1)!]) {
      assert.ok(Math.abs(Number(pose.step ?? 1)) < .1 && Math.abs(Number(pose.passing ?? 1)) < .1, "the walk meets the seat on the still pose");
    }
    for (let i = 1; i < walk.length; i++) assert.ok(Math.abs(Number(walk[i]!.step) - Number(walk[i - 1]!.step)) < .2, "the legs swing smoothly");
  }
});

test("a changed request turns sitting down and standing up back at once, from where the body is", () => {
  const floor = (index: number): WalkFloor => ({ index, base: 0, sy: 1, hallZ: 0, stairAisle: undefined, aisle: undefined,
    stairs: { at: [3, 0, 0], foot: [2, 0, 0], top: [4, 3, 0] }, passages: [{ room: 0, bounds: [-4, 1, 1, 7], door: [-1, 0, 1] }] });
  const inside = { id: "home", floor: 0 }, rest = { kind: "chair" as const, floor: .5 };
  const anchor: Placed = { at: [-2, 0, 4], inside, household: "home", interiorScale: 1, indoor: indoorWalk({ id: "home", entrance: [-1, 0, 8] }, floor) };
  const desk: HouseRoutineSpot = { at: [-3, .5, 2], heading: 0, scale: 1, floorY: 0, aisleX: -3, inside, posture: "seated", room: "bedroom", rest };
  const sofa: HouseRoutineSpot = { ...desk, at: [-1, .5, 6], room: "living" };
  const walks = new HomeWalks(), base = { id: "resident", mode: "walk", interiorScale: 1 }, spots = { bedroom: desk, living: sofa };
  let tick = 0;
  // As the live view asks each frame: the cached pose, else the arrival at what is now requested.
  const frame = (phase: "bedroom" | "living"): StreetPose => {
    walks.frame(tick += 1 / 60, 1);
    return walks.cached("resident", "home", phase) ?? walks.arrive("home", phase, base, anchor, spots[phase]);
  };
  walks.frame(tick, 1);
  walks.arrive("home", "living", base, anchor, sofa);
  for (let i = 0; i < 600; i++) frame("living");
  let pose = frame("bedroom");
  for (let i = 0; i < 900 && !(pose.sit && !pose.sit.rising && pose.sit.settled >= .5); i++) pose = frame("bedroom");
  assert.ok(pose.sit && pose.sit.settled >= .5 && pose.sit.settled < .6, "halfway down at the desk");
  const flip = (phase: "bedroom" | "living", rising: boolean) => {
    const before = pose;
    pose = frame(phase);
    assert.ok(pose.sit, "still in the motion");
    assert.equal(!!pose.sit.rising, rising, rising ? "stands up at once" : "sits down again at once");
    assert.ok(rising ? pose.sit.settled < before.sit!.settled : pose.sit.settled > before.sit!.settled);
    assert.ok(!pose.moving && Math.hypot(pose.at![0]! - before.at![0]!, pose.at![2]! - before.at![2]!) < 1e-9, "from where it is, without walking");
    // Sitting down again keeps facing the way it stood up, so the body does not snap round.
    if (!rising) assert.equal(pose.sit.facing, before.sit!.facing);
  };
  flip("living", true);
  for (let i = 0; i < 30; i++) pose = frame("living");
  flip("bedroom", false);
  for (let i = 0; i < 300; i++) pose = frame("bedroom");
  assert.ok(!pose.sit && pose["posture"] === "seated" && Math.hypot(pose.at![0]! - desk.at[0], pose.at![2]! - desk.at[2]) < 1e-9, "seated at the desk");
});

test("the same kitchen can change from stove to fridge and then idle while the address stays put", () => {
  const walks = new HomeWalks(), inside = { id: "flat", floor: 0 };
  const base = { id: "ada", mode: "walk", interiorScale: 1 };
  const anchor: Placed = { at: [1, 0, 1], inside, household: "flat", interiorScale: 1 };
  const stove: HouseRoutineSpot = { at: [1, 0, 2], inside, heading: 0, scale: 1, floorY: 0, aisleX: 1, posture: "standing", room: "kitchen" };
  const fridge: HouseRoutineSpot = { ...stove, at: [3, 0, 1] };
  const current = () => walks.cached("ada", "flat", "kitchen");
  noteMindControlled(["ada"]);
  try {
    walks.frame(0, 1);
    noteMindSimTime(50);
    noteMindHomeAction("ada", "flat", "kitchen", "stove", "cook", 180);
    walks.arrive("flat", "kitchen", base, anchor, stove);
    assert.deepEqual(current()?.at, stove.at);
    walks.frame(1, 1);
    noteMindSimTime(51);
    noteMindHomeAction("ada", "flat", "kitchen", "fridge", "check fridge", 20);
    assert.equal(current(), undefined, "the stove pose must be released");
    walks.arrive("flat", "kitchen", base, anchor, fridge);
    assert.deepEqual(current()?.at, fridge.at);
    noteMindSimTime(71);
    assert.equal(current(), undefined, "a finished action must release the fridge");
    walks.arrive("flat", "kitchen", base, anchor, fridge);
    assert.ok(current());
    noteMindTyping("ada", true);
    assert.equal(current(), undefined, "a draft changes the hands in the same room");
    walks.arrive("flat", "kitchen", base, anchor, { ...fridge, rest: { kind: "stand", act: "scroll" } });
    assert.deepEqual(current()?.rest, { kind: "stand", act: "scroll" });
    noteMindTyping("ada", false);
    assert.equal(current(), undefined, "sending the draft releases the phone pose");
  } finally { clearMindHomeSpots(); }
});

test("whoever decides alone is out of bed when the world says so, also at 60x", () => {
  const inside = { id: "flat", floor: 0 }, base = { id: "ada", mode: "walk" };
  const home: Placed = { at: [0, 0, 3.8], inside, household: "flat", indoor: indoorWalk({ id: "flat", entrance: [0, 0, 3] },
    () => ({ index: 0, base: 0, sy: 1, hallZ: 4.3, aisle: undefined, stairs: undefined, stairAisle: undefined,
      passages: [{ room: 0, bounds: [-3, 3, 0, 4], door: [0, 0, 4] }] })) };
  const bed: HouseRoutineSpot = { inside, posture: "sleeping", room: "bedroom", scale: 1, floorY: 0, at: [0, .39, 1.2], heading: -Math.PI / 2,
    cover: { id: "ada", edge: 1, height: .25, width: 1.4, offset: 0, length: 1.81 } };
  // One world second a step, each shown for a sixtieth of a second.
  const after = (seconds: number) => {
    const walks = new HomeWalks();
    walks.frame(0, 1 / 60, 0, 1);
    walks.arrive("flat", "sleep", base, home, bed);
    walks.arrive("flat", "day", base, home);
    for (let tick = 1; tick <= seconds; tick++) { walks.frame(tick, 1 / 60, tick / 60, 1); walks.cached("ada", "flat", "day"); }
    return walks.cached("ada", "flat", "day")!;
  };
  assert.ok(after(20).bed, "the routine keeps its visible pace");
  noteMindControlled(["ada"]);
  try {
    assert.ok(after(4).bed, "getting up takes its time");
    assert.ok(!after(20).bed && !after(20).moving, "up and where they went");
  } finally { clearMindHomeSpots(); }
});

test("a run that starts in the middle of an act shows the body there, not on its way", () => {
  const inside = { id: "flat", floor: 0 }, base = { id: "ada", mode: "walk" }, walks = new HomeWalks();
  const home: Placed = { at: [0, 0, 3.8], inside, household: "flat", indoor: indoorWalk({ id: "flat", entrance: [0, 0, 3] },
    () => ({ index: 0, base: 0, sy: 1, hallZ: 4.3, aisle: undefined, stairs: undefined, stairAisle: undefined,
      passages: [{ room: 0, bounds: [-3, 3, 0, 4], door: [0, 0, 4] }] })) };
  const window: HouseRoutineSpot = { at: [2, 0, 1], inside, heading: 0, scale: 1, floorY: 0, aisleX: 2, posture: "standing", room: "living" };
  const stove: HouseRoutineSpot = { ...window, at: [-2, 0, 1], room: "kitchen" };
  walks.frame(0, 1);
  walks.arrive("flat", "kitchen", base, home, stove);
  assert.ok(walks.arrive("flat", "living", base, home, window).moving, "a change during the run is a walk");
  settleMindHomes();
  walks.frame(0, 1);
  const pose = walks.arrive("flat", "living", base, home, window);
  assert.ok(!pose.moving);
  assert.deepEqual(pose.at, window.at);
});

test("only who eats at the table takes the fork while sitting down", () => {
  const floor = (index: number): WalkFloor => ({ index, base: 0, sy: 1, hallZ: 0, stairAisle: undefined, aisle: undefined,
    stairs: { at: [3, 0, 0], foot: [2, 0, 0], top: [4, 3, 0] }, passages: [{ room: 0, bounds: [-4, 1, 1, 7], door: [-1, 0, 1] }] });
  const inside = { id: "home", floor: 0 };
  const anchor: Placed = { at: [-2, 0, 4], inside, household: "home", interiorScale: 1, indoor: indoorWalk({ id: "home", entrance: [-1, 0, 8] }, floor) };
  for (const [act, meal] of [[undefined, true], ["eat", true], ["sit", undefined], ["read", undefined]] as const) {
    const walks = new HomeWalks(), base = { id: "resident", mode: "walk", interiorScale: 1 };
    const sofa: HouseRoutineSpot = { at: [-1, .5, 6], heading: 0, scale: 1, floorY: 0, aisleX: -3, inside, posture: "seated", room: "living", rest: { kind: "chair", floor: .5 } };
    const table: HouseRoutineSpot = { ...sofa, at: [-3, .5, 2], room: "kitchen", dining: true, rest: { kind: "table", floor: .5, ...(act && { act }) } };
    walks.frame(0, 1);
    walks.arrive("home", "living", base, anchor, sofa);
    let pose = walks.arrive("home", "kitchen", base, anchor, table);
    for (let tick = 1; tick < 900 && !(pose.sit && !pose.sit.rising); tick++) {
      walks.frame(tick / 60, 1);
      pose = walks.cached("resident", "home", "kitchen")!;
    }
    assert.ok(pose.sit?.dining, "sitting down at the table");
    assert.equal(pose.sit.meal, meal, act ?? "a meal by the clock");
  }
});
