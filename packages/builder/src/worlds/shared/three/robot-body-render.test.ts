import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh } from "./city-mesh.ts";
import type { CityMesh, SeatedBody } from "./city-mesh.ts";
import { eyeCamera, robotHardware } from "../layout/index.ts";
import type { SceneCamera } from "../layout/index.ts";
import { personModel } from "./look-people.ts";
import { personOf } from "./look-person-traits.ts";
import { robotBodyFrame, robotDetailBudget } from "./robot-body-render.ts";
import type { BodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";
import type { TrafficInstance } from "./traffic-models.ts";

function camera(scale: number): Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h" | "perspective"> {
  return { w: 200, h: 200, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 100 + x * scale, y: 100 - y * scale, depth: z }) };
}
function walk(id: string, x = 0, scale = 1): TrafficInstance {
  const [instance] = trafficInstances([{ id, at: [x, 0, 0], mode: "walk", scale }]);
  assert.ok(instance);
  return instance;
}
const drawn = (frame: BodyFrame<unknown>): NonNullable<BodyFrame<unknown>["traffic"]> => frame.traffic ?? [];
function furnish(mesh: CityMesh, id: string, x: number): SeatedBody {
  const body: SeatedBody = { id, at: [x, 0, 0], heading: 0, scale: 1, posture: "seated", ink: [1, 0, 0], hardware: robotHardware(id) };
  mesh.robotBodies.push(body);
  mesh.figure(id);
  mesh.box(x, 0, 0, .5, 1, .5, "#338866");
  mesh.figure(null);
  return body;
}

test("a person furnished at work in a room has hung up the bag it came in with", () => {
  const id = Array.from({ length: 200 }, (_, i) => "staff-" + i).find((who) => personOf(who, false).bag === "backpack");
  assert.ok(id);
  const floor = cityMesh();
  floor.looks = Object.assign(() => "person" as const, {});
  floor.robotBodies.push({ id, at: [0, 0, 0], heading: 0, scale: 1, posture: "working", ink: [1, 0, 0], hardware: robotHardware(id) });
  const layer = { mesh: floor, alpha: 1 }, plan = robotBodyFrame(camera(30), floor, { replaceAll: true, layers: [layer] }, [], Infinity);
  const shape = (meshes: readonly CityMesh[]): string => meshes.map((mesh) => mesh.vertices.length).join(",");
  const drawnShape = shape(plan.layers.get(layer)?.parts.filter((part) => part.id === id).map((part) => part.mesh) ?? []);
  assert.equal(drawnShape, shape(personModel(id, false, "standing", { settled: "hook" }).near));
  assert.notEqual(drawnShape, shape(personModel(id, false, "standing").near), "no backpack on at work");
});

test("far, offscreen and absent bodies never ask for detailed geometry", () => {
  const floor = cityMesh(), closed = furnish(floor, "away", 0);
  const traffic = [walk("walker"), walk("offscreen", 40), walk("north", 0)];
  const north = traffic[2];
  assert.ok(north);
  north.at = [0, 40, 0];
  const near = camera(20), layer = { mesh: floor, alpha: 1, hidden: new Set(["away"]) };
  for (const body of [closed, ...traffic.map(item => item.body)])
    if (body) Object.defineProperty(body, "hardware", { get() { throw Error("materialized an unseen actor"); } });
  const overlay = { replaceAll: true, layers: [layer] };
  assert.equal(robotBodyFrame(camera(19.9), floor, overlay, traffic, Infinity).traffic, traffic);
  traffic.shift();
  assert.equal(robotBodyFrame(near, floor, overlay, traffic, Infinity).traffic, traffic);
  assert.equal(robotBodyFrame(near, floor, overlay, traffic, Infinity).layers.size, 0);
});

test("the software budget ranks moving and furnished agents together and gives the selected agent priority", () => {
  const floor = cityMesh();
  for (const [id, x] of [["seat-mid", .5], ["seat-edge", 3.8], ["unseen", 0]] as const) furnish(floor, id, x);
  const traffic = [walk("walk-mid", .2), walk("walk-large", 2, 1.2), walk("walk-edge", 3), walk("walk-far", 30)];
  const layer = { mesh: floor, alpha: .75, hidden: new Set(["unseen"]) };
  const overlay = { replaceAll: true, layers: [layer] };
  const plan = robotBodyFrame(camera(22), floor, overlay, traffic, robotDetailBudget.software, "seat-edge");
  const markers = plan.layers.get(layer);
  assert.ok(markers);
  assert.deepEqual([...new Set(markers.parts.map(part => part.id))].sort(), ["seat-edge", "seat-mid"]);
  assert.deepEqual([...markers.hidden].sort(), ["seat-edge", "seat-mid", "unseen"]);
  assert.deepEqual([...layer.hidden], ["unseen"]);
  const sources = new Set<object>(traffic);
  const expanded = drawn(plan).filter(part => !sources.has(part));
  assert.deepEqual([...new Set(expanded.map(part => part.id))].sort(), ["walk-large", "walk-mid"]);
  assert.deepEqual(drawn(plan).filter(part => sources.has(part)), traffic.slice(2));
  assert.equal(expanded.length + markers.parts.length, 4 * 5);
  const tied = ["a", "b", "c", "d", "e", "f"].reverse().map(id => walk(id));
  const result = robotBodyFrame(camera(20), cityMesh(), null, tied, robotDetailBudget.software);
  const tiedSources = new Set<object>(tied);
  assert.deepEqual(drawn(result).filter(part => tiedSources.has(part)).map(p => p.id), ["f", "e"]);
});

