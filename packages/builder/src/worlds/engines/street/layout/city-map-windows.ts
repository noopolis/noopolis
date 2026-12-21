// The windows of a place's building, drawn into its solids the way the backdrop's facade shader paints every other
// building (facade-shader.ts): a column of windows each bay of an outer wall, one on each storey of the place's own
// floors, framed, with a sill and a cornice on a house, lit after dusk in a fixed share; tall arched windows on a
// church. A wall a neighbour stands against has windows only above it. Drawn as faces of the place, so the cutaway
// lifts them with its walls and a pick finds the place.
import { illuminated, inFootprint } from "../../../shared/layout/index.ts";
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { cityStreetscape } from "./city-streetscape.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

type Style = "house" | "shop" | "block" | "church";
// Bay widths, as the backdrop spaces them, and the narrowest wall with windows.
const BAY: Record<Style, number> = { house: 1.05, shop: 1.05, block: 1.25, church: 2.3 };
const NARROWEST = .7, OUT = .02, GLASS = "#1f2731", STOREY = 1.3;

const styleOf = (b: MapBuilding): Style =>
  b.use === "church" ? "church" : b.use === "shop" ? "shop" : b.use === "house" && b.year < 1950 ? "house" : "block";

// A small deterministic hash: which windows are lit.
function lit(seed: number, column: number, storey: number, share: number): boolean {
  let h = (seed * 73856093) ^ (column * 19349663) ^ (storey * 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % 1000 < share * 1000;
}

/** One window of a place's building: its middle on the wall, the wall's way along (`u`) and out (`n`), its pane from
 * `y0` to `y1`, `hw` either side, on storey `storey`; whether it is arched, the share of its kind lit at night, the
 * column `key` its light is drawn for, and whether its sash slides (a block's) rather than swinging. */
export interface PlaceWindow {
  at: Point2; u: Point2; n: Point2; y0: number; y1: number; hw: number; storey: number; arch: boolean; share: number; key: number; slide: boolean;
}

/** The windows on every outer wall of `pieces` (a building, or the parts it is mapped in, each with the height of its
 * walls), on the storeys at `levels` (as many 1.3-unit storeys as the walls hold without them), none by the street
 * door; `edge` hears of each outer wall with the height of what stands against it. */
export function placeWindows(map: CityMap, b: MapBuilding, pieces: readonly { piece: MapBuilding; eave: number }[], levels: readonly number[] | undefined,
  door?: Point2, edge?: (a: Point2, c: Point2, n: Point2, eave: number, party: number) => void, storefrontNormal?: Point2): PlaceWindow[] {
  const classical = cityStreetscape(map.city)?.buildingDressing === "classical-masonry";
  const style = styleOf(b), own = new Set([b.index, ...pieces.map(({ piece }) => piece.index)]), out: PlaceWindow[] = [];
  const lift = map.hasTerrain ? GROUND_Y : 0;
  // How high the building against a wall stands just outside it.
  const neighbourTop = (p: Point2): number => Math.max(0, ...map.buildingsNear(p[0], p[1])
    .filter((other) => !other.outline && !own.has(other.index) && !(other.partOf !== undefined && own.has(other.partOf)) && inFootprint(p, other.rings))
    .map((other) => other.top + lift));
  const storeyStep = classical ? 1.18 : STOREY;
  const domusWall = classical && b.use === "house" && b.rings.length > 1;
  for (const { piece, eave } of pieces) {
    const floor0 = map.hasTerrain ? .34 + piece.base : .34;
    const storeys = levels && levels.length > 1 ? levels
      : Array.from({ length: Math.max(1, Math.floor((eave - floor0) / storeyStep)) + 1 }, (_, i) => floor0 + i * storeyStep);
    for (const ring of piece.rings) ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < NARROWEST) return;
      const ux = (c[0] - a[0]) / length, uz = (c[1] - a[1]) / length, mid: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      let nx = uz, nz = -ux;
      const ahead = inFootprint([mid[0] + nx * .15, mid[1] + nz * .15], b.rings), behind = inFootprint([mid[0] - nx * .15, mid[1] - nz * .15], b.rings);
      if (ahead && behind) return;
      if (ahead) [nx, nz] = [-nx, -nz];
      const bays = Math.max(1, Math.round(length / BAY[style])), bay = length / bays;
      for (let column = 0; column < bays; column++) {
        const t = (column + .5) * bay, at: Point2 = [a[0] + ux * t, a[1] + uz * t];
        const party = neighbourTop([at[0] + nx * .25, at[1] + nz * .25]);
        const pane = (y0: number, y1: number, hw: number, storey: number, arch: boolean, share: number): void => {
          if (y0 < party + .05 || y1 > eave - (style === "church" ? .5 : .15) || y1 - y0 < .2) return;
          out.push({ at, u: [ux, uz], n: [nx, nz], y0, y1, hw, storey, arch, share, key: column + i * 64, slide: style === "block" });
        };
        const foot = Math.max(storeys[0]!, piece.base + lift);
        if (style === "church") { pane(foot + 1, Math.min(eave - .8, foot + 8), Math.min(.4, .28 * bay), 0, true, .3); continue; }
        for (let k = 0; k + 1 < storeys.length; k++) {
          const y0 = storeys[k]!, h = storeys[k + 1]! - y0;
          if (y0 < piece.base + lift - .05) continue;
          if (!k && storefrontNormal && nx * storefrontNormal[0] + nz * storefrontNormal[1] > .5) continue;
          if (!k && door && Math.hypot(at[0] - door[0], at[1] - door[1]) < .75) continue;
          if (domusWall && !k) continue; // Roman courtyard domus keeps solid street walls at ground level.
          if (classical) {
            const shopFront = (style === "shop" || (style === "house" && !domusWall)) && !k;
            const hw = shopFront ? .4 * bay : domusWall ? Math.min(.18, .22 * bay) : style === "block" ? Math.min(.34, .32 * bay) : Math.min(.26, .3 * bay);
            pane(y0 + h * (shopFront ? .02 : domusWall ? .45 : k ? .22 : .3), y0 + h * (shopFront ? .85 : .8), hw, k, false, shopFront ? .75 : .38);
          } else {
            const shopFront = style === "shop" && !k;
            const hw = shopFront ? .43 * bay : style === "block" ? Math.min(.34, .32 * bay) : Math.min(.29, .34 * bay);
            pane(y0 + h * (shopFront ? .12 : k ? .25 : .3), y0 + h * (shopFront ? .88 : .8), hw, k, false, shopFront ? .85 : .45);
          }
        }
      }
      edge?.(a, c, [nx, nz], eave, neighbourTop([mid[0] + nx * .25, mid[1] + nz * .25]));
    });
  }
  return out;
}

