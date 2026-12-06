import type { OutfitId } from "@noopolis/model";
import { cityMesh } from "./city-mesh.ts";
import type { CityMesh, MeshSink, Posture } from "./city-mesh.ts";
import type { Chassis, RobotHardware } from "../layout/robot-hardware.ts";
import { drawChassis } from "./robot-body-chassis.ts";
import { drawTourGuideFlag, finishTintedMesh } from "./robot-body-geometry.ts";
import { drawAerial, drawEars, drawFace, drawHelmet, helmetWidth } from "./robot-body-head.ts";
import { sleepingRobotParts } from "./robot-body-sleep.ts";
import { drawGarment, drawHeadwear, outfitHeadwear } from "./robot-garments.ts";

export { robotPillowHeight, robotPillowOffset, robotSeatHeight } from "../layout/robot-measures.ts";
export { simpleSleepingRobot } from "./robot-body-sleep.ts";

type PartCache<K> = Map<K, CityMesh>;
const chassis: PartCache<string> = new Map(), helmets: PartCache<string> = new Map(), faces: PartCache<string> = new Map();
const ears: PartCache<string> = new Map(), aerials: PartCache<number> = new Map();
const assemblies = new Map<string, readonly CityMesh[]>();
let guideFlagMesh: CityMesh | undefined;
function guideFlagPart(): CityMesh {
  if (!guideFlagMesh) {
    const mesh = cityMesh();
    drawTourGuideFlag(mesh);
    guideFlagMesh = finishTintedMesh(mesh, 2.2);
  }
  return guideFlagMesh;
}
const postures = new Set(["standing", "seated", "working", "riding"]);
const chassisTrim: Readonly<Record<Chassis, number>> = { scout: .84, standard: 1, armoured: 1.13 };

function part<K, A extends unknown[]>(cache: PartCache<K>, key: K, draw: (mesh: MeshSink, ...args: A) => void,
  ...args: A): CityMesh {
  let built = cache.get(key);
  if (!built) {
    const mesh = cityMesh();
    draw(mesh, ...args);
    built = finishTintedMesh(mesh, 1.38);
    cache.set(key, built);
  }
  return built;
}

// The chassis and its clothes are one part, so a garment moves exactly as the body under it.
function dressedChassis(mesh: MeshSink, kind: Chassis, posture: Posture, outfit: OutfitId | undefined): void {
  drawChassis(mesh, kind, posture);
  if (outfit) drawGarment(mesh, outfit, posture, chassisTrim[kind]);
}

// Headwear turns with the helmet it sits on.
function dressedHelmet(mesh: MeshSink, head: number, outfit: OutfitId | undefined): void {
  drawHelmet(mesh, head);
  const wear = outfitHeadwear(outfit);
  if (wear) drawHeadwear(mesh, wear, helmetWidth(head));
}

// Upright poses share a ground origin, face +X and only change the chassis.
// Sleepers lie on their mattress with the head toward +X. All finishes travel
// as instance colours. An outfit (a skin's dress for the agent) adds clothes; without one the robot is bare.
export function detailedRobotParts(hardware: RobotHardware, posture: Posture = "standing", outfit?: OutfitId, guide = false): readonly CityMesh[] {
  if (posture === "sleeping") return sleepingRobotParts(detailedRobotParts(hardware, "standing", outfit));
  if (!postures.has(posture)) posture = "standing";
  const { head, display, eye, aerial } = hardware;
  const dress = outfit && outfit !== "plain" ? outfit : undefined;
  const body = posture + "/" + hardware.chassis + "/" + (dress ?? "");
  const helmet = head + "/" + (outfitHeadwear(dress) ?? "");
  const square = head === 1, twin = head === 2 && display === "optics";
  const face = [square, twin, display, eye].join("/");
  const ear = square + "/" + (hardware.ears === 2);
  const key = [body, helmet, face, ear, aerial, guide ? "guide" : ""].join("/");
  let parts = assemblies.get(key);
  if (!parts) {
    parts = Object.freeze([
      part(chassis, body, dressedChassis, hardware.chassis, posture, dress),
      part(helmets, helmet, dressedHelmet, head, dress),
      part(faces, face, drawFace, hardware),
      part(ears, ear, drawEars, hardware),
      part(aerials, aerial, drawAerial, aerial),
      ...(guide ? [guideFlagPart()] : []),
    ]);
    assemblies.set(key, parts);
  }
  return parts;
}
