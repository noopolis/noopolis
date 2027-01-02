// The train and its platform share a simulation clock. A station entering the view can
// replay that moment directly, without advancing off-screen passenger paths every frame.
import { qualityChoice } from "../../../core/index.ts";
import { visibleGroundBounds, type AxisView } from "../../../shared/layout/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import { ROAD_Y } from "../layout/city-map-levels.ts";

export type StationWindow = (west: number, east: number, north: number, south: number) => boolean;

export function stationWindow(camera: AxisView): StationWindow | undefined {
  if (camera.perspective || !(globalThis.navigator?.maxTouchPoints > 0) || !automaticPhone() || qualityChoice() !== "auto") return;
  // Include the ends of the stairs, the forecourt, raised tracks and the next short pan.
  const [l, r, n, f] = visibleGroundBounds(camera, ROAD_Y, 64);
  return (west, east, north, south) => west <= r && east >= l && north <= f && south >= n;
}
