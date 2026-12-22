// The places of a real-map Amsterdam drawn as solids: each one's real footprint (or its parts) raised to its
// mapped height, with a door where it meets the street. The view's backdrop draws every other building.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { parcelSeed, earClip, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { drawRidgeRoof, ridgeOver } from "./city-map-roofs.ts";
import { drawRoofModel } from "./city-map-roof-draw.ts";
import { roofBreaks, roofRange, runHeights } from "./city-map-roof-model.ts";
import { findCityById } from "./city-registry.ts";
import { cityRoofStyle, mansardProfile, zincRise } from "./city-roof-style.ts";
import { typologyOf } from "./city-map-homes.ts";
import { mansard } from "./buenos-aires-landmark-kit.ts";
import { subdivideLine, subdivideTriangle } from "./city-map-terrain.ts";
import { drawWindows, placeWindows, type PlaceWindow } from "./city-map-windows.ts";
export { windowGlassFigure } from "./city-map-windows.ts";
import { amsterdamBrick } from "./skin-amsterdam.ts";
import { florenceIntonaco, florenceTerracotta, FLORENCE_PIETRA_FORTE, FLORENCE_PIETRA_SERENA } from "./skin-florence.ts";
import { parisLimestone } from "./skin-paris.ts";
import { streetscapePlaceLook, cityStreetscape } from "./city-streetscape.ts";
import { cityPlaceLook } from "./city-place-looks.ts";
import { modelPalette } from "./ancient-finishes.ts";
import { ancientLookFromColors, drawAncientPlaceBuilding } from "./ancient-urban-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const stone = "#d6cbb6", slate = "#3b3f45", door = "#2a3a30";

// Small houses with no flat roof mapped get a gable along their long side, rising this far from the eave.
function gable(b: MapBuilding, city = "amsterdam"): number | null {
  const outer = b.rings[0] ?? [];
  const height = b.top - b.base;
  const classical = cityStreetscape(city)?.buildingDressing === "classical-masonry";
  const look = classical ? null : streetscapePlaceLook(city, b, b.index);
  if (look) {
    if (!look.pitched || height <= 1.8) return null;
    const { lo, hi } = orientedBox(outer);
    return Math.min(1.15, (hi[1] - lo[1]) * .32);
  }
  // A city whose roof rules make this building flat (Buenos Aires' azoteas) draws it flat close up as from afar.
  const rules = findCityById(city);
  const style = rules?.definition.roofs && cityRoofStyle(rules, b, b);
  if (style === "flat") return null;
  const exactRise = b.eave !== undefined && b.eave > b.base + 0.3 && b.eave < b.top - 0.12 ? b.top - b.eave : undefined;
  if (style === "mansard" || style === "berliner-dach") return exactRise ?? mansardProfile(height).rise;
  if (style === "gabled" && exactRise !== undefined) return exactRise;
  if (style === "gabled" && rules && typologyOf(rules,b)?.id === "conventillo") return zincRise(height);
  const placeLook = cityPlaceLook(city);
  const limit = placeLook?.pitchAreaLimit ?? (city === "florence" ? 400 : 140);
  if (!((b.use === "house" || b.use === "shop") && b.roof !== "flat" && ringArea(outer) < limit && height > 2)) return null;
  const { lo, hi } = orientedBox(outer);
  return (placeLook?.lowPitch || city === "florence") ? Math.min(1.35, (hi[1] - lo[1]) * .22) : Math.min(2.2, (hi[1] - lo[1]) * .55);
}

/** The height of a map building's walls: its top, less the gable a small house wears. */
export const eaveOf = (b: MapBuilding, city = "amsterdam"): number => b.top - (gable(b, city) ?? 0);