test("only the drawn floor range replaces its baked agent; a rider replaces its own seat on one carrier", () => {
  const scene = cityMesh();
  furnish(scene, "upper", 0);
  const first = scene.vertices.length / 6;
  furnish(scene, "lower", 1);
  const lower = { mesh: scene, alpha: 1, first }, upper = { mesh: scene, alpha: 0, end: first };
  const overlay = { replaceAll: true, layers: [lower, upper] };
  const [rider] = trafficInstances([{ id: "rider", mode: "cycle", at: [1, 0, 0], heading: .7 }]);
  assert.ok(rider?.body);
  rider.alpha = .5;
  const plan = robotBodyFrame(camera(24), scene, overlay, [rider], Infinity);
  assert.deepEqual([...plan.layers.get(lower)?.hidden ?? []], ["lower"]);
  assert.equal(plan.layers.has(upper), false);
  const parts = drawn(plan);
  assert.equal(parts.length, 6);
  assert.equal(parts[0]?.mesh, rider.body.carrierMesh);
  assert.deepEqual(parts.slice(1).map(p => p.at), Array(5).fill(rider.body.at));
  assert.ok(parts.every(part => part.alpha === .5));
  assert.ok(parts.slice(1).every(part => part.step === 0 && part.turn === rider.turn));
  assert.ok(!parts.some(part => part.mesh === rider.mesh));
});

test("only idle figures move with the observed clock and reduced motion holds their neutral pose", () => {
  const floor = cityMesh();
  furnish(floor, "librarian", .8);
  const traffic = trafficInstances([{ id: "on-foot", mode: "walk", moving: true, stride: 1, at: [0,0,0] },
    { id: "at-stop", mode: "walk", stage: "waiting", at: [1,0,0] }]);
  const layer = { mesh: floor, alpha: 1 }, overlay = { replaceAll: true, layers: [layer] };
  const run = (tick: number, reducedMotion = false) => robotBodyFrame(camera(26), floor, overlay, traffic, Infinity, null, {tick, reducedMotion});
  const morning = run(2.45), replay = run(2.45), evening = run(4.25), still = run(2.45, true);
  assert.ok(drawn(morning).filter(part => part.id === "on-foot").every(part => !part.deformation));
  assert.ok(drawn(morning).filter(part => part.id === "at-stop").every(part => part.deformation));
  const seat = (frame: BodyFrame<typeof layer>) => {
    const part = frame.layers.get(layer)?.parts[0];
    assert.ok(part);
    return part;
  };
  assert.deepEqual(seat(morning).deformation, seat(replay).deformation);
  assert.notDeepEqual(seat(morning).deformation, seat(evening).deformation);
  assert.equal(seat(morning).mesh, seat(evening).mesh);
  assert.equal(seat(still).deformation, undefined);
});

test("occupied vehicles expand into open chassis, seated riders and a translucent canopy", () => {
  const [bus] = trafficInstances([{ id: "bus-1", mode: "bus", service: "line-1", at: [0, 0, 0], heading: 0, passengers: ["alice", "bob"] }]);
  assert.ok(bus?.riders && bus.canopy);
  const far = drawn(robotBodyFrame(camera(12), cityMesh(), null, [bus], Infinity));
  assert.equal(far[0], bus, "the open bus chassis stays in the draw list");
  assert.equal(far.filter(p => p.id === "alice" || p.id === "bob").length, 2, "distant riders draw their seated fallback mesh");
  const farCanopy = far.find(p => p.id === "bus-1/canopy");
  assert.ok(farCanopy && farCanopy.alpha === bus.canopy.alpha);
  const near = drawn(robotBodyFrame(camera(48), cityMesh(), null, [bus], Infinity, "alice"));
  assert.equal(near.filter(p => p.id === "alice").length, 5, "close riders expand into detailed robot parts");
  assert.equal(near.filter(p => p.id === "bob").length, 5);
  const focusedCanopy = near.find(p => p.id === "bus-1/canopy");
  assert.ok(focusedCanopy && (focusedCanopy.alpha ?? 1) < bus.canopy.alpha, "following a rider makes the canopy clearer");
});

test("a real eye details each body by its own distance, not the view's one scale", () => {
  // At the origin looking along -z with 100 pixels of focal length: a body of scale 1 fills 24 pixels at 5 units.
  const eye = eyeCamera([0, .5, 0], 0, 0, 90, 200, 200);
  const traffic = trafficInstances([{ id: "near", at: [0, 0, -4], mode: "walk", scale: 1 }, { id: "far", at: [0, 0, -12], mode: "walk", scale: 1 }]);
  const items = drawn(robotBodyFrame(eye, cityMesh(), null, traffic, Infinity));
  // The near walker is replaced by its detailed parts; the far one stays its one plain figure.
  assert.ok(items.filter(item => item.id === "near").length > 1);
  assert.equal(items.filter(item => item.id === "far").length, 1);
});

test("the cook stays visible over the board when the stove position crosses the near plane", () => {
  const view = eyeCamera([0, .514, 0], .025, .372, 48, 1024, 712);
  const cook = walk("cook", 0, .713);
  assert.ok(cook.body);
  cook.at = [-.055, 0, .149];
  cook.turn = [.89735, -.44132];
  cook.body.rest = { kind: "stove", top: .375, front: .19 };
  const hand = view.project([-.005, .426, -.226]);
  assert.ok(hand.x > 0 && hand.x < view.w && hand.y > 0 && hand.y < view.h);
  assert.equal(view.project(cook.at).depth, -Infinity);
  assert.ok(drawn(robotBodyFrame(view, cityMesh(), null, [cook], Infinity)).length > 1);
  cook.at = [0, 0, 4];
  assert.deepEqual(drawn(robotBodyFrame(view, cityMesh(), null, [cook], Infinity)), [cook]);
});
