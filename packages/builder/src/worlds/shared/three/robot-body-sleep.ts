// @ts-nocheck
import { cityMesh, illuminated } from "./city-mesh.ts";
import { alloy, finishTintedMesh, graphite, instanceEnamel } from "./robot-body-geometry.ts";

// The horizontal origin is on the mattress. The back of the helmet touches
// the pillow here. Local +X goes from toes to pillow, and the visor looks up.
export const robotPillowOffset = .34;
export const robotPillowHeight = .09;
const bedCenter = .944 - robotPillowOffset;
const torsoBack = .163, helmetBack = .191;
const reclined = new WeakMap(), assemblies = new WeakMap(), silhouettes = new Map();
const clamp = n => Math.max(0, Math.min(1, n));

function lyingPart(source, head) {
  if (!reclined.has(source)) {
    const mesh = cityMesh();
    for (const face of source.faces) {
      const points = face.points.map(([x, y, z]) => {
        // Extend just the neck to meet the raised pillow. The hips, shoulders
        // and upper back keep their contact with the mattress.
        const neck = head ? 1 : clamp((y - .70) / .08) * clamp((.147 - Math.abs(z)) / .038);
        const height = torsoBack + neck * (helmetBack + robotPillowHeight - torsoBack);
        return [y - bedCenter, x + height, -z];
      });
      mesh.surface(points, face.paint, null, null);
    }
    reclined.set(source, finishTintedMesh(mesh, .92));
  }
  return reclined.get(source);
}

export function sleepingRobotParts(standing) {
  if (!assemblies.has(standing)) {
    assemblies.set(standing, Object.freeze(standing.map((mesh, i) => lyingPart(mesh, i > 0))));
  }
  return assemblies.get(standing);
}

// Distant and budgeted-out sleepers stay on their mattress. The face and lenses
// are on the top of the helmet, visible from an overhead street or floor view.
export function simpleSleepingRobot(hardware) {
  const { head, chassis, display } = hardware;
  const key = [head, chassis, display].join("/");
  if (!silhouettes.has(key)) {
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
    silhouettes.set(key, finishTintedMesh(mesh, .86));
  }
  return silhouettes.get(key);
}