/** One map building's walls and roof (plus retaining foundation skirt when sitting on sloped terrain). */
export function drawMapBuilding(m: CitySolids, b: MapBuilding, wall: Material, roof: Material = slate, city = "amsterdam", map?: CityMap): void {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return;
  const lift = map?.hasTerrain ? GROUND_Y : 0;
  const base = b.base + lift, top = b.top + lift;
  if (drawRealPlaceRoof(m, b, wall, roof, base, lift, city)) return;
  const rise = gable(b, city), eave = top - (rise ?? 0);
  for (const ring of b.rings) for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    m.face([[ax, base, az], [bx, base, bz], [bx, eave, bz], [ax, eave, az]], wall);
    if (map?.hasTerrain && ring === outer) {
      const pts = subdivideLine([[ax, az], [bx, bz]], 6);
      for (let s = 0; s + 1 < pts.length; s++) {
        const [p0x, p0z] = pts[s]!, [p1x, p1z] = pts[s + 1]!;
        const ga = GROUND_Y + map.groundOffset(p0x, p0z) - 0.35, gb = GROUND_Y + map.groundOffset(p1x, p1z) - 0.35;
        if (ga < base - 0.02 || gb < base - 0.02) {
          m.face([[p0x, Math.min(ga, base), p0z], [p1x, Math.min(gb, base), p1z], [p1x, base, p1z], [p0x, base, p0z]], "#9d917e");
        }
      }
    }
  }
  if (rise === null) {
    for (const [a, c, d] of earClip(outer)) m.face([[a[0], top, a[1]], [c[0], top, c[1]], [d[0], top, d[1]]], roof);
    return;
  }
  // The eave plate closes the footprint under the roof, which stands on the footprint alone.
  for (const [a, c, d] of earClip(outer)) m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], [d[0], eave, d[1]]], wall);
  const rules = findCityById(city);
  if (rules?.definition.roofs && cityRoofStyle(rules, b, b) === "mansard") {
    const pitch = rules.definition.palette?.roofs.pitched;
    return mansard(m, outer, eave, rise, mansardProfile(top - base).inset, pitch?.[b.index % pitch.length] ?? slate, roof);
  }
  const placeLook = cityPlaceLook(city);
  const trim = placeLook ? placeLook.colors(b, b.index).trim : city === "florence" ? FLORENCE_PIETRA_SERENA : stone;
  drawRidgeRoof(m, b.rings, ridgeOver(outer, eave, rise), wall, roof, trim);
}

// A building with a real roof (city-map-roof-model.ts) wears it as a place too, when it stands clear of the storeys
// planned under the guessed eave: its walls up to the roof line and the roof's slopes and sides.
function drawRealPlaceRoof(m: CitySolids, b: MapBuilding, wall: Material, roof: Material, base: number, lift: number, city: string): boolean {
  const model = b.roofModel;
  if (!model || model.pieces.length === 0 || roofRange(model, b.rings)[0] + lift < eaveOf(b, city) + lift - 0.25) return false;
  for (const ring of b.rings) ring.forEach((a, i) => {
    const points = roofBreaks(model, a, ring[(i + 1) % ring.length]!);
    for (let k = 0; k + 1 < points.length; k++) {
      const p = points[k]!, r = points[k + 1]!, [hp, hr] = runHeights(model, p, r);
      m.face([[p[0], base, p[1]], [r[0], base, r[1]], [r[0], lift + hr, r[1]], [p[0], lift + hp, p[1]]], wall);
    }
  });
  drawRoofModel(model, b.rings, lift, {
    slope: (a, c, d) => m.face([a, c, d], roof),
    side: (p, r, lo, hi) => m.face([[p[0], lo[0], p[1]], [r[0], lo[1], r[1]], [r[0], hi[1], r[1]], [p[0], hi[0], p[1]]], wall),
  });
  return true;
}

/** A place's building, or its parts, tagged with the place id, with windows on the storeys at `levels` (its floors)
 * but by its street `door`; a `home`'s panes are figures a view can leave out (windowGlassFigure). Returns the top of its roof. */
export function drawPlaceBuilding(m: CitySolids, map: CityMap, b: MapBuilding, id: string, levels?: readonly number[], door?: Point2, home = false,
  storefrontNormal?: Point2): number {
  const seed = parcelSeed(id), florence = map.city === "florence", paris = map.city === "paris";
  const classical = cityStreetscape(map.city)?.buildingDressing === "classical-masonry";
  const streetscapeLook = classical ? null : streetscapePlaceLook(map.city, b, seed);
  const customLook = cityPlaceLook(map.city)?.colors(b, seed);
  const wall = streetscapeLook ? streetscapeLook.wall
    : customLook ? customLook.wall
    : florence
      ? (b.use === "church" ? "#cfc9b8" : b.use === "civic" ? FLORENCE_PIETRA_FORTE[seed % FLORENCE_PIETRA_FORTE.length]! : florenceIntonaco(seed))
      : paris
        ? (b.use === "church" ? "#dac8b4" : b.use === "civic" ? "#d4c5ab" : parisLimestone(seed))
        : (b.use === "church" ? "#5b3a32" : b.use === "civic" ? "#c9bca3" : amsterdamBrick(seed));
  const roof = streetscapeLook ? streetscapeLook.roof
    : customLook ? customLook.roof
    : florence ? florenceTerracotta(seed)
      : paris ? (b.use === "church" || b.use === "civic" ? "#4c5259" : "#677280")
        : (b.use === "church" ? "#3f4a4c" : slate);
  if (classical) {
    const plan = map.city === "pompeii" && pompeiiHouse(b);
    if (plan) {
      m.tag(id);
      for (const face of pompeiiHouseMesh(plan, false).faces) {
        m.surface(face.points.map(p => housePoint(plan, b.base, p)), face.paint, id, face.figure, face.shade);
      }
      return housePoint(plan, b.base, [0, plan.height + .38, 0])[1];
    }
    const trim = customLook?.trim ?? "#d8ccb6", previous = m.finishes;
    m.finishes = modelPalette(map.city, b, ancientLookFromColors(wall, roof, trim));
    try {
      return drawAncientPlaceBuilding(m, map, b, id, wall, roof, trim, seed, levels, door);
    } finally { m.finishes = previous; }
  }
  const lift = map.hasTerrain ? GROUND_Y : 0;
  let top = b.top + lift;
  m.tag(id);
  for (const { piece } of walledPieces(map, b)) {
    drawMapBuilding(m, piece, wall, roof, map.city, map);
    top = Math.max(top, piece.top + lift);
  }
  drawWindows(m, map, b, walledPieces(map, b), levels, seed, door, home ? id : undefined, storefrontNormal);
  return top;
}

