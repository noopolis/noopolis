// How wide a carriageway's ground is along it: its profile's half-width, eased to another where the ground tapers it
// into a wider or narrower way (city-ground-tapers.ts). Kerb faces and crossings read it to stand on the ground's
// own kerbs.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import type { GroundLine, WayWidths } from "./city-detail-index.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { drawnPoints } from "../layout/city-way-drawn.ts";
import { taperedLine, wayAdjustmentsOf, type WayAdjustment } from "./city-ground-tapers.ts";

interface Taper { points: Point2[]; halfs: number[] }

/** The ground's half-widths of a map's ways, found by place along each. */
export class GroundWidths implements WayWidths {
  private readonly adjustments: Map<MapWay, WayAdjustment>;
  private readonly tapers = new Map<MapWay, Taper | null>();

  private readonly ways: readonly MapWay[];

  constructor(map: CityMap) {
    this.ways = map.ways;
    this.adjustments = wayAdjustmentsOf(map.ways, cityRoadNorms(map.city).mergeTaperRatio);
  }

  private taperOf(way: MapWay): Taper | null {
    let taper = this.tapers.get(way);
    if (taper === undefined) {
      const half = wayProfile(way).half, tapered = taperedLine(drawnPoints(this.ways, way), half, this.adjustments.get(way));
      taper = tapered && tapered.halfs.some((h) => Math.abs(h - half) > 1e-3) ? tapered : null;
      this.tapers.set(way, taper);
    }
    return taper;
  }

  lineAlong(way: MapWay, points: readonly Point2[]): GroundLine | null {
    const taper = this.taperOf(way);
    if (!taper) return null;
    // The taper's points lie on the drawn line, past its trimmed start; place them among the given points by distance.
    const along = (line: readonly Point2[], from: number): number[] => {
      const out = [from];
      for (let i = 1; i < line.length; i++) out.push(out[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
      return out;
    };
    const given = along(points, 0), stops = along(taper.points, this.adjustments.get(way)?.start?.setback ?? 0);
    const out: Point2[] = [], starts: number[] = [];
    let k = 0;
    points.forEach((p, i) => {
      starts.push(out.length);
      out.push(p);
      if (i + 1 === points.length) return;
      while (k < stops.length && stops[k]! <= given[i]! + 1e-3) k++;
      for (; k < stops.length && stops[k]! < given[i + 1]! - 1e-3; k++) out.push(taper.points[k]!);
    });
    return { points: out, halfs: out.map(([x, z]) => this.halfAt(way, x, z)), starts };
  }

  halfAt(way: MapWay, x: number, z: number): number {
    const half = wayProfile(way).half, taper = this.taperOf(way);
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
