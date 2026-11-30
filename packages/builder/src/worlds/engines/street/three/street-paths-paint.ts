import { placeStreetLights } from "./street-light-placement.ts";
import { paintBridgeSteps, steppedBridge } from "../layout/street-footbridge.ts";
import type { Point3, StreetNetwork } from "../layout/street-path-types.ts";
import type { CityMesh } from "../../../shared/three/city-mesh.ts";

function strip(mesh: CityMesh, from: Point3, to: Point3, width: number, lift: number, color: string): void {
  const dx = to[0] - from[0],
    dz = to[2] - from[2],
    length = Math.hypot(dx, dz);
  if (length < 0.001) return;
  const ox = ((dz / length) * width) / 2,
    oz = ((-dx / length) * width) / 2;
  mesh.face(
    [
      [from[0] - ox, from[1] + lift, from[2] - oz],
      [from[0] + ox, from[1] + lift, from[2] + oz],
      [to[0] + ox, to[1] + lift, to[2] + oz],
      [to[0] - ox, to[1] + lift, to[2] - oz],
    ],
    color,
  );
  const face = mesh.faces.at(-1);
  if (face) face.pavement = true;
}
const between = (a: Point3, b: Point3, t: number): Point3 => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Point3;

// Paint the public foot network. Installed transit lines add their own track and stops.
export function paintStreetPaths(mesh: CityMesh, paths: StreetNetwork, city?: Parameters<typeof placeStreetLights>[2] | null, metro?: boolean): void {
  mesh.tag(null);
  for (const edge of paths.walk.edges) {
    const { from, to, surface, length } = edge;
    if (surface === "boarding" || surface === "parking-access") continue;
    if (surface === "crossing") {
      if (length < 0.6) continue;
      const at = (t: number): Point3 => {
        const p = between(from, to, t);
        p[1] = (paths.roadHeight ? paths.roadHeight(p[0], p[2]) : p[1]) + 0.013;
        return p;
      };
      const stripes = Math.max(2, Math.round(length / 0.62));
      for (let i = 0; i < stripes; i++)
        strip(
          mesh,
          at((i + 0.2) / stripes),
          at((i + 0.58) / stripes),
          1.05,
          0,
          paths.roman ? "#cbb48c" : "#e1dcc7",
        );
      continue;
    }
    if (surface === "bridge" && steppedBridge(from, to)) {
      paintBridgeSteps(mesh, from, to, .72);
      continue;
    }
    const bridge = surface === "bridge" || surface === "pier";
    strip(mesh, from, to, bridge ? 0.72 : 0.68, 0.008, bridge ? "#d4bd96" : paths.roman ? "#d9c39c" : "#d2ceb7");
  }
  for (const { at, heading, length, width } of paths.parking.values()) {
    const dx = Math.cos(heading), dz = Math.sin(heading);
    const mark = (along: number, side: number): Point3 => [at[0] + dx * along - dz * side, at[1] + .012, at[2] + dz * along + dx * side];
    for (const sign of [-1, 1]) {
      const end = sign * length / 2;
      strip(mesh, mark(end, width * .38), mark(end, width / 2), .055, .002, paths.roman ? "#a99a7e" : "#cbc5ae");
      strip(mesh, mark(end, width / 2), mark(end - sign * length * .12, width / 2),
        .055, .002, paths.roman ? "#a99a7e" : "#cbc5ae");
    }
  }
  if (city) placeStreetLights(mesh, paths, city, metro);
}
