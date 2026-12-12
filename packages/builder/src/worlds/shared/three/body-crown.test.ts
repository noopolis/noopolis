import assert from "node:assert/strict";
import { test } from "vitest";
import type { BodyLookId } from "@noopolis/model";
import { robotHardware, trafficPoint, type Point, type TrafficPlacement } from "../layout/index.ts";
import { bodyCrowns, modelCrown, placedCrown } from "./body-crown.ts";
import { lookModel, lookPose, restingSize } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { detailedRobotParts } from "./robot-body.ts";

// A body's head in the world: the drawn head parts, placed as the painters place them.
function headBox(meshes: readonly CityMesh[], placement: TrafficPlacement): { centre: Point; top: number } {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
  for (const mesh of meshes) for (const face of mesh.faces) for (const point of face.points) {
    const [x, y, z] = trafficPoint(point, placement);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y);
  }
  return { centre: [(x0 + x1) / 2, 0, (z0 + z1) / 2], top };
}
const at: Point = [12, 3, -7], heading = 2.1, turn = [Math.cos(heading), Math.sin(heading)] as const;
const flat = (a: Point, b: Point): number => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
// The offset the tags used before: straight up from the body's anchor, a fixed lift whatever the body.
const oldAnchor = (posture: string, scale: number): Point => [at[0] ?? 0, (at[1] ?? 0) + (posture === "sleeping" ? .55 : 1.25) * scale, at[2] ?? 0];

const walker = (look: BodyLookId, id: string, posture: "standing" | "seated" | "sleeping", child = false) => {
  const model = lookModel(look, id, lookPose(posture), child);
  assert.ok(model);
  const scale = 1.1 * model.scale;
  return { model, item: { id, mode: "walk", at, scale, turn, step: 0, heading, mesh: model.mid, body: { id, look: model } } };
};

test("a person's name stands centred over the top of the head, standing, seated, asleep and as a child", () => {
  for (const [posture, child] of [["standing", false], ["seated", false], ["standing", true], ["seated", true]] as const) {
    const { model, item } = walker("person", "ana", posture, child);
    const crown = bodyCrowns([item], [], undefined)("ana");
    assert.ok(crown, posture);
    // The first part after the body is the head; hair and a hat sit on it.
    const head = headBox([model.parts[0] ?? cityMesh()], item), hair = headBox(model.parts.slice(0, 3), item);
    assert.ok(flat(crown, head.centre) < .06 * item.scale, `${posture}${child ? " child" : ""}: centred over the head, off by ${flat(crown, head.centre)}`);
    assert.ok(crown[1] >= head.top - .02 && crown[1] <= hair.top + .02, `${posture}: at the top of the head (${crown[1]} vs ${head.top})`);
    if (posture === "standing") assert.ok(Math.abs((oldAnchor(posture, item.scale / model.scale)[1] ?? 0) - head.top) > .08,
      `${child ? "child" : "adult"}: the old fixed lift misses the top of a standing head, so this check fails with it`);
  }
});

test("a sleeper's, a dog's and a cat's names stand over the head end, not over the middle", () => {
  for (const [look, posture] of [["person", "sleeping"], ["dog", "standing"], ["dog", "sleeping"], ["cat", "standing"], ["cat", "sleeping"]] as const) {
    const { model, item } = walker(look, look + "-1", posture);
    const crown = bodyCrowns([item], [], undefined)(look + "-1");
    assert.ok(crown);
    // Along the body's heading, the head is in its front fifth.
    let front = -Infinity, back = Infinity, top = -Infinity;
    for (const mesh of [model.mid, ...model.parts]) for (const face of mesh.faces) for (const point of face.points) {
      const [x, y, z] = trafficPoint(point, item), along = (x - (at[0] ?? 0)) * turn[0] + (z - (at[2] ?? 0)) * turn[1];
      front = Math.max(front, along); back = Math.min(back, along); top = Math.max(top, y);
    }
    const along = ((crown[0] ?? 0) - (at[0] ?? 0)) * turn[0] + ((crown[2] ?? 0) - (at[2] ?? 0)) * turn[1];
    assert.ok(along > front - (front - back) * .25, `${look} ${posture}: over the head end (${along} in ${back}..${front})`);
    assert.ok(crown[1] > (at[1] ?? 0) && crown[1] <= top + 1e-6, `${look} ${posture}: on the body's head, not in the air`);
    const old = oldAnchor(posture, 1.1);
    assert.ok(Math.hypot(flat(old, crown), (old[1] ?? 0) - crown[1]) > .1, `${look} ${posture}: the old fixed lift is off the head`);
  }
});

