import { CITY_UNIT } from "@noopolis/model";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { drawnPoints } from "./city-way-drawn.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";

export interface StreetRecord {
  // Original catalogue identity and assessment, separate from the position reconstructed below.
  catalogue?: { id: string; status: "excavated" | "reconstructed" | "guessed" };
  height?: number | undefined;
  source: string;
  status: "excavated" | "reconstructed" | "guessed";
  kind: "crossing" | "lacus" | "small-lacus" | "large-lacus" | "tower" | "drain";
  count?: 1 | 2 | 3 | 4;
  // Anchor on a named junction or a survey point. Offsets in metres, positive to the right.
  street: string;
  anchor: string | Point2;
  // Building pins can sit farther from their outlet than street surveys. Metres.
  reach?: number;
  toward: "north" | "east" | "south" | "west";
  along: number;
  across: number;
  kerb?: 1 | -1;
}

export interface StreetSite extends StreetRecord {
  at: Point2;
  yaw: number;
  way: MapWay;
}

// Explicitly surveyed kerb lines on streets where there is no generated sidewalk.
export interface KerbLine {
  street: string;
  points: Point2[];
}

export interface StreetSurvey {
  lines: KerbLine[];
  gauge: number;
  kerbs: (street: string, x: number, z: number) => { source: string; status: "reconstructed"; references: readonly string[] } | undefined;
  sites: StreetSite[];
  rows: StreetSite[];
  waterworks: StreetSite[];
}

const vector = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] } as const;

// Reattach to the baked ways after a map registration change. Never pick an unrelated junction.
export function locateStreetSite(map: CityMap, record: StreetRecord): StreetSite | undefined {
  const { street, anchor, along, across, toward, kerb } = record;
  const [ux, uz] = vector[toward];
  const junction = typeof anchor === "string" ? map.ways.filter(w => w.name === anchor).flatMap(w => w.points) : [];
  let distance = Infinity, best: StreetSite | undefined;
  for (const way of map.ways) {
    if (way.name !== street) continue;
    const points = drawnPoints(map.ways, way);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const sign = dx * ux + dz * uz > 0 ? 1 : -1;
      const start = sign > 0 ? a : b;
      const hit = typeof anchor === "string" ? undefined : projectOnSegment(anchor, a, b);
      if (!hit && !junction.some(p => p[0] === start[0] && p[1] === start[1])) continue;
      if ((hit?.distance ?? 0) >= distance || (hit && hit.distance * CITY_UNIT > (record.reach ?? 12))) continue;
      // Travel on the actual polyline. A junction can start with a short chamfer.
      let origin = hit?.at ?? start, left = along / CITY_UNIT, yaw = Math.atan2(sign * dz, sign * dx);
      for (let k = sign > 0 ? i : i - 1; left > 0 && points[k]; k += sign) {
        const next = points[k]!, length = Math.hypot(next[0] - origin[0], next[1] - origin[1]);
        if (!length) continue;
        yaw = Math.atan2(next[1] - origin[1], next[0] - origin[0]);
        if (length >= left) break;
        left -= length;
        origin = next;
      }
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const side = across / CITY_UNIT + (kerb ?? 0) * wayHalfWidth(way);
      const at: Point2 = [origin[0] + c * left - s * side, origin[1] + s * left + c * side];
      distance = hit?.distance ?? 0;
      best = { ...record, at, yaw: kerb === -1 ? yaw + Math.PI : yaw, way };
    }
  }
  return best && best.kind.endsWith("lacus") && typeof best.anchor !== "string" ? fitBasin(map, best) : best;
}

// Three treads straddle two wheel slots. Split the middle tread on a four-stone crossing.
export function treadOffsets(count: StreetRecord["count"], gauge: number): number[] {
  return count === 4 ? [-gauge, -.25, .25, gauge] : count === 3 ? [-gauge, 0, gauge] : count === 2 ? [-.25, .25] : [0];
}

// Survey nodes identify the fountain, not its four corners. Allow a small longitudinal
// correction along the same kerb to keep the reconstructed rim out of a parcel.
function fitBasin(map: CityMap, site: StreetSite): StreetSite {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  for (const shift of [0, .35, -.35, .7, -.7, 1.05, -1.05, 1.4, -1.4]) {
    const x = site.at[0] + c * shift / CITY_UNIT, z = site.at[1] + s * shift / CITY_UNIT;
    const buildings = map.buildingsNear(x, z, .46);
    if (!buildings.some(b => !b.hidden && !b.outline && [-.8, 0, .8].some(u => [-.7, 0, .7].some(v =>
      inFootprint([x + (u * c - v * s) / CITY_UNIT, z + (u * s + v * c) / CITY_UNIT], b.rings)))))
      return { ...site, at: [x, z] };
  }
  return site;
}
