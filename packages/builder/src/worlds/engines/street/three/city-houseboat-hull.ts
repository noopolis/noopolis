// A houseboat's hull on water sunk below the street (city-canal-level.ts): a dark steel or painted band round its
// outline from just under the water up to the deck its cabin stands on. Where the water lies flush with the street the
// houseboat stays a plain cabin on the water.
import type { Point2 } from "../../../shared/layout/index.ts";
import { houseboatKit } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { canalDrop, HULL, waterLevel } from "../layout/city-canal-level.ts";
import { rgb, wallLight, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";

const HULLS = ["#1d2126", "#1f2b3a", "#24382c", "#4a1f1d", "#2b2b2b"].map(rgb);

/** The hull under a houseboat's cabin outline, its colour picked by the boat's seed. */
export function drawHull(sink: BackdropSink, ring: readonly Point2[], seed: number, city: string): void {
  if (canalDrop(city) <= 0 || ring.length < 3) return;
  const level = waterLevel(city), color = HULLS[seed % HULLS.length]!;
  const facing = Math.sign(ring.reduce((area, point, index) => {
    const next = ring[(index+1) % ring.length]!;
    return area + point[0]*next[1] - next[0]*point[1];
  }, 0)) || 1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-4) continue;
    const dx = (b[0]-a[0])/len, dz = (b[1]-a[1])/len, light = wallLight(dz*facing, -dx*facing);
    function fit(parts: typeof houseboatKit.panel, center: number, length: number): void {
      for (const part of parts) {
        const tint = part.paint === "ink" ? color : rgb(part.paint);
        const points = part.points.map(([along = 0, up = 0, out = 0]): Point3 => {
          const distance = center + along*length, offset = facing*out/CITY_UNIT;
          return [a[0]+distance*dx+offset*dz, level+HULL*up/.9, a[1]+distance*dz-offset*dx];
        });
        for (const [first,second,third] of part.faces)
          sink.triangle(points[first!]!,points[second!]!,points[third!]!,tint,light);
      }
    }
    fit(houseboatKit.panel,len/2,len);
    if (len*CITY_UNIT > 3) for (const fraction of [.18,.82]) fit(houseboatKit.fender,len*fraction,1/CITY_UNIT);
  }
}
