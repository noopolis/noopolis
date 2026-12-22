import assert from "node:assert/strict";
import { test } from "vitest";
import { robotEnamel, robotHardware, robotPillowHeight, robotSeatHeight } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { materialRgb, type CityMesh } from "./city-mesh.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { trafficInstances } from "./traffic-models.ts";

const points = (mesh: CityMesh) => mesh.faces.flatMap((face) => face.points);
const files = ["robot", "robot-far"];

test("the ridden horse uses its authored skin and leaves the enamel for the rider", async () => {
  await preloadBodyModels(["far", "robot-far"]);
  const [horse] = trafficInstances([{ id: "spindle-003", mode: "horse", at: [0, 0, 0] }]);
  const mount = horse?.body?.carrierMesh;
  assert.ok(mount && mount.faces.length > 200 && mount.faces.length < 420);
  assert.ok(mount.faces.every((face) => !("tint" in face)));
  assert.ok(horse?.mesh.faces.some((face) => "tint" in face));
});

test("distant riders meet the same saddle as close riders", async () => {
  await preloadBodyModels(files);
  for (const mode of ["cycle", "cart", "horse"]) {
    const [item] = trafficInstances([{ id: "spindle-003", mode, at: [0, 0, 0] }]);
    const seat = item?.body?.at;
    assert.ok(item && seat, mode);
    const height = seat[1]! + robotSeatHeight;
    const pad = item.mesh.faces.find((face) => face.points.every(([x, y]) =>
      Math.abs(y! - height) < .00005 && Math.abs(x! - seat[0]!) < .12));
    assert.ok(pad, mode);
  }
});

test("authored shells share geometry across enamel colours and keep the seeded displays and aerials", async () => {
  await preloadBodyModels(files);
  for (const [id, lights, stems] of [["spindle-003", 2, 1], ["dimple-008", 30, 2], ["patch-004", 15, 3]] as const) {
    const hardware = robotHardware(id);
    const [walker] = trafficInstances([{ id, mode: "walk", at: [0, 0, 0] }]);
    assert.deepEqual(walker?.body?.hardware, hardware);
    assert.deepEqual(walker?.ink, materialRgb(robotEnamel(hardware)));
    const parts = detailedRobotParts(hardware);
    assert.equal(detailedRobotParts({ ...hardware, finish: (hardware.finish + 1) % 9 }), parts);
    assert.equal(parts[2]?.faces.filter((face) => face.paint.emissive).length, lights);
    assert.equal(parts[4]?.vertexCount, stems * 240);
    for (const index of [0, 1, 3]) {
      const mesh = parts[index]!;
      assert.ok(mesh.normals && mesh.faces.some((face) => "tint" in face));
      assert.ok(mesh.vertices.some((value, offset) => offset % 6 === 3 && value < 0));
    }
    assert.ok(walker && walker.mesh.vertexCount / 3 < 320);
    assert.ok(parts[0]!.vertexCount > walker.mesh.vertexCount * 8);
  }
});

test("both machine levels keep the seat, pillow, grips and carrying hand in the same frame", async () => {
  await preloadBodyModels(files);
  for (const close of [true, false]) {
    const hardware = robotHardware("maya");
    const posed = (posture: "seated" | "riding" | "sleeping" | "working") =>
      detailedRobotParts(hardware, posture, undefined, false, undefined, close);
    const seat = posed("seated")[0]!;
    const bottom = points(seat).filter(([ahead]) => ahead! < 0);
    assert.ok(Math.abs(Math.min(...bottom.map((point) => point[1]!)) - robotSeatHeight) < .00005);
    assert.ok(seat.faces.some((face) => face.points.every((point) => Math.abs(point[1]! - robotSeatHeight) < .00005)));
    const head = points(posed("sleeping")[1]!);
    assert.ok(Math.abs(Math.min(...head.map((point) => point[1]!)) - robotPillowHeight) < .00005);
    for (const pose of ["working", "riding"] as const) {
      const end = points(posed(pose)[0]!).filter(([ahead]) => ahead! > .41);
      assert.ok(end.some(([, height]) => Math.abs(height! - (pose === "working" ? .776 : .509)) < .04));
    }
    const carrying = detailedRobotParts(hardware, "standing", undefined, false, { carry: "basket" }, close);
    assert.ok(carrying[5]?.faces.length);
  }
});

test("relaxed bench-seated robots rest hands over thighs instead of holding empty arms straight ahead", async () => {
  await preloadBodyModels(files);
  const hardware = robotHardware("maya");
  const desk = detailedRobotParts(hardware, "seated", undefined, false, undefined, true, undefined, false)[0]!;
  const relaxed = detailedRobotParts(hardware, "seated", undefined, false, undefined, true, undefined, true)[0]!;
  const deskArmReach = Math.max(...points(desk).filter(([, y]) => y! > 0.55 && y! < 0.85).map(([x]) => x!));
  const relaxedArmReach = Math.max(...points(relaxed).filter(([, y]) => y! > 0.55 && y! < 0.85).map(([x]) => x!));
  assert.ok(deskArmReach > 0.40, `expected desk seated arms ahead (${deskArmReach.toFixed(3)})`);
  assert.ok(relaxedArmReach < 0.28, `expected relaxed seated arms down over thighs, got ${relaxedArmReach.toFixed(3)}`);
});
