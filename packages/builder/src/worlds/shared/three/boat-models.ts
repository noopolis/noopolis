// The boats: a canal boat (with a mast and square sail in a Roman layout) and a harbour passenger ferry such as
// Amsterdam's GVB IJ ferries, a double-ended hull about 36 m long with an open deck for walkers and bicycles, glazed
// shelters along both sides and the wheelhouse raised on a bridge over the middle. Local +X is the direction of
// travel, +Y up; every dimension is in the city's model metres.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import type { Point } from "../layout/scene-camera.ts";
import { cream, glass, strip } from "./vehicle-parts.ts";

const HULL = "#24467a", BAND = "#eef1f2", DECK = "#6d7377", RAIL = "#e8ecee", ROOF = "#f4f6f7";
const LENGTH = 15, BEAM = 4.6, FREEBOARD = .55;

// The hull's plan: square-ended both ways, its corners cut back so either end leads.
function ring(y: number, grow: number): Point[] {
  const x = LENGTH / 2 * grow, z = BEAM / 2 * grow, cut = 1.1 * grow;
  return [[-x, y, -z + cut], [-x + cut, y, -z], [x - cut, y, -z], [x, y, -z + cut], [x, y, z - cut], [x - cut, y, z], [-x + cut, y, z],
    [-x, y, z - cut]];
}

export function boat(m: MeshSink, roman: boolean): void {
  const bottom: Point[] = [[-1.51, -.12, -.31], [.78, -.12, -.38], [1.61, -.12, 0], [.78, -.12, .38], [-1.51, -.12, .31]];
  const deck = bottom.map(([x = 0, , z = 0]): Point => [x * 1.12, .23, z * 1.58]);
  for (let i = 0; i < deck.length; i++) strip(m, bottom, deck, i, (i + 1) % deck.length, roman ? "#a77a4f" : "#4c7175", .86);
  m.face(deck, "#d3ae7e");
  if (roman) {
    m.box(.07, .24, 0, .075, 1.72, .07, "#866547");
    m.face([[-.75, 1.69, -.034], [.14, 1.89, -.034], [.44, .74, .13], [-.61, .71, .10]], "#eadcbb");
  } else {
    m.box(-.46, .23, 0, 1.40, .43, .75, glass);
    m.box(-.46, .66, 0, 1.59, .12, .86, cream);
  }
}

export function ferry(m: MeshSink): void {
  const keel = ring(-.25, .9), waist = ring(.25, 1), deck = ring(FREEBOARD, 1);
  for (let i = 0; i < keel.length; i++) {
    strip(m, keel, waist, i, (i + 1) % keel.length, HULL, .86);
    strip(m, waist, deck, i, (i + 1) % keel.length, BAND, .92);
  }
  m.face(deck, DECK);
  for (const side of [-1, 1]) {
    const edge = side * (BEAM / 2 - .08);
    // Railings along the open deck and across both ends' ramps.
    m.box(0, FREEBOARD, edge, LENGTH - 2.4, .46, .06, RAIL);
    m.box(side * (LENGTH / 2 - .1), FREEBOARD, 0, .06, .46, BEAM - 2.4, RAIL);
    // A glazed shelter along each side, lit inside after dusk.
    const shelter = side * (BEAM / 2 - .55);
    m.box(0, FREEBOARD, shelter, 6.4, .95, .9, illuminated("#d8e6ea"));
    m.box(0, FREEBOARD + .3, shelter, 6.5, .55, .92, glass);
    m.box(0, FREEBOARD + .95, shelter, 6.8, .1, 1.05, ROOF);
    // The bridge's legs stand on the shelters' roofs.
    for (const end of [-1, 1]) m.box(end * 1.1, FREEBOARD + 1.05, shelter, .2, .75, .2, BAND);
  }
  // The wheelhouse across the middle, with a window band all round, and its mast and lights.
  const floor = FREEBOARD + 1.8;
  m.box(0, floor - .12, 0, 2.6, .12, BEAM - .4, BAND);
  m.box(0, floor, 0, 2.3, .85, 2.8, BAND);
  m.box(0, floor + .3, 0, 2.36, .38, 2.86, illuminated("#cfe0e6"));
  m.box(0, floor + .85, 0, 2.6, .12, 3.1, ROOF);
  m.box(0, floor + .97, 0, .08, 1.2, .08, RAIL);
  m.box(0, floor + 2.12, 0, .16, .12, .16, illuminated("#fff6d8"));
}
