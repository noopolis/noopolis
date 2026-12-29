// Writes the measured shapes of Friedrichstraße station for its light bake (blender/build_berlin_friedrichstrasse.py): the
// hall and fittings that the tiles draw, the mapped platforms and tracks, and the lettering of the signs. All in metres
// in the station's frame: along the north rail, across it, above the rail head.
// Usage: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-friedrichstrasse.ts <out.json>
import { writeFileSync } from "node:fs";
import { setRenderLook } from "../src/worlds/core/index.ts";
import { cityMesh, drawSignLine } from "../src/worlds/shared/three/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { VIADUCT_TRACK_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { cityRailElevation } from "../src/worlds/engines/street/layout/city-transit-elevation.ts";
import { builtPlatform, stationFrame } from "../src/worlds/engines/street/three/berlin-friedrichstrasse.ts";
import { hallPlatform } from "../src/worlds/engines/street/three/berlin-friedrichstrasse-model.ts";
import { REGIONAL_ISLANDS } from "../src/worlds/engines/street/three/berlin-station-regional.ts";
import { FRAMES, shedFrame, stationShed } from "../src/worlds/engines/street/three/berlin-station-shed.ts";
import { analyzePlatformHole, localHolePoint } from "../src/worlds/engines/street/three/city-platform-openings.ts";
import { BackdropSink, type Point3, type Rgb } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";

const [out] = process.argv.slice(2);
if (!out) throw new Error("Usage: city-map-bake-friedrichstrasse.ts <out.json>");
setRenderLook("detailed");

const local = ([x, y, z]: Point3): number[] => [...stationFrame([x, z]), (y - VIADUCT_TRACK_Y) * CITY_UNIT].map((n) => Math.round(n * 1e4) / 1e4);
const ink = (color: Rgb): string => color.map((c) => Math.round((c < 0 ? -1 - c : c) * 255).toString(16).padStart(2, "0")).join("");

/** Keeps every face with its paint in place of floats. */
class Faces extends BackdropSink {
  readonly faces: Record<string, number[][][]> = {};
  override triangle(a: Point3, b: Point3, c: Point3, color: Rgb): void { this.keep([a, b, c], color); }
  override quad(a: Point3, b: Point3, c: Point3, d: Point3, color: Rgb): void { this.keep([a, b, c, d], color); }
  private keep(points: Point3[], color: Rgb): void { (this.faces[ink(color)] ??= []).push(points.map(local)); }
}
const drawn = (draw: (sink: BackdropSink) => void): Faces["faces"] => {
  const sink = new Faces(1 << 10, "berlin");
  draw(sink);
  return sink.faces;
};

/** One line of lettering a metre high, as flat faces around its middle. */
function lettering(text: string): number[][][] {
  const mesh = cityMesh();
  drawSignLine(mesh, text, { x: 0, y: 0, z: 0, height: 1, width: 40, depth: 0, face: "#ffffff" });
  return mesh.faces.map(({ points }) => points.map((p) => [p[0]!, p[1]!].map((n) => Math.round(n * 1e4) / 1e4)));
}

const map = cityMap("berlin"), elevation = cityRailElevation(map);
const plan = {
  frames: Array.from({ length: FRAMES }, (_, i) => shedFrame(i)),
  hall: { north: drawn((sink) => stationShed(sink, false)), south: drawn((sink) => stationShed(sink, true)) },
  islands: REGIONAL_ISLANDS,
  platforms: map.cover.filter((cover) => cover.kind === "platform" && hallPlatform(map.city, cover)).map(builtPlatform).map(({ name, rings }) => ({
    name, rings: rings.map((ring) => ring.map((p) => stationFrame(p))),
    openings: rings.slice(1).map((ring) => { const hole = analyzePlatformHole(ring); return hole && { kind: hole.kind, entry: stationFrame(localHolePoint(hole, hole.entrySign, 0, 0).filter((_, i) => i !== 1) as [number, number])[0] > stationFrame(hole.center)[0] ? 1 : -1, middle: stationFrame(hole.center), length: hole.length * CITY_UNIT, width: hole.width * CITY_UNIT }; }),
  })),
  tracks: map.rails.filter(({ kind, points }, i) => kind === "rail" && elevation.isElevatedRail(i)
    && points.some((p) => { const [u, v] = stationFrame(p); return Math.abs(u) < 120 && v > -8 && v < 60; })).map(({ points }) => points.map((p) => stationFrame(p))),
  letters: Object.fromEntries(["Berlin Friedrichstraße", "Friedrichstraße", "Ausgang", "Georgenstraße", "Unter den Linden", "Gleis", "S", "U", "1", "2", "3", "4", "5", "6", "A", "B", "C", "D", "E", "F",
    "Willkommen in Berlin", "Eine Stadt am Wasser", "Museumsinsel zu Fuß"].map((text) => [text, lettering(text)])),
};
writeFileSync(out, JSON.stringify(plan));
