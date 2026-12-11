import { test } from "vitest";
import assert from "node:assert/strict";
import { bodyLookIds } from "@noopolis/model";
import { robotHardware, robotPillowHeight, robotSeatHeight } from "../layout/index.ts";
import { lookModel, type LookModel } from "./body-look-models.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { bedArea, seatArea } from "./look-rest.ts";
import { preloadBodyModels } from "./body-models.ts";
import { authoredSizes } from "./look-pets.ts";
import type { CityMesh } from "./city-mesh.ts";

type Point = readonly [number, number, number];

// Every point a body draws, in the anchor's metres (the furniture's frame), at both levels of detail.
const anchored = (meshes: readonly CityMesh[], scale: number): Point[] =>
  meshes.flatMap((mesh) => mesh.faces.flatMap((face) => face.points.map(([x = 0, y = 0, z = 0]): Point => [x * scale, y * scale, z * scale])));
const tolerance = .02;

// Seated: nothing sinks into the seat where the hips rest, something rests on it, and nothing reaches into the
// backrest or past the chair's sides below the seat.
function onSeat(points: readonly Point[], name: string): void {
  const hips = points.filter(([x, , z]) => x >= seatArea.back && x <= .12 && Math.abs(z) <= seatArea.half);
  assert.ok(hips.length, name + " has a body over the seat");
  const low = Math.min(...hips.map(([, y]) => y));
  assert.ok(low >= robotSeatHeight - tolerance, `${name} sinks into the seat: ${low.toFixed(3)}`);
  assert.ok(low <= robotSeatHeight + tolerance, `${name} floats over the seat: ${low.toFixed(3)}`);
  const back = Math.min(...points.filter(([, y]) => y >= robotSeatHeight).map(([x]) => x));
  assert.ok(back >= -.22, `${name} reaches into the backrest: ${back.toFixed(3)}`);
}

// Asleep: on the mattress (touching it, never below), nothing sinking into the pillow, inside the sleeper's lane.
function inBed(points: readonly Point[], name: string): void {
  const low = Math.min(...points.map(([, y]) => y));
  assert.ok(low >= -tolerance, `${name} sinks into the mattress: ${low.toFixed(3)}`);
  assert.ok(low <= tolerance, `${name} floats over the mattress: ${low.toFixed(3)}`);
  const pillow = points.filter(([x, , z]) => x >= bedArea.pillow + .05 && x <= .55 && Math.abs(z) <= .35);
  const sunk = Math.min(Infinity, ...pillow.map(([, y]) => y));
  assert.ok(sunk >= robotPillowHeight - tolerance, `${name} sinks into the pillow: ${sunk.toFixed(3)}`);
  const xs = points.map(([x]) => x), wide = Math.max(...points.map(([, , z]) => Math.abs(z)));
  assert.ok(Math.min(...xs) >= bedArea.toes - tolerance && Math.max(...xs) <= bedArea.crown + tolerance,
    `${name} leaves the bed lengthwise: ${Math.min(...xs).toFixed(2)} to ${Math.max(...xs).toFixed(2)}`);
  assert.ok(wide <= bedArea.half + tolerance, `${name} leaves the bed's lane: ${wide.toFixed(2)}`);
}

test("the classic robot meets the seat and the bed these checks hold every look to", () => {
  for (const id of ["r1", "r2", "r3", "r4"]) {
    const hardware = robotHardware(id);
    onSeat(anchored(detailedRobotParts(hardware, "seated"), 1), "robot " + id);
    inBed(anchored(detailedRobotParts(hardware, "sleeping"), 1), "robot " + id);
  }
});

function restsEveryLook(looks: readonly (typeof bodyLookIds)[number][]): void {
  for (const look of looks) {
    if (look === "robot") continue;
    for (let i = 0; i < 24; i++) for (const child of look === "person" ? [false, true] : [false]) {
      const id = look + "-" + i, name = `${look} ${id}${child ? " child" : ""}`;
      const seated = lookModel(look, id, "seated", child), sleeping = lookModel(look, id, "sleeping", child);
      assert.ok(seated && sleeping, name);
      assert.ok(seated.scale > 0 && sleeping.scale > 0, name + " has a size");
      if (look === "counter-bot") {
        const standing: LookModel = lookModel(look, id)!;
        for (const resting of [seated, sleeping]) {
          assert.equal(resting.scale, standing.scale);
          assert.deepEqual([resting.mid, ...resting.parts], [standing.mid, ...standing.parts]);
          assert.deepEqual(resting.near, standing.near);
        }
        continue;
      }
      for (const [level, meshes] of [["plain", [seated.mid, ...seated.parts]], ["near", seated.near]] as const)
        onSeat(anchored(meshes, seated.scale), name + " seated " + level);
      for (const [level, meshes] of [["plain", [sleeping.mid, ...sleeping.parts]], ["near", sleeping.near]] as const)
        inBed(anchored(meshes, sleeping.scale), name + " asleep " + level);
    }
  }
}

test("mobile looks fit their furniture and the counter robot stays on its base at both levels of detail", () => restsEveryLook(bodyLookIds));

test("the authored animals sit and sleep there too once their files are in", async () => {
  await preloadBodyModels(["far", ...Object.keys(authoredSizes), "birds", "birds-far"]);
  restsEveryLook(["dog", "cat", "horse", "pigeon", "gull"]);
});

test("the mobile machines fit their furniture with the authored joints", async () => {
  await preloadBodyModels(["automata", "automata-far"]);
  restsEveryLook(["coffee-bot", "android", "tin-bot", "delivery-bot", "drone", "robot-dog", "vacuum-bot", "hexapod", "patrol-bot"]);
});

test("resting bodies are never larger than their walking selves, and people keep their height on a chair", () => {
  for (const look of bodyLookIds) {
    if (look === "robot") continue;
    const standing = lookModel(look, "size-1"), seated = lookModel(look, "size-1", "seated");
    assert.ok(standing && seated);
    assert.ok(seated.scale <= standing.scale + .03, look + " grows when it sits");
    if (look === "person" || look === "android" || look === "tin-bot")
      assert.ok(Math.abs(seated.scale - standing.scale) <= .03, look + " keeps its height seated");
  }
});
