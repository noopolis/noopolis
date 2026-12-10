// Where a resting body look meets the furniture the classic robot uses: a chair seat or a mattress. Both are anchored
// in the robot's own metres (layout/robot-measures.ts): seated, the seat surface is robotSeatHeight above the anchor
// and the pelvis is over it; asleep, the mattress is at the anchor's height with the pillow toward +X. A look draws its
// resting shape in its own frame and is placed here in anchor metres, then divided by the scale it is drawn at, so
// any look of any size lands on the same seat or bed: no floating, no sinking, inside the furniture's footprint.
import { cityMesh, type CitySolids, type MeshSink } from "./city-mesh.ts";
import { robotPillowHeight, robotSeatHeight, type Point } from "../layout/index.ts";

export type Rest = "seated" | "sleeping";

// The furniture in anchor metres: the seat a robot pelvis rests on, and the sleeper's lane of a bed.
// A creature on a chair may put its head past the front edge, as far as the robot's hands reach.
export const seatArea = Object.freeze({ back: -.2, front: .3, reach: .48, half: .3, surface: robotSeatHeight });
export const bedArea = Object.freeze({ toes: -.62, crown: .66, half: .4, pillow: .13, pillowTop: robotPillowHeight });

/** How a look rests: its drawn scale, its offset in anchor metres, how far it lifts its head onto the pillow and
 * whether it dims its lights. */
export interface RestPlace {
  scale: number;
  dx: number;
  dy: number;
  // What lies over the pillow rises this far (anchor metres), as the robot's neck does, to rest on top of it.
  lift?: number;
  // A machine asleep: its lamps go dark.
  dark?: boolean;
}

const ramp = (x: number, a: number, b: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Where a sleeper's neck bends up from the mattress: all of the way by the pillow's edge.
const neck = (x: number): number => ramp(x, bedArea.pillow - .09, bedArea.pillow);

const surfaced = (m: MeshSink): m is CitySolids => "surface" in m;

/** A draw moved through a point map, face by face, with its paints (and lamps, unless dimmed) kept. */
export function remapped(draw: (m: MeshSink) => void, map: (p: Point) => Point, dark = false): (m: MeshSink) => void {
  return (m) => {
    const source = cityMesh();
    draw(source);
    for (const face of source.faces) {
      const paint = dark && face.paint.emissive ? { css: face.paint.css, rgb: face.paint.rgb, emissive: false } : face.paint;
      if (surfaced(m)) m.surface(face.points.map(map), paint, null, null);
      else {
        const hex = "#" + paint.rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
        m.face(face.points.map(map), paint.emissive ? { hex, emissive: true } : hex);
      }
    }
  };
}

/** A resting draw placed on its furniture, in the model frame of its drawn scale. */
export function restPlaced(draw: (m: MeshSink) => void, place: RestPlace): (m: MeshSink) => void {
  const { scale: s, dx, dy, lift = 0, dark } = place;
  return remapped(draw, ([x = 0, y = 0, z = 0]) => {
    const ax = x * s + dx;
    return [ax / s, (y * s + dy + lift * neck(ax)) / s, z];
  }, dark);
}

/** Every point a draw makes. */
function pointsOf(draw: (m: MeshSink) => void): Point[] {
  const probe = cityMesh();
  draw(probe);
  return probe.faces.flatMap((face) => face.points);
}

const lowest = (points: readonly Point[]): number => points.reduce((low, [, y = 0]) => Math.min(low, y), Infinity);

/** How a shape fits its furniture: a humanoid lays its head on the pillow; a creature may reach past the seat's edge. */
export interface RestFit { drape?: boolean; reach?: boolean }

/**
 * Fit a resting shape onto its furniture at no more than its walking size: on the seat, centred over it; in bed, over
 * the whole lane with its body on the mattress and what reaches the pillow lifted onto it (`drape`), or on the
 * mattress below the pillow, its front end against it (a machine or an animal).
 */
export function fitRest(draw: (m: MeshSink) => void, size: number, rest: Rest, { drape = false, reach = false }: RestFit = {}): RestPlace {
  const points = pointsOf(draw);
  let x0 = Infinity, x1 = -Infinity, wide = 0;
  for (const [x = 0, , z = 0] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); wide = Math.max(wide, Math.abs(z)); }
  const [from, to, half, surface] = rest === "seated"
    ? [seatArea.back, reach ? seatArea.reach : seatArea.front, seatArea.half, seatArea.surface]
    : [bedArea.toes, drape ? bedArea.crown : bedArea.pillow, bedArea.half, 0];
  const scale = Math.min(size, (to - from) / Math.max(1e-6, x1 - x0), half / Math.max(1e-6, wide));
  const dx = rest === "sleeping" && !drape ? to - x1 * scale : (from + to) / 2 - (x0 + x1) / 2 * scale;
  if (rest === "seated" || !drape) return { scale, dx, dy: surface - lowest(points) * scale, dark: rest === "sleeping" };
  const at = ([x = 0, y = 0, z = 0]: Point): Point => [x * scale + dx, y * scale, z];
  const placed = points.map(at), body = placed.filter(([x = 0]) => x < bedArea.pillow), head = placed.filter(([x = 0]) => x >= bedArea.pillow);
  const dy = -lowest(body.length ? body : placed), lift = head.length ? Math.max(0, bedArea.pillowTop - lowest(head) - dy) : 0;
  return { scale, dx, dy, lift, dark: true };
}
