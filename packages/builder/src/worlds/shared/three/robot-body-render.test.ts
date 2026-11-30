// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMesh } from "./city-mesh.ts";
import { robotHardware } from "../layout/robot-hardware.ts";
import { robotBodyFrame, robotDetailBudget } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

function camera(scale) {
  return { w: 200, h: 200, scale, down: [0, -1, 0],
    project: ([x, y, z]) => ({ x: 100 + x * scale, y: 100 - y * scale, depth: z }) };
}
const walk = (id, x = 0, scale = 1) => trafficInstances([{ id, at: [x, 0, 0], mode: "walk", scale }])[0];
function furnish(mesh, id, x) {
  const body = { id, at: [x, 0, 0], heading: 0, scale: 1, posture: "seated", ink: [1, 0, 0], hardware: robotHardware(id) };
  mesh.robotBodies.push(body);
  mesh.figure(id);
  mesh.box(x, 0, 0, .5, 1, .5, "#338866");
  mesh.figure(null);
  return body;
}

test("far, offscreen and absent bodies never ask for detailed geometry", () => {
  const floor = cityMesh(), closed = furnish(floor, "away", 0);
  const traffic = [walk("walker"), walk("offscreen", 40), walk("north", 0)];
  traffic[2].at = [0, 40, 0];
  const near = camera(20), layer = { mesh: floor, alpha: 1, hidden: new Set(["away"]) };
  for (const body of [closed, ...traffic.map(item => item.body)])
    Object.defineProperty(body, "hardware", { get() { throw Error("materialized an unseen actor"); } });
  const overlay = { replaceAll: true, layers: [layer] };
  assert.equal(robotBodyFrame(camera(19.9), floor, overlay, traffic, Infinity).traffic, traffic);
  traffic.shift();
  assert.equal(robotBodyFrame(near, floor, overlay, traffic, Infinity).traffic, traffic);
  assert.equal(robotBodyFrame(near, floor, overlay, traffic, Infinity).layers.size, 0);
});

test("the software budget ranks moving and furnished agents together and gives the selected agent priority", () => {
  const floor = cityMesh();
  for (const [id, x] of [["seat-mid", .5], ["seat-edge", 3.8], ["unseen", 0]]) furnish(floor, id, x);
  const traffic = [walk("walk-mid", .2), walk("walk-large", 2, 1.2), walk("walk-edge", 3), walk("walk-far", 30)];
  const layer = { mesh: floor, alpha: .75, hidden: new Set(["unseen"]) };
  const overlay = { replaceAll: true, layers: [layer] };
  const plan = robotBodyFrame(camera(22), floor, overlay, traffic, robotDetailBudget.software, "seat-edge");
  const markers = plan.layers.get(layer);
  assert.deepEqual([...new Set(markers.parts.map(part => part.id))].sort(), ["seat-edge", "seat-mid"]);
  assert.deepEqual([...markers.hidden].sort(), ["seat-edge", "seat-mid", "unseen"]);
  assert.deepEqual([...layer.hidden], ["unseen"]);
  const expanded = plan.traffic.filter(part => !traffic.includes(part));
  assert.deepEqual([...new Set(expanded.map(part => part.id))].sort(), ["walk-large", "walk-mid"]);
  assert.deepEqual(plan.traffic.filter(part => traffic.includes(part)), traffic.slice(2));
  assert.equal(expanded.length + markers.parts.length, 4 * 5);
  const tied = ["a", "b", "c", "d", "e", "f"].reverse().map(id => walk(id));
  const result = robotBodyFrame(camera(20), cityMesh(), null, tied, robotDetailBudget.software);
  assert.deepEqual(result.traffic.filter(part => tied.includes(part)).map(p => p.id), ["f", "e"]);
});

test("only the drawn floor range replaces its baked agent; a rider replaces its own seat on one carrier", () => {
  const scene = cityMesh();
  furnish(scene, "upper", 0);
  const first = scene.vertices.length / 6;
  furnish(scene, "lower", 1);
  const lower = { mesh: scene, alpha: 1, first }, upper = { mesh: scene, alpha: 0, end: first };
  const overlay = { replaceAll: true, layers: [lower, upper] };
  const rider = trafficInstances([{ id: "rider", mode: "cycle", at: [1, 0, 0], heading: .7 }])[0];
  rider.alpha = .5;
  const plan = robotBodyFrame(camera(24), scene, overlay, [rider], Infinity);
  assert.deepEqual([...plan.layers.get(lower).hidden], ["lower"]);
  assert.equal(plan.layers.has(upper), false);
  assert.equal(plan.traffic.length, 6);
  assert.equal(plan.traffic[0].mesh, rider.body.carrierMesh);
  assert.deepEqual(plan.traffic.slice(1).map(p => p.at), Array(5).fill(rider.body.at));
  assert.ok(plan.traffic.every(part => part.alpha === .5));
  assert.ok(plan.traffic.slice(1).every(part => part.step === 0 && part.turn === rider.turn));
  assert.ok(!plan.traffic.some(part => part.mesh === rider.mesh));
});

test("only idle figures move with the observed clock and reduced motion holds their neutral pose", () => {
  const floor = cityMesh();
  furnish(floor, "librarian", .8);
  const traffic = trafficInstances([{ id: "on-foot", mode: "walk", moving: true, stride: 1, at: [0,0,0] },
    { id: "at-stop", mode: "walk", stage: "waiting", at: [1,0,0] }]);
  const layer = { mesh: floor, alpha: 1 }, overlay = { replaceAll: true, layers: [layer] };
  const run = (tick, reducedMotion = false) => robotBodyFrame(camera(26), floor, overlay, traffic, Infinity, null, {tick, reducedMotion});
  const morning = run(2.45), replay = run(2.45), evening = run(4.25), still = run(2.45, true);
  assert.ok(morning.traffic.filter(part => part.id === "on-foot").every(part => !part.deformation));
  assert.ok(morning.traffic.filter(part => part.id === "at-stop").every(part => part.deformation));
  const seat = frame => frame.layers.get(layer).parts[0];
  assert.deepEqual(seat(morning).deformation, seat(replay).deformation);
  assert.notDeepEqual(seat(morning).deformation, seat(evening).deformation);
  assert.equal(seat(morning).mesh, seat(evening).mesh);
  assert.equal(seat(still).deformation, undefined);
});
