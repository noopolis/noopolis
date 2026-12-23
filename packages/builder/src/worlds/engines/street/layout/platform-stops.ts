// Which of a line's two directions calls at a platform. Trains keep to the right of their travel, so a platform on
// the right of the line serves trains towards its last stop, and a platform on the left serves trains back.
import type { Point2 } from "./street-path-types.ts";
import { projectOnSegment } from "./city-map-plane.ts";

interface PlatformLine {
  readonly points: readonly Point2[];
  readonly stops: readonly { readonly id: string }[];
}

/** The nearest point of the line: how far the platform's middle lies from it and whether it lies on the right. */
export function platformBesideLine(line: PlatformLine, middle: Point2): { readonly distance: number; readonly forward: boolean } {
  let distance = Infinity, right = 0;
  for (let i = 1; i < line.points.length; i++) {
    const a = line.points[i - 1]!, b = line.points[i]!, near = projectOnSegment(middle, a, b);
    if (near.distance >= distance) continue;
    distance = near.distance;
    right = (middle[1] - near.at[1]) * (b[0] - a[0]) - (middle[0] - near.at[0]) * (b[1] - a[1]);
  }
  return { distance, forward: right > 0 };
}

/** The circuit's stop on one side of a station. A train turns at the ends of its line, so there one side has none. */
export function platformStopIds(line: PlatformLine, stopId: string, forward: boolean): readonly string[] {
  const first = line.stops[0]?.id === stopId, last = line.stops.at(-1)?.id === stopId;
  if (forward ? last : first) return [];
  return [forward || last ? stopId : `${stopId}-r`];
}
