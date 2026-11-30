import { cityMesh } from "./city-mesh.ts";
import type { CityMesh, MeshSink, Posture } from "./city-mesh.ts";
import type { RobotHardware } from "../layout/robot-hardware.ts";
import { drawChassis } from "./robot-body-chassis.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";
import { drawAerial, drawEars, drawFace, drawHelmet } from "./robot-body-head.ts";
import { sleepingRobotParts } from "./robot-body-sleep.ts";

export { robotPillowHeight, robotPillowOffset, robotSeatHeight } from "../layout/robot-measures.ts";
export { simpleSleepingRobot } from "./robot-body-sleep.ts";

type PartCache<K> = Map<K, CityMesh>;
const chassis: PartCache<string> = new Map(), helmets: PartCache<number> = new Map(), faces: PartCache<string> = new Map();
const ears: PartCache<string> = new Map(), aerials: PartCache<number> = new Map();
const assemblies = new Map<string, readonly CityMesh[]>();
const postures = new Set(["standing", "seated", "working", "riding"]);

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

// Upright poses share a ground origin, face +X and only change the chassis.
// Sleepers lie on their mattress with the head toward +X. All finishes travel
// as instance colours.
export function detailedRobotParts(hardware: RobotHardware, posture: Posture = "standing"): readonly CityMesh[] {
  if (posture === "sleeping") return sleepingRobotParts(detailedRobotParts(hardware));
  if (!postures.has(posture)) posture = "standing";
  const { head, display, eye, aerial } = hardware;
  const body = posture + "/" + hardware.chassis;
  const square = head === 1, twin = head === 2 && display === "optics";
  const face = [square, twin, display, eye].join("/");
  const ear = square + "/" + (hardware.ears === 2);
  const key = [body, head, face, ear, aerial].join("/");
  let parts = assemblies.get(key);
  if (!parts) {
    parts = Object.freeze([
      part(chassis, body, drawChassis, hardware.chassis, posture),
      part(helmets, head, drawHelmet, head),
      part(faces, face, drawFace, hardware),
      part(ears, ear, drawEars, hardware),
      part(aerials, aerial, drawAerial, aerial),
    ]);
    assemblies.set(key, parts);
  }
  return parts;
}
