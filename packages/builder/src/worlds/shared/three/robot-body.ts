// @ts-nocheck
import { cityMesh } from "./city-mesh.ts";
import { drawChassis } from "./robot-body-chassis.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";
import { drawAerial, drawEars, drawFace, drawHelmet } from "./robot-body-head.ts";
import { sleepingRobotParts } from "./robot-body-sleep.ts";

export { robotSeatHeight } from "./robot-body-chassis.ts";
export { robotPillowHeight, robotPillowOffset, simpleSleepingRobot } from "./robot-body-sleep.ts";

const chassis = new Map(), helmets = new Map(), faces = new Map(), ears = new Map(), aerials = new Map();
const assemblies = new Map();
const postures = new Set(["standing", "seated", "working", "riding"]);

function part(cache, key, draw, ...args) {
  if (!cache.has(key)) {
    const mesh = cityMesh();
    draw(mesh, ...args);
    cache.set(key, finishTintedMesh(mesh, 1.38));
  }
  return cache.get(key);
}

// Upright poses share a ground origin, face +X and only change the chassis.
// Sleepers lie on their mattress with the head toward +X. All finishes travel
// as instance colours.
export function detailedRobotParts(hardware, posture = "standing") {
  if (posture === "sleeping") return sleepingRobotParts(detailedRobotParts(hardware));
  if (!postures.has(posture)) posture = "standing";
  const { head, display, eye, aerial } = hardware;
  const body = posture + "/" + hardware.chassis;
  const square = head === 1, twin = head === 2 && display === "optics";
  const face = [square, twin, display, eye].join("/");
  const ear = square + "/" + (hardware.ears === 2);
  const key = [body, head, face, ear, aerial].join("/");
  if (!assemblies.has(key)) {
    assemblies.set(key, Object.freeze([
      part(chassis, body, drawChassis, hardware.chassis, posture),
      part(helmets, head, drawHelmet, head),
      part(faces, face, drawFace, hardware),
      part(ears, ear, drawEars, hardware),
      part(aerials, aerial, drawAerial, aerial),
    ]));
  }
  return assemblies.get(key);
}
