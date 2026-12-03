import { placeStreetLights } from "./street-light-placement.ts";
import { paintBridgeSteps, steppedBridge } from "./street-footbridge.ts";
import type { Point3, StreetNetwork } from "./street-path-types.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { furnitureStyle, networkSurface, type StreetDressing } from "./street-dressing.ts";
import { footPaint } from "./street-surfaces.ts";
import { walkwayHalfWidth } from "./street-walkways.ts";
import type { FurnitureStyle } from "@noopolis/model";

function strip(mesh: CitySolids, from: Point3, to: Point3, width: number, lift: number, color: string): void {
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

// Raised stepping stones across a road, with gaps between them for wheels: long sides along the road.
function steppingStones(mesh: CitySolids, at: (t: number) => Point3, from: Point3, to: Point3, length: number): void {
  const yaw = Math.atan2(to[2] - from[2], to[0] - from[0]);
  const count = Math.max(2, Math.round(length / 1.05));
  for (let i = 0; i < count; i++) {
    const [x, y, z] = at((i + .5) / count);
    mesh.box(x, y - .02, z, .46, .15, .78, "#d8c5a1", yaw);
    mesh.box(x, y + .13, z, .34, .012, .62, "#e6d6b6", yaw);
  }
}

// A low stone pad with metallic inverted-U (Sheffield) hoops framing the parked bicycle.
function drawBikeRack(mesh: CitySolids, { at, heading, length, width }: StreetParkingBay): void {
  const scale = length / 1.76;
  const dx = Math.cos(heading), dz = Math.sin(heading);
  const place = (along: number, side: number, yOffset: number, w: number, h: number, d: number, color: string) =>
    mesh.box(at[0] + dx * along - dz * side, at[1] + yOffset, at[2] + dz * along + dx * side, w, h, d, color, heading);
  // Beveled stone/concrete pad sitting flush under the bicycle tires.
  place(0, 0, -.054 * scale, length + .2 * scale, .05 * scale, width + .16 * scale, "#9b968a");
  place(0, 0, -.007 * scale, length + .12 * scale, .006 * scale, width + .08 * scale, "#cec9bc");
  // Two flanking inverted-U steel hoops with base plates and lock crossbars.
  const tube = .044 * scale, hoopH = .66 * scale, legX = .36 * scale, railZ = .27 * scale;
  for (const side of [-railZ, railZ]) {
    for (const end of [-legX, legX]) {
      place(end, side, -.001 * scale, .1 * scale, .02 * scale, .1 * scale, "#3f4c54");
      place(end, side, .016 * scale, tube, hoopH - tube, tube, "#586a73");
    }
    place(0, side, hoopH - tube + .016 * scale, legX * 2 + tube, tube, tube, "#738690");
    place(0, side, .42 * scale, legX * 2 - tube, .026 * scale, .026 * scale, "#54656e");
  }
}

// Paint the public foot network. Installed transit lines add their own track and stops.
// `roman` is the art set painting the scene; a dressing may choose the surfaces and crossings outright.
export function paintStreetPaths(mesh: CitySolids, paths: StreetNetwork, city?: Parameters<typeof placeStreetLights>[2] | null, metro?: boolean,
  roman = !!paths.roman, dressing?: StreetDressing): void {
  mesh.tag(null);
  const foot = footPaint[networkSurface(dressing, "foot", roman)];
  let crossingStyle: FurnitureStyle<"crossing"> | undefined;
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
      crossingStyle ??= furnitureStyle(dressing, "crossing", roman);
      if (crossingStyle === "stepping-stones") {
        steppingStones(mesh, at, from, to, length);
        continue;
      }
      const stripes = Math.max(2, Math.round(length / 0.62));
      for (let i = 0; i < stripes; i++)
        strip(mesh, at((i + 0.2) / stripes), at((i + 0.58) / stripes), walkwayHalfWidth("crossing") * 2, 0, foot.crossing);
      continue;
    }
    if (surface === "bridge" && steppedBridge(from, to)) {
      paintBridgeSteps(mesh, from, to, walkwayHalfWidth("bridge") * 2);
      continue;
    }
    const bridge = surface === "bridge" || surface === "pier";
    strip(mesh, from, to, walkwayHalfWidth(surface) * 2, 0.008, bridge ? "#d4bd96" : foot.walk);
  }
  for (const bay of paths.parking.values()) {
    if (bay.kind === "bicycle") {
      drawBikeRack(mesh, bay);
      continue;
    }
    const { at, heading, length, width } = bay;
    const dx = Math.cos(heading), dz = Math.sin(heading);
    const mark = (along: number, side: number): Point3 => [at[0] + dx * along - dz * side, at[1] + .012, at[2] + dz * along + dx * side];
    for (const sign of [-1, 1]) {
      const end = sign * length / 2;
      strip(mesh, mark(end, width * .38), mark(end, width / 2), .055, .002, foot.bay);
      strip(mesh, mark(end, width / 2), mark(end - sign * length * .12, width / 2), .055, .002, foot.bay);
    }
  }
  if (city) placeStreetLights(mesh, paths, city, metro, furnitureStyle(dressing, "lamp", roman));
}
