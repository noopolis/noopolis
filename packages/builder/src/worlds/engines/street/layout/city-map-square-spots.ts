// Where visitors to an open square or park on a real map stand: a ring of spots around its middle, each at the end of
// a path of its own from there, clear of the edge and of the way in from the door. A visitor resting on a spot keeps
// it until leaving, so none may sit on the one way everyone else walks in and out.
import { pointInRing } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// Spots stand this many resident heights apart, a few paces from the middle, at most this many to a square.
const PITCH = 1.4;
const RING_PACES = 3;
const MOST = 18;

const segmentGap = ([px, pz]: Point2, [ax, az]: Point2, [bx, bz]: Point2): number => {
  const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz;
  const t = length2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / length2)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
};

/** Standing spots on the open ground `ring` around its middle `stay`, away from the way in from `door`. */
export function openGroundSpots(ring: readonly Point2[], stay: Point2, door: Point2, scale: number): Point2[] {
  const pitch = PITCH * scale, radius = RING_PACES * pitch;
  const count = Math.min(MOST, Math.floor((2 * Math.PI * radius) / pitch));
  const toward = Math.atan2(door[1] - stay[1], door[0] - stay[0]);
  const spots: Point2[] = [];
  for (let i = 0; i < count; i++) {
    // Start opposite the door and alternate sides, so a small square fills its far side first.
    const step = Math.ceil(i / 2) * (i % 2 ? 1 : -1), angle = toward + Math.PI + (step * 2 * Math.PI) / count;
    const at: Point2 = [stay[0] + Math.cos(angle) * radius, stay[1] + Math.sin(angle) * radius];
    const roomy = [0, 1, 2, 3].every(k => pointInRing([at[0] + Math.cos(k * Math.PI / 2) * pitch, at[1] + Math.sin(k * Math.PI / 2) * pitch], ring));
    if (roomy && segmentGap(at, stay, door) > pitch) spots.push(at);
  }
  return spots;
}
