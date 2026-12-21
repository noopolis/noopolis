import assert from "node:assert/strict";
import { test } from "vitest";
import { detailedRobotParts, robotSeatHeight } from "./robot-body.ts";
import { preloadBodyModels } from "./body-models.ts";
import type { CityMesh, Posture } from "./city-mesh.ts";
import { robotHardware } from "../layout/index.ts";
import type { RobotHardware } from "../layout/index.ts";

const sample = robotHardware("spindle-003");
const triangles = (mesh: CityMesh): number => mesh.vertices.length / 18;
const points = (mesh: CityMesh): (readonly number[])[] => mesh.faces.flatMap(face => face.points);
// The five parts of a body: chassis, helmet, face, ears and aerial.
function parts(hardware: RobotHardware, posture?: Posture): readonly [CityMesh, CityMesh, CityMesh, CityMesh, CityMesh] {
  const [body, head, face, ears, aerial] = detailedRobotParts(hardware, posture);
  assert.ok(body && head && face && ears && aerial);
  return [body, head, face, ears, aerial];
}
const tinted = (face: object): boolean => "tint" in face && typeof face.tint === "number" && face.tint > 0;

test("the approved cast keeps its twin lenses, signal display, dot matrix and antenna count", () => {
  const cast: [string, number, number][] = [["spindle-003", 2, 1], ["dimple-008", 30, 2], ["patch-004", 15, 3]];
  for (const [id, emitterCount, antennaCount] of cast) {
    const [body, head, face, ears, aerial] = parts(robotHardware(id));
    assert.equal(face.faces.filter(f => f.paint.emissive).length, emitterCount);
    assert.equal(triangles(aerial), antennaCount * 80);
    assert.ok(Math.min(...points(face).map(([x = 0]) => x)) > .12, "the face looks along +X");
    for (const mesh of [body, head, ears]) {
      assert.ok(mesh.faces.some(tinted), "enamel carries an instance colour in software");
      assert.ok(mesh.vertices.some((v, i) => i % 6 === 3 && v < 0), "enamel carries an instance colour in WebGL");
    }
    for (const mesh of [body, head, face, ears, aerial]) {
      assert.ok(points(mesh).every(p => Math.hypot(...p) < (mesh.radius ?? 0)), "the culling radius contains the model");
    }
  }
});

test("agents share components and assemblies across finishes, hardware and postures", () => {
  const standing = parts(sample);
  assert.equal(detailedRobotParts({ ...sample, finish: sample.finish + 1 }), detailedRobotParts(sample));
  assert.equal(detailedRobotParts({ ...sample }), detailedRobotParts(sample));
  const otherAerial = parts({ ...sample, aerial: (sample.aerial + 1) % 7 });
  assert.notEqual(otherAerial[4], standing[4]);
  for (let i = 0; i < 4; i++) assert.equal(otherAerial[i], standing[i]);
  const otherFace = parts({ ...sample, display: "matrix" });
  assert.notEqual(otherFace[2], standing[2]);
  for (const i of [0, 1, 3, 4]) assert.equal(otherFace[i], standing[i]);
  for (const posture of ["working", "seated", "riding"] as const) {
    const posed = parts(sample, posture);
    assert.equal(detailedRobotParts({ ...sample }, posture), detailedRobotParts(sample, posture));
    assert.notEqual(posed[0], standing[0]);
    for (let i = 1; i < standing.length; i++) assert.equal(posed[i], standing[i]);
  }
});

test("sitting bends the thigh forward and drops the shin to the boot below the knee", () => {
  const standing = points(parts(sample)[0]);
  const seated = points(parts(sample, "seated")[0]);
  const toe = (body: (readonly number[])[]): number => Math.max(...body.filter(([, y = 0]) => y < .11).map(([x = 0]) => x));
  assert.ok(Math.abs(toe(standing) - .173) < .001);
  assert.ok(Math.abs(toe(seated) - .393) < .001);
  assert.ok(seated.some(([x = 0, y, z = 0]) => x < 0 && y === .430 && z > .14), "upper thigh at the hip");
  assert.ok(seated.some(([x = 0, y = 0]) => x > .26 && Math.abs(y - .36) < .001), "forward knee joint");
  assert.ok(seated.some(([x = 0, y = 0]) => x > .225 && Math.abs(y - .10) < .001), "shin meets the boot");
  assert.equal(Math.min(...seated.map(([, y = 0]) => y)), .012);
  const seat = parts(sample, "seated")[0].faces.find(face =>
    face.points.length === 10 && face.points.every(([, y]) => y === robotSeatHeight));
  assert.ok(seat, "the seat contact is an actual horizontal face under the pelvis");
});

test("working and riding wrists reach the worktop and grips at their specific heights", () => {
  const body = (pose: Posture): (readonly number[])[] => points(parts(sample, pose)[0]);
  const ends = (pose: Posture): (readonly number[])[] => body(pose).filter(([x = 0]) => x > .46);
  assert.equal(ends("standing").length, 0);
  for (const pose of ["seated", "working", "riding"] as const) {
    const wrists = ends(pose), height = pose === "riding" ? .509 : .776;
    assert.ok(wrists.length > 0);
    assert.ok(wrists.every(([, y = 0]) => Math.abs(y - height) < .04));
    assert.ok(wrists.some(([, , z = 0]) => z < -.16) && wrists.some(([, , z = 0]) => z > .16));
  }
  const feet = (pose: Posture): (readonly number[])[] => body(pose).filter(([, y = 0]) => y < .11);
  assert.deepEqual(feet("working"), feet("standing"));
  assert.deepEqual(feet("riding"), feet("seated"));
});

test("a robot bending its legs to sit blends from standing to seated, wearing a look with nothing on", async () => {
  await preloadBodyModels(["robot", "robot-far"]);
  const chassis = (posture: Posture, bend?: number) => points(detailedRobotParts(sample, posture, undefined, false, {}, true, bend)[0]!);
  const [standing, seated, half] = [chassis("standing"), chassis("seated"), chassis("seated", .5)];
  assert.equal(half.length, standing.length);
  const apart = (a: (readonly number[])[], b: (readonly number[])[]) => Math.max(...a.map((p, i) => Math.hypot(p[0]! - b[i]![0]!, p[1]! - b[i]![1]!, p[2]! - b[i]![2]!)));
  const whole = apart(standing, seated);
  assert.ok(whole > .1, "standing and seated legs differ");
  assert.ok(apart(half, standing) > whole * .3 && apart(half, seated) > whole * .3, "half bent lies between them");
  assert.ok(apart(half, standing) < whole * .7 && apart(half, seated) < whole * .7);
});
