// What a street photo shows of a house's front, one number a house in the city's surveyed file (roof-faces.json
// `fronts`): the kind of front, and the parts it has. The facade shader draws the kind (front-kind-chunks.ts), the
// Berlin fronts the parts that stand out (three/city-backdrop-altbau.ts).

import { CITY_UNIT } from "@noopolis/model";

/** The kind is the low three bits: an old plaster house with stone frames and hoods, a slab of large panels, a grid
 *  with tall glass, a plain plaster house, a palace (city-backdrop-palace.ts): a base under a main floor of tall
 *  windows with pediments and a low top floor. Every part is a bit of its own; `last` counts the loggias of a slab from
 *  the far end of its front. A palace has round windows in its base (`arches`) or on its main floor (`rounds`), a base of
 *  large stones (`stone`), a railing on its cornice, and pilasters over the middle part or over the whole front. An open
 *  front (three/city-backdrop-open-front.ts) is mostly wall with loggias: one a column, or with a bowed balcony each
 *  (`balconies`), or in the last column alone. `none` is a house as the map draws it, without the parts nobody has seen. */
export const Front = { none: 0, old: 1, slab: 2, grid: 3, plain: 4, palace: 5, open: 6, shops: 8, arches: 16, balconies: 32, bays: 64, stone: 128, last: 256,
  pilasters: 512, colonnade: 1024, rounds: 2048, railing: 4096 } as const;

/** What photos show of the upper windows and the wall between them, in the bits of a front's number over its parts. Zero in
 *  a field leaves it as the shader draws any front. `wide`: the window's share of its column, `high`: its share of the
 *  storey (PANE_WIDE, PANE_HIGH in shared/three/front-kind-chunks.ts), `panes`: a cross, one pane, two, three with a
 *  crossbar, or a crossbar alone, then a round head, dark frames, a band at each floor, a cornice, and a wall of bare brick. The wall's vertices carry them beside their colour, as an old house's stucco. */
export const Pane = { wide: 1, high: 8, panes: 32, round: 256, dark: 512, bands: 1024, cornice: 2048, brick: 4096 } as const;
const PANE_FROM = 8192;
export const paneOf = (front: number): number => Math.floor(front / PANE_FROM);
export const withPane = (front: number, pane: number): number => (front % PANE_FROM) + PANE_FROM * pane;

/** How balconies are closed, in bits over the floors they hang on: iron bars without any, else a parapet of the house's own
 *  plaster, white or red, or a pane of glass. `round`: they swing out in a curve. `flush`: only the rail, in the plane of
 *  the wall, before a tall window or a loggia. */
export const Rail = { plaster: 256, white: 512, red: 1024, round: 2048, glass: 4096, flush: 8192 } as const;

export const frontOf = (front: number): number => front & 7;
export const hasPart = (front: number, part: number): boolean => (front & part) !== 0;

/** The house's seed with what the shader draws of the front in its four high bits. Shops and arches together are a
 *  palace: its base has the other two, and the round windows of its main floor take one more bit. */
export const frontSeed = (seed: number, front: number): number => frontOf(front) === Front.palace
  ? (seed & 15) + (hasPart(front, Front.rounds) ? 16 : 0) + 32 * (3 + (hasPart(front, Front.arches) ? 4 : 0) + (hasPart(front, Front.stone) ? 8 : 0))
  : (seed & 31) + 32 * (
  (hasPart(front, Front.shops) ? 1 : 0) + (hasPart(front, Front.arches) ? 2 : 0)
  + (frontOf(front) === Front.slab ? 4 : 0) + (hasPart(front, Front.stone) ? 8 : 0));

/** What an old plaster house shows of its stucco, one number a house in the same file (`stucco`): whether it is still
 *  there or was taken off, a ground floor cut like large stones or with shops, a heavy cornice, a band at each floor, and
 *  the hoods over the windows of the first, the second and the third floor, two bits each. The floors above have flat
 *  hoods when any floor has some. `base`: a brick house over a ground floor of light stone.
 *  `ashlar`: the wall of a passage is of cut stone (three/city-backdrop-arch.ts). The wall's vertices carry the number beside their colour (three/ancient-ink.ts). */
export const Stucco = { kept: 1, stone: 2, shops: 4, cornice: 8, bands: 16, hoods: 32, base: 2048, ashlar: 4096 } as const;
/** Of the old houses in the same file: one that the photos show to be newer, plain plaster; and one that stays as the map
 *  draws it, without balconies that nobody has seen. */
export const OLD_NEWER = -1, OLD_UNSEEN = -2;
export const HOODS = ["none", "flat", "triangle", "round"] as const;
export type Hood = typeof HOODS[number];
export const stuccoOf = (parts: number, ...hoods: Hood[]): number => hoods.reduce((sum, hood, i) => sum + HOODS.indexOf(hood) * Stucco.hoods * 4 ** i, parts);

/** Where a front's windows stand: the width of a window column, the height of the ground floor and of each storey over
 *  it, in units. */
export interface FrontGrid { bay: number; ground: number; storey: number }
/** The storeys the facade shader draws (shared/three/facade-shader.ts), and those of a front without a measured grid. */
export const SHADER_GRID = { ground: 1.65, storey: 1.3 } as const;
/** Where the windows of an old plaster house stand that no photo has measured: columns, ground floor and storeys as wide
 *  and high as in the measured ones, with the storeys stretched to end under the cornice. */
export function oldGrid(eave: number): FrontGrid | undefined {
  const bay = 1.75 / CITY_UNIT, ground = 4.9 / CITY_UNIT, room = eave - ground - 0.9 / CITY_UNIT, storeys = Math.round(room / (3.45 / CITY_UNIT));
  return storeys > 0 ? { bay, ground, storey: room / storeys } : undefined;
}
/** What a street photo shows of a house. */
export interface PhotoFront { front?: number; stucco?: number; grid?: FrontGrid | undefined }
/** The front that a part of a building wears, its storeys at the heights of the building's own: none on a dome or on a
 *  part that starts over the ground floor. */
export function partFront({ front, stucco, grid }: PhotoFront, { base, roof }: { base: number; roof: string }): PhotoFront | undefined {
  if ((!front && stucco === undefined) || roof === "dome" || base > (grid ?? SHADER_GRID).ground - 0.4) return undefined;
  return { ...(front && { front }), ...(stucco !== undefined && { stucco }), grid: grid && { ...grid, ground: grid.ground - base } };
}
/** A height over a front's foot in the shader's storeys: a wall's own floors then fall on the shader's. The ground floor
 *  has a scale of its own, so a wall is cut at its top (three/city-backdrop-wall-pieces.ts). */
export const shaderHeight = (grid: FrontGrid | undefined, up: number, ground = !!grid && up < grid.ground): number =>
  !grid ? up : ground ? up * SHADER_GRID.ground / grid.ground : SHADER_GRID.ground + (up - grid.ground) * SHADER_GRID.storey / grid.storey;
