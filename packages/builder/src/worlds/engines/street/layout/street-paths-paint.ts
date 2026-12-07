import { placeStreetLights } from "./street-light-placement.ts";
import { paintBridgeSteps, steppedBridge } from "./street-footbridge.ts";
import type { Point3, StreetNetwork } from "./street-path-types.ts";
import type { StreetParkingBay } from "./street-parking.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { furnitureStyle, networkSurface, type StreetDressing } from "./street-dressing.ts";
import { pavingGround } from "./street-paving.ts";
import { AMSTERDAM_CROSSING, AMSTERDAM_WALK } from "./skin-amsterdam.ts";
import { FLORENCE_CROSSING, FLORENCE_ROAD, FLORENCE_WALK } from "./skin-florence.ts";
import { footPaint } from "./street-surfaces.ts";
import { BERLIN_FLAGSTONE } from "./skin-berlin.ts";
import { TOKYO_BAY, TOKYO_CROSSING, TOKYO_SIDEWALK, tokyoCrossingMarkings } from "./skin-tokyo.ts";
import { walkwayHalfWidth } from "./street-walkways.ts";
import type { FurnitureStyle } from "@noopolis/model";

const isFlatFoot = (surface: string): boolean =>
  surface !== "boarding" &&
  surface !== "parking-access" &&
  surface !== "crossing" &&
  surface !== "bridge" &&
  surface !== "pier";

const nodeKey = (p: Point3): string => `${Math.round(p[0] * 10000)}/${Math.round(p[2] * 10000)}`;

interface FlatIncident {
  dx: number;
  dz: number;
  halfWidth: number;
}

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

// A shared concrete/stone pad with an evenly spaced row of metallic inverted-U (Sheffield) hoops.
function drawBikeRack(mesh: CitySolids, bays: StreetParkingBay[]): void {
  const first = bays[0];
  if (!first) return;
  const { heading, length, width } = first;
  const scale = length / 1.76;
  const dx = Math.cos(heading), dz = Math.sin(heading);
  const sx = -dz, sz = dx;
  const sides = bays.map((b) => (b.at[0] - first.at[0]) * sx + (b.at[2] - first.at[2]) * sz);
  const minSide = Math.min(...sides), maxSide = Math.max(...sides), midSide = (minSide + maxSide) / 2;
  const cx = first.at[0] + sx * midSide, cz = first.at[2] + sz * midSide;
  const cy = bays.reduce((sum, b) => sum + b.at[1], 0) / bays.length;
  const span = maxSide - minSide;
  const pitch = bays.length > 1 ? span / (bays.length - 1) : width;
  const rowWidth = span + pitch;
  const place = (along: number, side: number, yOffset: number, w: number, h: number, d: number, color: string) =>
    mesh.box(cx + dx * along + sx * side, cy + yOffset, cz + dz * along + sz * side, w, h, d, color, heading);
  // Continuous beveled concrete/stone pad sitting flush under all parked bicycles in the rack.
  place(0, 0, -.054 * scale, length + .22 * scale, .05 * scale, rowWidth + .28 * scale, "#9b968a");
  place(0, 0, -.007 * scale, length + .12 * scale, .006 * scale, rowWidth + .16 * scale, "#cec9bc");
  // Low steel mounting rails connecting the row of hoops along the pad.
  const tube = .044 * scale, hoopH = .66 * scale, legX = .36 * scale;
  for (const end of [-legX, legX]) {
    place(end, 0, -.001 * scale, .08 * scale, .016 * scale, rowWidth + .1 * scale, "#46545c");
  }
  // Evenly spaced inverted-U Sheffield hoops flanking and separating every stall in the corral.
  const hoopCount = bays.length + 1;
  for (let i = 0; i < hoopCount; i++) {
    const side = (i - bays.length / 2) * pitch;
    for (const end of [-legX, legX]) {
      place(end, side, .005 * scale, .1 * scale, .02 * scale, .1 * scale, "#3f4c54");
      place(end, side, .016 * scale, tube, hoopH - tube, tube, "#586a73");
    }
    place(0, side, hoopH - tube + .016 * scale, legX * 2 + tube, tube, tube, "#738690");
    place(0, side, .42 * scale, legX * 2 - tube, .026 * scale, .026 * scale, "#54656e");
  }
}

