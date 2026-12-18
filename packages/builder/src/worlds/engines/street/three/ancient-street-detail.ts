import { CITY_UNIT } from "@noopolis/model";
import type { Point2 } from "../../../shared/layout/index.ts";
import { streetSurvey } from "../layout/ancient-street-survey.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { treadOffsets, type StreetSite } from "../layout/ancient-street-sites.ts";
import { ROAD_Y, WALK_Y } from "../layout/city-map-levels.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { Layer } from "./city-ground-layers.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import type { DetailIndex, TileItems } from "./city-detail-index.ts";
import { ancientProp } from "./ancient-street-kit.ts";

const kerbLevel = WALK_Y + .088;

export function crossingLevel(map: CityMap, site: StreetSite): number {
  const minor = site.way.kind !== "main";
  return ROAD_Y + (minor ? .0006 : 0) + (map.hasTerrain ? terrainLayerLift(minor ? Layer.minor : Layer.main) : 0);
}

export function drawAncientSites(sink: BackdropSink, index: DetailIndex, items: TileItems): void {
  const { map } = index, survey = streetSurvey(map);
  if (!survey) return;
  const [l, r, n, f] = items.square;
  for (const { street, points } of survey.lines) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
      if (x >= l && x < r && z >= n && z < f) ancientKerbs(sink, index, street, a, b, 0);
    }
  }
  for (const site of survey.sites) {
    const { at: [x, z], kind, yaw } = site;
    if (x < l || x >= r || z < n || z >= f) continue;
    const provenance = { source: site.source, status: site.status, ...(site.catalogue && { catalogue: site.catalogue }) };
    if (kind === "crossing") {
      const y = crossingLevel(map, site);
      for (const offset of treadOffsets(site.count, survey.gauge)) {
        const half = (site.count === 4 || site.count === 2) && Math.abs(offset) < .5;
        const prop = ancientProp(map, half ? "half-step" : "step", x - Math.sin(yaw) * offset / CITY_UNIT, y,
          z + Math.cos(yaw) * offset / CITY_UNIT, yaw, site.count === 1 ? 1.25 : 1, site.height);
        prop.provenance = provenance;
        sink.props.push(prop);
      }
    } else {
      const y = kind === "drain" ? kerbLevel : WALK_Y + .084;
      const lift = map.hasTerrain ? terrainLayerLift(kind === "drain" ? Layer.kerb : Layer.sidewalk) : 0;
      const prop = ancientProp(map, kind, x, y + lift, z, yaw, 1, site.height);
      prop.provenance = provenance;
      sink.props.push(prop);
    }
  }
}

// Reuse the actual kerb intervals, already trimmed for side roads, junction returns and taper.
// The surveyed way and its side identify the source of each reconstructed joint.
export function ancientKerbs(sink: BackdropSink, index: DetailIndex, name: string | undefined, a: Point2, b: Point2, side: number): void {
  const { map } = index, survey = streetSurvey(map);
  if (!survey || !name) return;
  const provenance = survey.kerbs(name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  if (!provenance) return;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) * CITY_UNIT;
  if (length < .24) return;
  const yaw = Math.atan2(dz, dx), count = Math.max(1, Math.round(length / 1.03)), offset = side * .14 / CITY_UNIT;
  const y = kerbLevel + (map.hasTerrain ? terrainLayerLift(Layer.kerb) : 0);
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count;
    const x = a[0] + dx * t - Math.sin(yaw) * offset, z = a[1] + dz * t + Math.cos(yaw) * offset;
    if (index.inBuilding(x, z) || survey.sites.some(s => s.kind === "drain" && Math.hypot(s.at[0] - x, s.at[1] - z) < .35)) continue;
    const prop = ancientProp(map, "kerb", x, y, z, yaw, length / count - .012);
    prop.provenance = provenance;
    sink.props.push(prop);
  }
}