test("a robot's name stands over its head, seated at its place and walking", () => {
  const body = { id: "crema", hardware: robotHardware("crema"), ink: [1, 1, 1], heading, scale: 1.1, at, posture: "seated" as const };
  const floor = cityMesh();
  floor.robotBodies.push(body);
  const crown = bodyCrowns([], [floor], undefined)("crema");
  assert.ok(crown);
  const parts = detailedRobotParts(body.hardware, "seated"), placement = { at, scale: 1.1, turn, step: 0 };
  const whole = headBox(parts, placement), head = headBox(parts.slice(1, 5), placement);
  assert.ok(flat(crown, head.centre) < .08, "centred over the robot's head");
  assert.ok(Math.abs(crown[1] - whole.top) < .02, "at its top");
});

test("a small seated robot's name reads the far parts drawn for it and builds no close ones", async () => {
  await preloadBodyModels(["robot", "robot-far"]);
  const body = { id: "nube", hardware: robotHardware("nube"), ink: [1, 1, 1], heading, scale: 1, at, posture: "seated" as const };
  const floor = cityMesh();
  floor.robotBodies.push(body);
  // Looking down from far off: the robot is some 12 pixels tall, past the near swap and far short of a close-up.
  const camera = { down: [0, -1, 0] as const, scale: 10, perspective: undefined, project: (p: Point) => ({ x: p[0] ?? 0, y: -(p[1] ?? 0), depth: 0 }) };
  const far = detailedRobotParts(body.hardware, "seated", undefined, false, undefined, false);
  const close = detailedRobotParts(body.hardware, "seated"), placement = { at, scale: 1, turn, step: 0 };
  const read = (parts: readonly CityMesh[]): Point => placedCrown(modelCrown(parts, "up"), placement, camera);
  assert.notDeepEqual(read(far), read(close), "the two models' heads read apart");
  assert.deepEqual(bodyCrowns([], [floor], undefined, undefined, camera)("nube"), read(far), "the far head the painter draws");
});

test("a seated person at their place takes the same anchor as the drawn body, sized to the furniture", () => {
  const floor = cityMesh();
  floor.robotBodies.push({ id: "mara", hardware: robotHardware("mara"), ink: [1, 1, 1], heading, scale: 1, at, posture: "seated" });
  const looks = Object.assign((): BodyLookId => "person", { profile: () => undefined });
  const crown = bodyCrowns([], [floor], looks)("mara");
  const model = lookModel("person", "mara", "seated");
  assert.ok(crown && model);
  const head = headBox([model.parts[0] ?? cityMesh()], { at, scale: restingSize(model, 1), turn, step: 0 });
  assert.ok(flat(crown, head.centre) < .06, "centred over the head on the sofa");
  assert.ok(flat(oldAnchor("seated", 1), head.centre) > .06 || Math.abs((oldAnchor("seated", 1)[1] ?? 0) - head.top) > .08);
});

test("a walking body's crown moves with its stride in the same frame", () => {
  const { item } = walker("person", "walker", "standing");
  const still = bodyCrowns([item], [], undefined)("walker"), stepping = bodyCrowns([{ ...item, step: .7 }], [], undefined)("walker");
  assert.ok(still && stepping);
  assert.ok(Math.abs(still[1] - stepping[1]) < .1, "the head bobs a little, never jumps");
});

test("seen by a camera, the name stands just above the head's outline on screen, even looking straight down", () => {
  for (const tilt of [.5, 1.1, Math.PI / 2]) for (const posture of ["standing", "seated"] as const) {
    const { model, item } = walker("person", "kim", posture);
    // An eye looking down by `tilt`, as sceneCamera's axes give it: screen y runs along `down`.
    const yaw = .8, right = [Math.cos(yaw), 0, -Math.sin(yaw)] as const;
    const down = [Math.sin(yaw) * Math.sin(tilt), -Math.cos(tilt), Math.cos(yaw) * Math.sin(tilt)] as const;
    const dot = (p: Point, v: readonly number[]): number => (p[0] ?? 0) * (v[0] ?? 0) + (p[1] ?? 0) * (v[1] ?? 0) + (p[2] ?? 0) * (v[2] ?? 0);
    // Far enough that the body draws its plain model and parts (robot-body-render.ts), whose head the check reads.
    const camera = { down, scale: 10, perspective: undefined, project: (p: Point) => ({ x: dot(p, right), y: dot(p, down), depth: 0 }) };
    const crown = bodyCrowns([item], [], undefined, undefined, camera)("kim");
    assert.ok(crown);
    let top = Infinity, x0 = Infinity, x1 = -Infinity;
    // The head and the hair on it.
    for (const mesh of model.parts.slice(0, 2)) for (const face of mesh.faces) for (const point of face.points) {
      const { x, y } = camera.project(trafficPoint(point, item));
      top = Math.min(top, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    }
    const seen = camera.project(crown), label = `${posture} at tilt ${tilt.toFixed(2)}`;
    assert.ok(seen.y <= top + .005 && seen.y >= top - .12 * item.scale, `${label}: at the head's top on screen (${seen.y} vs ${top})`);
    assert.ok(Math.abs(seen.x - (x0 + x1) / 2) < .06 * item.scale, `${label}: centred over the head on screen`);
  }
});
