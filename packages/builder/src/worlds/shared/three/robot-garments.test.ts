import assert from "node:assert/strict";
import { test } from "vitest";
import { outfitIds } from "@noopolis/model";
import { detailedRobotParts } from "./robot-body.ts";
import type { CityMesh, Posture } from "./city-mesh.ts";
import { robotHardware } from "../layout/index.ts";

const postures: Posture[] = ["standing", "seated", "working", "riding", "sleeping"];
const hardware = robotHardware("spindle-003");
const faces = (parts: readonly CityMesh[]): number => parts.reduce((sum, mesh) => sum + mesh.faces.length, 0);
const top = (mesh: CityMesh): number => Math.max(...mesh.faces.flatMap((face) => face.points.map(([, y = 0]) => y)));

test("every outfit dresses a body in every posture, and a plain or missing outfit keeps the bare robot", () => {
  for (const posture of postures) {
    const bare = detailedRobotParts(hardware, posture);
    assert.equal(detailedRobotParts(hardware, posture, "plain"), bare, "plain is the bare robot");
    for (const outfit of outfitIds) {
      if (outfit === "plain") continue;
      const dressed = detailedRobotParts(hardware, posture, outfit);
      assert.equal(dressed.length, bare.length, "clothes join the chassis and helmet parts, so the body still has five parts");
      assert.ok(faces(dressed) > faces(bare), outfit + " adds clothes when " + posture);
      assert.equal(detailedRobotParts(hardware, posture, outfit), dressed, "dressed bodies are cached");
      // The face and its lenses are never covered: those parts are shared with the bare robot.
      assert.equal(dressed[2], bare[2]);
    }
  }
});

test("clothes stay inside the robot's reach and headwear sits above the visor", () => {
  for (const outfit of outfitIds) {
    const [body, head] = detailedRobotParts(hardware, "standing", outfit);
    assert.ok(body && head);
    for (const face of body.faces) for (const [x = 0, y = 0, z = 0] of face.points)
      assert.ok(Math.abs(x) < .45 && y >= 0 && y < 1 && Math.abs(z) < .45, outfit + " keeps its clothes on the body");
    assert.ok(top(head) < 1.25, outfit + " headwear stays low on the helmet");
  }
  const [, wreath] = detailedRobotParts(hardware, "standing", "toga-praetexta"), [, bare] = detailedRobotParts(hardware, "standing");
  assert.ok(wreath && bare && wreath.faces.length > bare.faces.length, "the toga praetexta comes with a laurel wreath");
  // The helmet is drawn first, so the faces after the bare helmet's are the leaves.
  const leaves = (wreath?.faces ?? []).slice(bare?.faces.length).flatMap((face) => face.points.map(([, y = 0]) => y));
  assert.ok(Math.min(...leaves) > 1, "the wreath's leaves sit above the face display");
});

test("toga sash faces stay shaded like cloth instead of flat 1.0 white", () => {
  const [dressed] = detailedRobotParts(hardware, "standing", "toga");
  const [bare] = detailedRobotParts(hardware, "standing");
  assert.ok(dressed && bare);
  const sashFaces = dressed.faces.slice(bare.faces.length).filter((face) =>
    face.points.length >= 4
    && face.points.every(([, y = 0]) => y >= 0.43 && y <= 0.8)
    && face.points.some(([x = 0]) => Math.abs(x) > 0.198));
  assert.ok(sashFaces.length >= 2, `toga has shaded front and back sash quads, got ${sashFaces.length}`);
  const maxRed = Math.max(...sashFaces.map((face) => face.paint.rgb[0]));
  assert.ok(maxRed < 215, `expected shaded toga sash red channel below 215 (raw wool is 233), got ${maxRed}`);
});
