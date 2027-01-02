import { cityMesh, illuminated } from "./city-mesh.ts";
import type { CityMesh } from "./city-mesh.ts";
import type { Point, RobotHardware } from "../layout/index.ts";
import { alloy, finishTintedMesh, graphite, instanceEnamel } from "./robot-body-geometry.ts";

// The horizontal origin is on the mattress. The back of the helmet touches
// the pillow here. Local +X goes from toes to pillow, and the visor looks up.
import { robotPillowHeight, robotPillowOffset } from "../layout/index.ts";
const bedCenter = .944 - robotPillowOffset;
const torsoBack = .163, helmetBack = .191;
// Under the helmet, where the duvet begins.
const chin = .17;
const reclined = new WeakMap<CityMesh, CityMesh>(), tucked = new WeakMap<CityMesh, CityMesh>(), assemblies = new WeakMap<readonly CityMesh[], readonly CityMesh[]>();
const silhouettes = new Map<string, CityMesh>();
const clamp = (n: number): number => Math.max(0, Math.min(1, n));

function lyingPart(source: CityMesh, head: boolean): CityMesh {
  let lying = reclined.get(source);
  if (!lying) {
    const mesh = cityMesh();
    for (const face of source.faces) {
      const points = face.points.map(([x = 0, y = 0, z = 0]): Point => {
        // Extend just the neck to meet the raised pillow. The hips, shoulders
        // and upper back keep their contact with the mattress.
        const neck = head ? 1 : clamp((y - .70) / .08) * clamp((.147 - Math.abs(z)) / .038);
        const height = torsoBack + neck * (helmetBack + robotPillowHeight - torsoBack);
        return [y - bedCenter, x + height, -z];
      });
      mesh.surface(points, face.paint, null, null);
    }
    lying = finishTintedMesh(mesh, .92);
    reclined.set(source, lying);
  }
  return lying;
}

export function sleepingRobotParts(standing: readonly CityMesh[]): readonly CityMesh[] {
  let parts = assemblies.get(standing);
  if (!parts) {
    parts = Object.freeze(standing.map((mesh, i) => lyingPart(mesh, i > 0)));
    assemblies.set(standing, parts);
  }
  return parts;
}

// Keep a sleeping robot's arms and boots under the woven duvet without moving its helmet on the pillow.
export function tuckedSleepingRobot(source: CityMesh): CityMesh {
  let fit = tucked.get(source);
  if (!fit) {
    let below = false;
    for (const face of source.faces) {
      for (const point of face.points) if ((point[0] ?? 0) < chin) { below = true; break; }
      if (below) break;
    }
    if (!below) { tucked.set(source, source); return source; }
    const mesh = cityMesh();
    for (const face of source.faces) {
      const points = face.points.map(([x = 0, y = 0, z = 0]): Point => {
        const u = clamp((chin - x) / .06);
        return [x, y * (1 - .65 * u), z * (1 - .70 * u)];
      });
      mesh.surface(points, face.paint, null, null);
    }
    fit = finishTintedMesh(mesh, .92);
    tucked.set(source, fit);
  }
  return fit;
}

// Distant and budgeted-out sleepers stay on their mattress. The face and lenses
// are on the top of the helmet, visible from an overhead street or floor view.
export function simpleSleepingRobot(hardware: RobotHardware): CityMesh {
  const { head, chassis, display } = hardware;
  const key = [head, chassis, display].join("/");
  let silhouette = silhouettes.get(key);
  if (!silhouette) {
    const mesh = cityMesh(), enamel = instanceEnamel;
    const width = chassis === "armoured" ? .48 : chassis === "scout" ? .36 : .42;
    for (const side of [-1, 1]) {
      mesh.box(-.37, .065, side * .135, .405, .13, .13, graphite);
      mesh.box(-.547, .08, side * .135, .112, .18, .165, enamel);
      mesh.box(-.036, .081, side * (width / 2 + .055), .31, .134, .137, enamel);
    }
    mesh.box(-.071, 0, 0, .345, .283, width, enamel);
    mesh.box(.135, .133, 0, .137, .123, .147, graphite);
    const wide = head === 1 ? .50 : .445, visor = .329 + robotPillowHeight;
    mesh.ground(robotPillowOffset, 0, .332, wide, robotPillowHeight, enamel);
    mesh.box(robotPillowOffset, robotPillowHeight, 0, .332, .328, wide, enamel);
    mesh.box(robotPillowOffset, visor - .004, 0, .245, .010, wide * .84, "#294649");
    const dots = display === "matrix" ? [-.102, -.042, .042, .102] : [-.090, .090];
    for (const z of dots)
      mesh.box(robotPillowOffset + .001, visor + .006, z, display === "signal" ? .023 : .060, .006, .037, illuminated("#b7eddb"));
    mesh.box(robotPillowOffset + .197, .243, 0, .110, .026, .03, alloy);
    silhouette = finishTintedMesh(mesh, .86);
    silhouettes.set(key, silhouette);
  }
  return silhouette;
}
