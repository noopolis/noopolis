import type { HomePlace } from "./home-place.ts";
import type { MeshSink } from "./city-solids.ts";
import type { Bed, BedRoom, PlacedBed, Point3 } from "./interior-types.ts";
import { robotPillowHeight, robotPillowOffset } from "./robot-measures.ts";
import { bodyScaleOf } from "@noopolis/model";

export interface Bedding {
  depth: number; mattress: number; quilt: number; pillowInset: number; pillowDepth: number; pillowColor: string;
  foldColor: string;
}
export const modernBedding: Bedding = { depth: 2.18, mattress: .40, quilt: .45, pillowInset: .72, pillowDepth: .42, pillowColor: "#fff0ce", foldColor: "#6f9e9c" };
export const romanBedding: Bedding = { depth: 1.94, mattress: .76, quilt: .81, pillowInset: .55, pillowDepth: .32, pillowColor: "#e2c393", foldColor: "#a4503d" };
const foldThickness = .014;
const sleeper = { width: .74, pillowToAntenna: .32, pillowToToes: .96 };

// A berth belongs to its bedroom's original resident, even if they work in a different room by day.
// `aside`: someone alone in a double bed keeps to its open side, beside a second pillow.
export function bedPillows(mesh: MeshSink, room: BedRoom, x: number, z: number, width: number, bedding: Bedding, kitted = false, aside = false): Bed[] {
  const { depth, mattress, quilt, pillowInset, pillowDepth, pillowColor, foldColor } = bedding, pillowZ = z - pillowInset;
  // The foot of the duvet stays on the bed when the last person gets up. The moving
  // cloth covers this fold as the sheet is drawn up over the sleepers.
  const fold = z + depth / 2 - .81;
  if (!kitted) {
    mesh.box(x, quilt, fold + .405, width, foldThickness, .81, foldColor);
    mesh.box(x, quilt + foldThickness, fold + .037, width, .005, .074, "#e6d9c6");
  }
  const people = room.sleepers ?? room.people;
  const count = Math.max(1, people.length);
  const doubleSolo = aside && count === 1 && width >= 1.2;
  const lane = count === 2 ? Math.min(.74, width / count) : doubleSolo ? Math.max(.74, width / 2) : width / count;
  const beds: Bed[] = [];
  if (!kitted && doubleSolo) {
    const off = Math.min(.37, width * .238), p = people[0], scale = room.child ? .77 : p ? bodyScaleOf(p) : 1;
    for (const sx of [-1, 1]) mesh.box(x + sx * off, mattress, pillowZ, Math.min(.74, width / 2 - .06), quilt + robotPillowHeight * scale - mattress, pillowDepth, pillowColor);
  }
  for (let i = 0; i < count; i++) {
    const p = people[i], scale = room.child ? .77 : p ? bodyScaleOf(p) : 1;
    const side = x > 0 ? -1 : 1;
    const px = doubleSolo ? x + side * Math.min(.37, width * .238) : x + (i + .5 - count / 2) * lane;
    if (!kitted && !doubleSolo) mesh.box(px, mattress, pillowZ, count > 1 ? Math.min(.74, lane - .06) : .86, quilt + robotPillowHeight * scale - mattress, pillowDepth, pillowColor);
    if (p) beds.push({ id: p.id, at: [px, quilt, pillowZ + robotPillowOffset * scale],
      cover: { edge: Math.sign(px - x) || 1, id: people[0]!.id, width, offset: px - x, length: depth / 2 + pillowInset, height: quilt - .14, ...(foldColor !== modernBedding.foldColor && { color: foldColor }) },
      heading: -Math.PI / 2, scale, lane, headroom: pillowZ - (z - depth / 2), footroom: z + depth / 2 - pillowZ });
  }
  return beds;
}

// A city shell can squeeze one horizontal axis. Hold the helmet over its pillow
// and give the actual bed limits priority if an adult would overlap the next berth.
export function projectBeds(beds: readonly Bed[], project: (point: Point3) => Point3, sx: number, sy: number,
  sz: number): PlacedBed[] {
  return beds.map(bed => {
    const scale = Math.min(bed.scale * sy, bed.lane * sx / sleeper.width,
      bed.headroom * sz / sleeper.pillowToAntenna, bed.footroom * sz / sleeper.pillowToToes);
    const [x, y, z] = bed.at, at = project([x, y, z - robotPillowOffset * bed.scale]);
    at[2] += robotPillowOffset * scale;
    const c = bed.cover;
    const cover = { edge: c.edge, id: c.id, width: c.width * sx, offset: c.offset * sx, length: c.length * sz, height: c.height * sy, ...(c.color && { color: c.color }) };
    return { id: bed.id, at, heading: bed.heading, scale, cover };
  });
}

export function bedEdges(beds: Bed[]): HomePlace[] {
  return beds.map(({ id, at: [x, top, z], scale, footroom }) => ({
    at: [x, top + foldThickness, z - robotPillowOffset * scale + footroom - .18], heading: Math.PI / 2, aisleX: x, posture: "seated", resident: id,
  }));
}

// Keep the top surface continuous to the foot, where someone sits on the bed edge.
export function bedQuilt(m: MeshSink, x: number, z: number, width: number, bedding: Bedding, start: number, colour: string): void {
  const end = bedding.depth / 2;
  m.box(x, bedding.mattress, z + (start + end) / 2, width + .03, bedding.quilt - bedding.mattress, end - start, colour);
}