/** The figure a place's window glass is drawn as (`place` the place's id), which a view leaves out while it stands open. */
export const windowGlassFigure = (place: string, w: Pick<PlaceWindow, "key" | "storey">): string => `glass:${place}:${w.key}.${w.storey}`;

/** Windows on every outer wall of `pieces` (placeWindows), framed, with a sill and a cornice on a house, a share lit
 * after dusk by `seed`, each pane drawn as its figure for `place` (windowGlassFigure). */
export function drawWindows(m: CitySolids, map: CityMap, b: MapBuilding, pieces: readonly { piece: MapBuilding; eave: number }[],
  levels: readonly number[] | undefined, seed: number, door?: Point2, place?: string, storefrontNormal?: Point2): void {
  const classical = cityStreetscape(map.city)?.buildingDressing === "classical-masonry", style = styleOf(b);
  const trim: Material = classical ? "#cfc2a8" : style === "church" ? "#a2957f" : style === "block" ? "#9a9184" : "#e2dccb";
  const glassBase: Material = classical ? "#281e17" : GLASS;
  const windows = placeWindows(map, b, pieces, levels, door, (a, c, n, eave, party) => {
    if (style === "house" || style === "shop") cornice(m, a, c, n, eave, trim, party);
  }, storefrontNormal);
  for (const { at, u, n, y0, y1, hw, storey, arch, share, key } of windows) {
    window(m, at, u, n, y0, y1, hw, arch, trim, lit(seed, key, storey, share) ? illuminated(glassBase) : glassBase, place && windowGlassFigure(place, { key, storey }));
    if (style === "house" && !arch) sill(m, at, u, n, y0, hw, trim);
  }
}

const quad = (m: CitySolids, at: Point2, [ux, uz]: Point2, [nx, nz]: Point2, out: number, x0: number, x1: number, y0: number, y1: number,
  paint: Material): void => {
  const p = (x: number, y: number): Point3 => [at[0] + ux * x + nx * out, y, at[1] + uz * x + nz * out];
  m.face([p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], paint);
};

// A framed window: its frame, then its glass inset over it; an arched one ends in a pointed head.
function window(m: CitySolids, at: Point2, u: Point2, n: Point2, y0: number, y1: number, hw: number, arch: boolean, trim: Material, glass: Material,
  figure?: string): void {
  const frame = .055;
  if (!arch) {
    quad(m, at, u, n, OUT, -hw, hw, y0, y1, trim);
    if (figure) m.figure(figure);
    quad(m, at, u, n, OUT + .01, -hw + frame, hw - frame, y0 + frame, y1 - frame, glass);
    if (figure) m.figure(null);
    return;
  }
  const head = (w: number, bottom: number, top: number, out: number, paint: Material): void => {
    const spring = top - w, p = (x: number, y: number): Point3 => [at[0] + u[0] * x + n[0] * out, y, at[1] + u[1] * x + n[1] * out];
    const points: Point3[] = [p(-w, bottom), p(w, bottom), p(w, spring)];
    for (let s = 1; s < 4; s++) { const angle = s / 4 * Math.PI / 2; points.push(p(w * Math.cos(angle), spring + w * Math.sin(angle))); }
    points.push(p(0, top));
    for (let s = 3; s > 0; s--) { const angle = s / 4 * Math.PI / 2; points.push(p(-w * Math.cos(angle), spring + w * Math.sin(angle))); }
    points.push(p(-w, spring));
    m.face(points, paint);
  };
  head(hw, y0, y1, OUT, trim);
  head(hw - frame, y0 + frame, y1 - frame, OUT + .01, glass);
}

function sill(m: CitySolids, at: Point2, u: Point2, n: Point2, y0: number, hw: number, trim: Material): void {
  quad(m, at, u, n, OUT + .015, -hw - .05, hw + .05, y0 - .07, y0, trim);
}

// A light band under a house's eave where it shows over its neighbour.
function cornice(m: CitySolids, a: Point2, c: Point2, n: Point2, eave: number, trim: Material, party: number): void {
  if (party >= eave - .14) return;
  const length = Math.hypot(c[0] - a[0], c[1] - a[1]), u: Point2 = [(c[0] - a[0]) / length, (c[1] - a[1]) / length];
  quad(m, a, u, n, OUT, 0, length, eave - .14, eave, trim);
}