// Flush timber-and-concrete pedestrian level crossing where a crosswalk meets an active rail corridor.
function drawLevelCrossing(mesh: CitySolids, x: number, y: number, z: number, width: number, scale: number): void {
  const halfTrack = .62 * scale;
  mesh.box(x, y - .006 * scale, z, width + .16, .022 * scale, halfTrack * 2, "#cfc6b0");
  // Inner flangeway deck between the parallel rails at +-0.345 * scale.
  mesh.box(x, y + .008 * scale, z, width, .012 * scale, .54 * scale, "#c5bba4");
  for (const side of [-1, 1]) {
    mesh.box(x, y + .008 * scale, z + side * .50 * scale, width, .012 * scale, .22 * scale, "#c5bba4");
  }
}

// Paint the public foot network. Installed transit lines add their own track and stops.
// `roman` is the art set painting the scene; a dressing may choose the surfaces and crossings outright.
export function paintStreetPaths(mesh: CitySolids, paths: StreetNetwork, city?: Parameters<typeof placeStreetLights>[2] | null, metro?: boolean,
  roman = !!paths.roman, dressing?: StreetDressing): void {
  mesh.tag(null);
  const baseFoot = footPaint[networkSurface(dressing, "foot", roman)];
  const footColor = dressing?.networks?.foot?.color;
  const roadColor = dressing?.networks?.road?.color;
  const foot = footColor
    ? { walk: footColor, crossing: roadColor ?? footColor, bay: footColor }
    : dressing?.architecture === "amsterdam"
      ? { walk: AMSTERDAM_WALK, crossing: AMSTERDAM_CROSSING, bay: "#c7beb0" }
      : dressing?.architecture === "florence"
        ? { walk: FLORENCE_WALK, crossing: FLORENCE_CROSSING, bay: "#8d867a" }
        : dressing?.architecture === "berlin"
          ? { walk: BERLIN_FLAGSTONE, crossing: "#e4e0d5", bay: "#c9c3b6" }
          : dressing?.architecture === "tokyo"
            ? { walk: TOKYO_SIDEWALK, crossing: TOKYO_CROSSING, bay: TOKYO_BAY }
            : baseFoot;
  const trackScale = metro ? 1 : .7;
  const levelCrossings = new Set<string>();
  let crossingStyle: FurnitureStyle<"crossing"> | undefined;
  // Collect flat walkway junctions so perpendicular corners, T-junctions and
  // crossroads get flush caps with trimmed strips (zero corner notches or overlap).
  const flatNodes = new Map<string, { at: Point3; incidents: FlatIncident[] }>();
  const recordNode = (at: Point3, dx: number, dz: number, halfWidth: number) => {
    const key = nodeKey(at);
    let entry = flatNodes.get(key);
    if (!entry) {
      entry = { at, incidents: [] };
      flatNodes.set(key, entry);
    }
    entry.incidents.push({ dx, dz, halfWidth });
  };
  for (const edge of paths.walk.edges) {
    if (edge.transfer || !isFlatFoot(edge.surface)) continue;
    const dx = edge.to[0] - edge.from[0];
    const dz = edge.to[2] - edge.from[2];
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;
    const ux = dx / len, uz = dz / len;
    const hw = walkwayHalfWidth(edge.surface);
    recordNode(edge.from, ux, uz, hw);
    recordNode(edge.to, -ux, -uz, hw);
  }
  const squareCaps = new Map<string, number>();
  for (const [key, { at, incidents }] of flatNodes) {
    if (incidents.length < 2) continue;
    const first = incidents[0]!;
    const allCollinear = incidents.every((inc) => Math.abs(inc.dx * first.dz - inc.dz * first.dx) < 1e-3);
    const sameWidth = incidents.every((inc) => Math.abs(inc.halfWidth - first.halfWidth) < 1e-4);
    if (allCollinear && sameWidth) continue;
    const maxHw = Math.max(...incidents.map((inc) => inc.halfWidth));
    const allAxis = incidents.every((inc) => Math.abs(inc.dx) < 1e-3 || Math.abs(inc.dz) < 1e-3);
    if (allAxis) {
      squareCaps.set(key, maxHw);
      pavingGround(mesh, at[0], at[2], maxHw * 2, maxHw * 2, at[1] + 0.008, foot.walk);
    } else {
      mesh.oval(at[0], at[1] + 0.0076, at[2], maxHw, maxHw, foot.walk, 8);
      const capFace = mesh.faces.at(-1);
      if (capFace) capFace.pavement = true;
    }
  }
  for (const edge of paths.walk.edges) {
    const { from, to, surface, length } = edge;
    if (edge.transfer || surface === "boarding" || surface === "parking-access") continue;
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
      if (dressing?.architecture === "tokyo") tokyoCrossingMarkings(mesh, from, to, paths.roadHeight);
      // Add a flush level-crossing apron wherever a north-south crosswalk crosses the rail track.
      if (Math.abs(from[0] - to[0]) < 0.01 && paths.track.edges.length) {
        const cx = from[0], loZ = Math.min(from[2], to[2]), hiZ = Math.max(from[2], to[2]);
        for (const railEdge of paths.track.edges) {
          const rz = railEdge.from[2];
          if (Math.abs(railEdge.to[2] - rz) > 0.01 || rz <= loZ || rz >= hiZ) continue;
          const loX = Math.min(railEdge.from[0], railEdge.to[0]), hiX = Math.max(railEdge.from[0], railEdge.to[0]);
          if (cx < loX - 0.01 || cx > hiX + 0.01) continue;
          const key = `${Math.round(cx * 100)}:${Math.round(rz * 100)}`;
          if (levelCrossings.has(key)) continue;
          levelCrossings.add(key);
          drawLevelCrossing(mesh, cx, railEdge.from[1], rz, walkwayHalfWidth("crossing") * 2, trackScale);
        }
      }
      continue;
    }
    if (surface === "bridge" && steppedBridge(from, to)) {
      paintBridgeSteps(mesh, from, to, walkwayHalfWidth("bridge") * 2);
      continue;
    }
    const bridge = surface === "bridge" || surface === "pier";
    if (!bridge) {
      const dx = to[0] - from[0], dz = to[2] - from[2], len = Math.hypot(dx, dz);
      const isAxis = Math.abs(dx) < 1e-3 || Math.abs(dz) < 1e-3;
      const trimFrom = isAxis ? (squareCaps.get(nodeKey(from)) ?? 0) : 0;
      const trimTo = isAxis ? (squareCaps.get(nodeKey(to)) ?? 0) : 0;
      if (len <= trimFrom + trimTo + 0.001) continue;
      const start = trimFrom > 0 ? between(from, to, trimFrom / len) : from;
      const end = trimTo > 0 ? between(from, to, 1 - trimTo / len) : to;
      const stripColor = surface === "courtyard" ? "#d9cdb5"
      : surface === "alley" && dressing?.architecture === "amsterdam" ? "#a97e67"
      : surface === "alley" && dressing?.architecture === "florence" ? FLORENCE_ROAD : foot.walk;
      strip(mesh, start, end, walkwayHalfWidth(surface) * 2, 0.008, stripColor);
      continue;
    }
    strip(mesh, from, to, walkwayHalfWidth(surface) * 2, 0.008, "#d4bd96");
  }
  const bikeRacks = new Map<string, StreetParkingBay[]>();
  for (const bay of paths.parking.values()) {
    if (bay.kind === "bicycle") {
      const key = bay.rack ?? bay.id;
      const group = bikeRacks.get(key) ?? [];
      group.push(bay);
      bikeRacks.set(key, group);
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
  for (const rack of bikeRacks.values()) drawBikeRack(mesh, rack);
  if (city) placeStreetLights(mesh, paths, city, metro, furnitureStyle(dressing, "lamp", roman), dressing?.architecture);
}
