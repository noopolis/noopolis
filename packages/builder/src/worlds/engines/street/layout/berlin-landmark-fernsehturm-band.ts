// The middle of the Sphere café's floor, the oak ring between the walk round the lift core and the Drehring, dressed
// where Max's ways from the counter to the tables never run (berlin-landmark-fernsehturm-aisles.test.ts keeps them
// 80 cm clear): on the far side from the tables a rug with a standing table and a plant beside it, the pastry case by
// the counter's end, and across the core a second standing table between plants. Each piece is drawn in metres about
// its own middle, turned to run along the ring, and set at its angle round the core and its distance from the middle.
import {
  citySolids, illuminated, patternedRug, pottedPlant, roundTable, type CitySolids, type MeshSink,
} from "../../../shared/layout/index.ts";
import { SPHERE_CAFE_LOOK as LOOK } from "./skin-berlin-landmarks.ts";
import type { Point3 } from "./street-path-types.ts";

const DEG = Math.PI / 180, FLOOR = .136, STAND_TOP = FLOOR + 1.08;

type Spot = readonly [degrees: number, metres: number];
/** Where the middle floor's pieces stand: degrees round the core in the plan and metres from its middle. */
export const BAND_SPOTS: { rug: Spot; stands: readonly Spot[]; plants: readonly Spot[]; pastry: Spot } = {
  rug: [195, 4.4], stands: [[195, 4.4], [352, 4.6]], plants: [[163, 5.4], [334, 5.1], [17, 5.2]], pastry: [222, 4.3],
};

// The pastry case: a wooden cabinet with a lit glass shelf of cakes, buns and croissants over its counter top, steel
// corner posts and a steel lid, its lamp under the lid lit after dusk. Its length runs along x.
function pastryCase(m: MeshSink): void {
  const l = 1.3, d = .6, deck = FLOOR + .84, lid = FLOOR + 1.22;
  m.box(0, FLOOR, 0, l, deck - FLOOR, d, LOOK.caseBody);
  m.box(0, FLOOR + .06, -d / 2 - .002, l - .1, deck - FLOOR - .14, .004, LOOK.casePanel);
  m.box(0, deck, 0, l - .04, .025, d - .04, LOOK.caseShelf);
  m.box(0, deck + .2, .06, l - .1, .012, d * .5, LOOK.caseGlass);
  for (const [row, y, z] of [[0, deck + .025, -.12], [1, deck + .025, .12], [2, deck + .212, .06]] as const)
    for (let i = 0; i < 6; i++) {
      const x = -l / 2 + .14 + i * (l - .28) / 5, paint = LOOK.pastries[(i + row * 2) % LOOK.pastries.length]!;
      if ((i + row) % 2) m.box(x, y, z, .12, .05, .09, paint);
      else {
        m.box(x, y, z, .1, .035, .1, paint);
        m.oval(x, y + .035, z, .06, .06, paint, 8);
      }
    }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * (l / 2 - .015), deck, sz * (d / 2 - .015), .025, lid - deck, .025, LOOK.caseSteel);
  m.box(0, lid - .012, 0, l - .12, .01, .06, illuminated(LOOK.caseLamp));
  m.box(0, lid, 0, l, .025, d, LOOK.caseSteel);
}

// Draws `piece` in metres about its middle, turned to run along the ring at `spot`, into `m` in plan units, standing on
// the floor.
function place(m: CitySolids, cx: number, cz: number, k: number, [degrees, metres]: Spot, piece: (local: MeshSink) => void): void {
  const local = citySolids(), a = degrees * DEG, turn = a + Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn);
  const ox = metres * Math.cos(a), oz = metres * Math.sin(a);
  piece(local);
  for (const face of local.faces) m.surface(face.points.map(([x = 0, y = 0, z = 0]): Point3 =>
    [cx + (ox + x * c - z * s) * k, FLOOR + (y - FLOOR) * k, cz + (oz + x * s + z * c) * k]), face.paint, face.owner);
}

/** Dresses the middle floor of the Sphere café round the core at (cx, cz), `k` plan units to the metre. */
export function middleFloor(m: CitySolids, cx: number, cz: number, spacing: number, k: number): void {
  const spot = ([degrees, radius]: Spot): Spot => [degrees, radius * spacing / k];
  place(m, cx, cz, k, spot(BAND_SPOTS.rug), (local) => patternedRug(local, 0, 0, 2.6, 1.7, LOOK.rug));
  for (const point of BAND_SPOTS.stands) place(m, cx, cz, k, spot(point), (local) => roundTable(local, 0, 0, .32, STAND_TOP, LOOK.standTop, LOOK.standFoot));
  for (const point of BAND_SPOTS.plants) place(m, cx, cz, k, spot(point), (local) => pottedPlant(local, 0, 0, 0, 1.05, LOOK.pot));
  place(m, cx, cz, k, spot(BAND_SPOTS.pastry), pastryCase);
}
