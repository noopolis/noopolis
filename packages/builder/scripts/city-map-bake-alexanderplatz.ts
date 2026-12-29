// Writes what the map knows of Alexanderplatz station for its light bake (blender/build_berlin_alexanderplatz.py): the
// platforms with their openings, the tracks, the ground floor's outline and the lettering of the signs, in metres in the
// station's frame. The hall's own sizes, measured on pictures, are in blender/berlin_alexanderplatz_plan.py.
// Usage: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-alexanderplatz.ts <out.json>
import { writeFileSync } from "node:fs";
import { cityMesh, drawSignLine } from "../src/worlds/shared/three/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { GROUND_Y, VIADUCT_TRACK_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { cityRailElevation } from "../src/worlds/engines/street/layout/city-transit-elevation.ts";
import { alexanderplatzFrame } from "../src/worlds/engines/street/three/berlin-alexanderplatz.ts";
import { analyzePlatformHole, localHolePoint } from "../src/worlds/engines/street/three/city-platform-openings.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";

const [out] = process.argv.slice(2);
if (!out) throw new Error("Usage: city-map-bake-alexanderplatz.ts <out.json>");

const local = (p: Point2): number[] => alexanderplatzFrame(p).map((n) => Math.round(n * 1e3) / 1e3);

/** One line of lettering a metre high, as flat faces around its middle. */
function lettering(text: string): number[][][] {
  const mesh = cityMesh();
  drawSignLine(mesh, text, { x: 0, y: 0, z: 0, height: 1, width: 40, depth: 0, face: "#ffffff" });
  return mesh.faces.map(({ points }) => points.map((p) => [p[0]!, p[1]!].map((n) => Math.round(n * 1e4) / 1e4)));
}

const map = cityMap("berlin"), elevation = cityRailElevation(map);
const inside = (p: Point2, reach: number): boolean => { const [u, v] = alexanderplatzFrame(p); return Math.abs(u) < reach && Math.abs(v) < 20; };
const plan = {
  ground: (GROUND_Y - VIADUCT_TRACK_Y) * CITY_UNIT,
  platforms: map.cover.filter(({ kind, box }) => kind === "platform" && inside([(box[0] + box[1]) / 2, (box[2] + box[3]) / 2], 40) && box[1] - box[0] > 40).map(({ name, rings }) => ({
    name, rings: rings.map((ring) => ring.map(local)),
    openings: rings.slice(1).map((ring) => {
      const hole = analyzePlatformHole(ring);
      if (!hole) return null;
      const [x, , z] = localHolePoint(hole, hole.entrySign, 0, 0), middle = local(hole.center);
      return { kind: hole.kind, entry: alexanderplatzFrame([x, z])[0] > middle[0]! ? 1 : -1, middle, length: hole.length * CITY_UNIT, width: hole.width * CITY_UNIT };
    }),
  })),
  tracks: map.rails.filter(({ kind, points }, i) => kind === "rail" && elevation.isElevatedRail(i) && points.some((p) => inside(p, 140))).map(({ points }) => points.map(local)),
  walls: map.buildings.filter(({ name }) => name === "Bahnhof Alexanderplatz").map(({ rings, top }) => ({ rings: rings.map((ring) => ring.map(local)), top: top * CITY_UNIT })),
  letters: Object.fromEntries(["Alexanderplatz", "Berlin Alexanderplatz", "ALEXANDERPLATZ", "Ausgang", "Gleis", "S", "U", "1", "2", "3", "4", "A", "B", "C", "D", "E", "F",
    "Willkommen in Berlin", "Eine Stadt am Wasser"].map((text) => [text, lettering(text)])),
};
writeFileSync(out, JSON.stringify(plan));