// The pieces a place's building is drawn in (itself, or its parts), each with the height of its walls.
const walledPieces = (map: CityMap, b: MapBuilding): { piece: MapBuilding; eave: number }[] =>
  (b.parts?.length ? b.parts.map((index) => map.buildings[index]!) : [b]).map((piece) => ({ piece, eave: eaveOf(piece, map.city) + (map.hasTerrain ? GROUND_Y : 0) }));

/** The windows drawPlaceBuilding draws on a place's building, on the storeys at `levels`, none by its street `door`; a
 * landmark's own where it has flats (MapLandmark windows). */
export const placeBuildingWindows = (map: CityMap, b: MapBuilding, levels?: readonly number[], door?: Point2): PlaceWindow[] =>
  mapLandmark(map, b)?.windows?.(map, b) ?? placeWindows(map, b, walledPieces(map, b), levels, door);

/** The middle of each window column on a place's building, where its people stand to look out. */
export const windowColumns = (map: CityMap, b: MapBuilding): Point2[] =>
  [...new Map(placeBuildingWindows(map, b).map((w) => [w.key, w.at])).values()];

/** The door on the facade at `at`, facing out along `normal`. */
export function drawDoor(m: CitySolids, at: Point2, normal: Point2, base: number): void {
  const along: Point2 = [-normal[1], normal[0]], out = .03, half = .3;
  const x = at[0] + normal[0] * out, z = at[1] + normal[1] * out;
  m.face([[x - along[0] * half, base, z - along[1] * half], [x + along[0] * half, base, z + along[1] * half],
    [x + along[0] * half, base + 1.05, z + along[1] * half], [x - along[0] * half, base + 1.05, z - along[1] * half]], door);
  m.face([[x - along[0] * (half + .08), base + 1.05, z - along[1] * (half + .08)], [x + along[0] * (half + .08), base + 1.05, z + along[1] * (half + .08)],
    [x + along[0] * (half + .08), base + 1.17, z + along[1] * (half + .08)], [x - along[0] * (half + .08), base + 1.17, z - along[1] * (half + .08)]], stone);
}

/** A classical Roman timber-and-travertine doorway on an ancient street facade (no modern green painted slab). */
export function drawAncientDoor(m: CitySolids, at: Point2, normal: Point2, base: number): void {
  const along: Point2 = [-normal[1], normal[0]], out = .03, half = .32;
  const x = at[0] + normal[0] * out, z = at[1] + normal[1] * out;
  m.face([[x - along[0] * half, base, z - along[1] * half], [x + along[0] * half, base, z + along[1] * half],
    [x + along[0] * half, base + 1.04, z + along[1] * half], [x - along[0] * half, base + 1.04, z - along[1] * half]], "#6e4b34");
  m.face([[x - along[0] * (half + .09), base + 1.04, z - along[1] * (half + .09)], [x + along[0] * (half + .09), base + 1.04, z + along[1] * (half + .09)],
    [x + along[0] * (half + .09), base + 1.17, z + along[1] * (half + .09)], [x - along[0] * (half + .09), base + 1.17, z - along[1] * (half + .09)]], "#d4cbb8");
}

/** An open place (a square or garden): its ground, tagged so it can be picked, a hair under the map's ground, which
 *  draws its paving or grass over it. */
export function drawOpenGround(m: CitySolids, ring: readonly Point2[], id: string, paint: Material, map?: CityMap): void {
  m.tag(id);
  const y = GROUND_Y - .004;
  if (map?.hasTerrain) {
    const tris: [Point2, Point2, Point2][] = [];
    for (const [a, b, c] of earClip(ring)) subdivideTriangle(a, b, c, 8, tris);
    for (const [a, b, c] of tris) {
      m.face([[a[0], y + map.groundOffset(a[0], a[1]), a[1]], [b[0], y + map.groundOffset(b[0], b[1]), b[1]], [c[0], y + map.groundOffset(c[0], c[1]), c[1]]], paint);
    }
    return;
  }
  for (const [a, b, c] of earClip(ring)) m.face([[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]], paint);
}
