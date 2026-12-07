// How wide a carriageway's ground is along it: its profile's half-width, eased to another where the ground tapers it
// into a wider or narrower way (city-ground-tapers.ts). Kerb faces and crossings read it to stand on the ground's
// own kerbs.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import type { WayWidths } from "./city-detail-index.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { taperedLine, wayAdjustmentsOf, type WayAdjustment } from "./city-ground-tapers.ts";

interface Taper { points: Point2[]; halfs: number[] }

/** The ground's half-widths of a map's ways, found by place along each. */
export class GroundWidths implements WayWidths {
  private readonly adjustments: Map<MapWay, WayAdjustment>;
  private readonly tapers = new Map<MapWay, Taper | null>();

  constructor(map: CityMap) {
    this.adjustments = wayAdjustmentsOf(map.ways, cityRoadNorms(map.city).mergeTaperRatio);
  }

  halfAt(way: MapWay, x: number, z: number): number {
    const half = wayProfile(way).half;
    let taper = this.tapers.get(way);
    if (taper === undefined) {
      const points = way.points.filter((p, i) => i === 0 || p[0] !== way.points[i - 1]![0] || p[1] !== way.points[i - 1]![1]);
      const tapered = taperedLine(points, half, this.adjustments.get(way));
      taper = tapered && tapered.halfs.some((h) => Math.abs(h - half) > 1e-3) ? tapered : null;
      this.tapers.set(way, taper);
    }
    if (!taper) return half;
    // The half-width at the foot of the nearest piece of the tapered line.
    let best = Infinity, at = half;
    for (let i = 0; i + 1 < taper.points.length; i++) {
      const a = taper.points[i]!, b = taper.points[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
      const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < best) { best = d; at = taper.halfs[i]! + (taper.halfs[i + 1]! - taper.halfs[i]!) * t; }
    }
    return at;
  }
}
