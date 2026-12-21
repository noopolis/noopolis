// A separate stair hall beyond the apartment door. The opening, treads and walking line share one centre.
import type { MeshSink } from "./city-solids.ts";
import { earClip, keyhole, type Point2 } from "./footprint-geometry.ts";
import type { FloorStairs, Point3 } from "./interior-types.ts";
import type { PlaceFrame } from "./place-frame.ts";
import type { StairStep } from "./stair-steps.ts";

const stone = "#d9cbb0", wood = "#835535", iron = "#38332e", brass = "#c69b58";
const turn = 2 * Math.PI;

export function circularStair(m: MeshSink, owner: string, frame: PlaceFrame, ring: Point2[], index: number, k: number): FloorStairs {
  const [a, b] = frame.party![0]!, door = a[0], z = (frame.layout.hall[0] + frame.layout.hall[1]) / 2;
  const side = Math.sign(door), top = .145 * k, radius = 1.48 * k;
  const end = ring.reduce((p, q) => side * q[0] > side * p[0] ? q : p);
  const cx = end[0] - side * 1.38 * radius, cz = end[1];
  const polar = (angle: number, r: number, y: number): Point3 => [cx - side * r * Math.cos(angle), y, cz + r * Math.sin(angle)];
  const hole = Array.from({ length: 32 }, (_, i): Point2 => {
    const [x, , depth] = polar(turn * i / 32, radius, 0);
    return [x, depth];
  });
  m.tag(owner);
  for (const tri of earClip(keyhole(index ? [ring, hole] : [ring])))
    m.face(tri.map(([x, depth]): Point3 => [x, top, depth]), "#c6b89f");
  // The door opens against the landing wall, clear of the route from the hall.
  const gap = .57 * k;
  for (const p of [a, b]) {
    const jamb = z + Math.sign(p[1] - z) * gap;
    m.box(door, top, (jamb + p[1]) / 2, .08, .95 * k, Math.abs(jamb - p[1]), stone);
    m.box(door, top, jamb, .11, 1.94 * k, .06, wood);
  }
  m.box(door, top + 1.94 * k, z, .11, .065, 2 * gap + .06, wood);
  m.box(door + side * gap, top, z + gap, 2 * gap, 1.9 * k, .04, wood);
  m.box(door + side * gap * 1.8, top + k, z + gap, .05, .05, .11, brass);

  // Close the sector between the last tread from below and the first tread up.
  if (index) for (let i = -2; i < 2; i++)
    m.face([[cx, top, cz], polar(i * .21, radius + .01, top), polar((i + 1) * .21, radius + .01, top)], stone);
  const foot: Point3 = [door + side * .25, top, z];
  const landing = cx - side * (radius + .32);
  function flight(floor: number, offset: number): StairStep[] {
    const rise = frame.levels[floor + 1]! - frame.levels[floor]!;
    const count = Math.max(16, Math.ceil(rise / (.19 * k))), riser = rise / count;
    const path: StairStep[] = [{ at: [landing, 0, cz], riser }];
    m.box(cx, top + offset, cz, .15, rise, .15, iron);
    const angle = (i: number) => -.42 - (turn - .84) * i / count;
    for (let i = 0; i <= count; i++) {
      const t = angle(i), y = top + offset + i * riser;
      path.push({ at: polar(t, radius * .68, i * riser), riser });
      const [x, , depth] = polar(t, radius * .96, y);
      m.box(x, y, depth, .025, .86 * k, .025, iron);
      if (i === count) break;
      const next = angle(i + 1), tread = y + riser;
      const p = polar(t, radius, tread), q = polar(next, radius, tread);
      m.face([[cx, tread, cz], p, q], i % 2 ? "#c39a71" : "#b28960");
      m.face([[cx, y, cz], [p[0], y, p[2]], p, [cx, tread, cz]], wood);
      const [nx, , nz] = polar(next, radius * .96, y);
      m.box((x + nx) / 2, y + .84 * k, (depth + nz) / 2, Math.hypot(nx - x, nz - depth) + .025, .055, .045, wood, Math.atan2(nz - depth, nx - x));
    }
    path.push({ at: [landing, rise, cz], riser });
    return path;
  }
  if (index) {
    m.tag("@stairs/" + (index - 1));
    flight(index - 1, frame.levels[index - 1]! - frame.levels[index]!);
  }
  m.tag("@stairs/" + (index + 1));
  const path = index + 2 < frame.levels.length ? flight(index, 0) : undefined;
  m.tag(owner);
  return { index, at: [cx, top + k, cz], foot, top: foot, path };
}
