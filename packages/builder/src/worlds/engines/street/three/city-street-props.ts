// Instanced real-shape Amsterdam street props, parked European vehicles, irregular Dutch bicycles,
// moored canal boats and real BAG-berth houseboats rendered through the shared TileProps pipeline.
import {
  amsterdamStreetMesh, amsterdamStreetSize, carBodyClearanceM, hasAmsterdamStreetAssets,
  resolveStreetCar, STREET_CAR_SPECS, type StreetCarId, type StreetCarPlacement,
} from "../../../shared/three/index.ts";
import { streetDataEnabled, streetTile } from "../layout/city-street-tiles.ts";
import { TILE as DETAIL_TILE } from "./city-detail-index.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE } from "../layout/city-map-format.ts";
import { BRIDGE_Y, WALK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { wayHalfWidth } from "../layout/city-map-way-width.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import type { StreetAssetKind, StreetHouseboat, StreetPlacement } from "../layout/city-map-street.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import { onBridgeDeck } from "../layout/city-bridge-decks.ts";
import { carHitsBridge, carHitsBuilding, carHitsWater, carOverlapsCar, postBlocksCar } from "../layout/street-car-geometry.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, type BackdropSink } from "./city-backdrop-sink.ts";
import { block } from "./city-detail-parts.ts";

const UNIT_SCALE = 1 / CITY_UNIT;
const PIT_CURB = rgb("#8f8b83");
const PIT_SOIL = rgb("#4c433a");
const TREE_TRUNK_CLEAR_M = 0.78; // 0.34 m trunk radius + >= 0.44 m air gap to car body
const POST_CLEAR_M = 0.48; // >= 0.40 m required clearance from any bollard, lamp, or post
const DRIVABLE_KINDS = new Set(["main", "busway", "street", "service"]);

/** Exact ground elevation at (x, z): lower carriageway surface when on a road, else WALK_Y stone quay/sidewalk. */
export function streetCarGroundY(map: CityMap, x: number, z: number): number {
  const dy = map.hasTerrain ? map.groundOffset(x, z) : 0;
  for (const w of map.ways) {
    if (!DRIVABLE_KINDS.has(w.kind) || (w.flags & WAY_BRIDGE)) continue;
    const half = wayHalfWidth(w);
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!;
      if (Math.min(a[0], b[0]) - half > x || Math.max(a[0], b[0]) + half < x) continue;
      if (Math.min(a[1], b[1]) - half > z || Math.max(a[1], b[1]) + half < z) continue;
      if (projectOnSegment([x, z], a, b).distance < half) return WAY_Y + 0.007 + dy;
    }
  }
  return WALK_Y + dy;
}

/** True if point (px, pz) lies within `minClearM` metres of any car body in `cars`. */
export function nearAnyStreetCar(cars: readonly StreetCarPlacement[], px: number, pz: number, minClearM = POST_CLEAR_M): boolean {
  for (const c of cars) {
    if (Math.abs(c.at[0] - px) > 3.2 || Math.abs(c.at[2] - pz) > 3.2) continue;
    if (carBodyClearanceM(c.at[0], c.at[2], c.yaw, c.id, px, pz, CITY_UNIT) < minClearM) return true;
  }
  return false;
}

/** True when a street post or bollard at (x, z) stands too close (< 2.10 m) to a Detailed Amsterdam parked car or in its way out,
 *  so kerb bollard rows stop cleanly wherever a parking bay opens to the road. */
export function postHitsAmsterdamCar(sink: BackdropSink, map: CityMap, x: number, z: number): boolean {
  if (!streetDataEnabled(map.city)) return false;
  if (nearAnyStreetCar(sink.cars, x, z, 2.10)) return true;
  const [l, , n] = map.bounds;
  const col = Math.floor((x - l) / DETAIL_TILE), row = Math.floor((z - n) / DETAIL_TILE);
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
    const rawCars = streetTile(map.city, col + dc, row + dr)?.cars;
    if (!rawCars) continue;
    for (const c of rawCars) {
      if (Math.abs(c.at[0] - x) > 4.2 || Math.abs(c.at[1] - z) > 4.2) continue;
      const { id } = resolveStreetCar(c.kind, c.at[0], c.at[1]);
      if (carBodyClearanceM(c.at[0], c.at[1], c.yaw, id, x, z, CITY_UNIT) < 2.10 || postBlocksCar(map, c.at[0], c.at[1], x, z)) return true;
    }
  }
  return false;
}

/** True where the street data leaves out a rack, bench or bin of the map, because a moving vehicle drives through it. */
export function streetItemCleared(map: CityMap, [x, z]: Point2): boolean {
  const [l, , n] = map.bounds;
  const tile = streetTile(map.city, Math.floor((x - l) / DETAIL_TILE), Math.floor((z - n) / DETAIL_TILE));
  return !!tile?.cleared.some((at) => Math.abs(at[0] - x) < 0.01 && Math.abs(at[1] - z) < 0.01);
}

// A car whose middle lies at most 8 m from open water.
const QUAY_REACH = 8 / CITY_UNIT, ROUND = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)] as const);
const atQuay = (map: CityMap, x: number, z: number): boolean => !!map.water?.length
  && ROUND.some(([c, s]) => onWater(map, x + c * QUAY_REACH, z + s * QUAY_REACH) || onWater(map, x + c * QUAY_REACH / 2, z + s * QUAY_REACH / 2));

function carSpotClear(
  cx: number,
  cz: number,
  yaw: number,
  id: StreetCarId,
  map: CityMap,
  placed: readonly StreetCarPlacement[],
): boolean {
  const spec = STREET_CAR_SPECS[id];
  // Never overhang canal water (all 4 wheels & body >= 0.25 m from quay edge), bridge decks, or buildings (>= 0.30 m).
  if (map.water?.length && carHitsWater(map, cx, cz, yaw, spec.lengthM, spec.widthM)) return false;
  if (map.ways?.length && carHitsBridge(map, cx, cz, yaw, spec.lengthM, spec.widthM)) return false;
  if (map.buildings?.length && carHitsBuilding(map.buildings, cx, cz, yaw, spec.lengthM, spec.widthM)) return false;
  // Keep every car body >= 0.44 m clear of every street tree trunk surface.
  for (const [tx, tz] of map.trees) {
    if (Math.abs(tx - cx) > 3.0 || Math.abs(tz - cz) > 3.0) continue;
    if (carBodyClearanceM(cx, cz, yaw, id, tx, tz, CITY_UNIT) < TREE_TRUNK_CLEAR_M) return false;
  }
  // Keep every car body >= 0.45 m clear of fixed street lamps, bollards, and traffic signals.
  for (const f of map.furniture) {
    if (f.kind !== "lamp" && f.kind !== "signals" && f.kind !== "bollard") continue;
    if (Math.abs(f.at[0] - cx) > 3.0 || Math.abs(f.at[1] - cz) > 3.0) continue;
    if (carBodyClearanceM(cx, cz, yaw, id, f.at[0], f.at[1], CITY_UNIT) < POST_CLEAR_M) return false;
  }
  // Keep every car strictly clear of neighbouring parked cars (exact OBB separation).
  for (const other of placed) {
    const oSpec = STREET_CAR_SPECS[other.id];
    if (carOverlapsCar(cx, cz, yaw, spec.lengthM, spec.widthM, other.at[0], other.at[2], other.yaw, oSpec.lengthM, oSpec.widthM, 0.30)) {
      return false;
    }
  }
  return true;
}

/** Emits a single real-shape street prop into `sink.props` if the Amsterdam street asset pack is loaded. */
export function emitAmsterdamStreetProp(
  sink: BackdropSink,
  kind: StreetAssetKind,
  x: number,
  y: number,
  z: number,
  yaw: number,
  options?: { scale?: number; lengthScale?: number; widthScale?: number; roll?: number; bob?: boolean; lit?: boolean },
): boolean {
  if (!hasAmsterdamStreetAssets()) return false;
  const lit = options?.lit ?? true;
  const near = amsterdamStreetMesh(kind, "near", lit);
  const mid = amsterdamStreetMesh(kind, "mid", lit);
  const far = amsterdamStreetMesh(kind, "far", lit);
  if (!near || !far) return false;
  sink.props.push({
    near,
    ...(mid && { mid }),
    far,
    at: [x, y, z],
    scale: options?.scale ?? UNIT_SCALE,
    yaw,
    ...(options?.lengthScale !== undefined && { lengthScale: options.lengthScale }),
    ...(options?.widthScale !== undefined && { widthScale: options.widthScale }),
    ...(options?.roll !== undefined && { roll: options.roll }),
    rigid: !options?.bob,
    bob: !!options?.bob,
  });
  return true;
}

// How far the gangway carries a houseboat model's middle off its hull's, in the model's own metres.
const GANGWAY_M = 0.76;

/** The length and width a houseboat is drawn at on its berth, in metres, and its model's stretch along and across. */
export function houseboatSize(kind: StreetAssetKind, lengthM: number, widthM: number): [length: number, width: number, along: number, across: number] {
  const nominal = amsterdamStreetSize(kind) ?? [17.0, 4.3, 2.7];
  const along = Math.max(0.55, Math.min(1.65, lengthM / Math.max(nominal[0], 1)));
  const across = Math.max(0.65, Math.min(1.45, widthM / Math.max(nominal[1], 1)));
  return [nominal[0] * along, nominal[1] * across, along, across];
}

/** Draws baked real-data Amsterdam street items (BAG houseboats, moored boats, BGT cars/vans, bikes, BGT furniture). */
export function drawAmsterdamStreetItems(
  sink: BackdropSink,
  map: CityMap,
  houseboats: readonly StreetHouseboat[],
  boats: readonly StreetPlacement[],
  cars: readonly StreetPlacement[],
  bikes: readonly StreetPlacement[],
  furniture: readonly StreetPlacement[],
  treeIndices: readonly number[],
): void {
  if (!hasAmsterdamStreetAssets()) return;
  const waterY = waterLevel(map.city);

  for (const hb of houseboats) {
    const [, , lenScale, widScale] = houseboatSize(hb.kind, hb.lengthM, hb.widthM);
    // The hull and its gangway together fill the berth: the model's middle lies GANGWAY_M off its origin.
    const off = (GANGWAY_M * widScale) / CITY_UNIT;
    emitAmsterdamStreetProp(sink, hb.kind, hb.at[0] - Math.sin(hb.yaw) * off, waterY, hb.at[1] + Math.cos(hb.yaw) * off, hb.yaw, {
      scale: UNIT_SCALE,
      lengthScale: lenScale,
      widthScale: widScale,
      bob: true,
      lit: hb.lit,
    });
  }

  for (const boat of boats) {
    emitAmsterdamStreetProp(sink, boat.kind, boat.at[0], waterY, boat.at[1], boat.yaw, {
      bob: true,
      lit: false,
    });
  }

  for (const car of cars) {
    const { id, paintHex } = resolveStreetCar(car.kind, car.at[0], car.at[1], sink.cars, CITY_UNIT);
    const rotY = -car.yaw;
    const fx = Math.sin(rotY), fz = Math.cos(rotY);
    for (const shift of [0, 0.35, -0.35, 0.72, -0.72, 1.08, -1.08] as const) {
      const cx = car.at[0] + fx * shift, cz = car.at[1] + fz * shift;
      if (!carSpotClear(cx, cz, car.yaw, id, map, sink.cars)) continue;
      const groundY = car.y ?? streetCarGroundY(map, cx, cz);
      sink.cars.push({ id, at: [cx, groundY, cz], yaw: car.yaw, paintHex, scale: UNIT_SCALE, moving: false, ...(atQuay(map, cx, cz) && { quay: true }) });
      break;
    }
  }

  for (const bike of bikes) {
    const onBridge = onBridgeDeck(map, bike.at[0], bike.at[1]);
    const dy = map.hasTerrain ? map.groundOffset(bike.at[0], bike.at[1]) : 0;
    const baseY = bike.y ?? (onBridge ? BRIDGE_Y : WALK_Y) + dy;
    // Organic lean roll for parked Dutch bicycles leaning against bridge railings and each other.
    const seed = Math.abs(Math.round(bike.at[0] * 73 + bike.at[1] * 131)) % 17;
    const roll = bike.kind === "bike-cargo" ? 0 : ((seed - 8) / 8) * (onBridge ? 0.20 : 0.12);
    emitAmsterdamStreetProp(sink, bike.kind, bike.at[0], baseY, bike.at[1], bike.yaw, { roll });
  }

  for (const item of furniture) {
    if (item.kind === "street-bollard" ? postHitsAmsterdamCar(sink, map, item.at[0], item.at[1]) : nearAnyStreetCar(sink.cars, item.at[0], item.at[1], POST_CLEAR_M)) continue;
    const dy = map.hasTerrain ? map.groundOffset(item.at[0], item.at[1]) : 0;
    emitAmsterdamStreetProp(sink, item.kind, item.at[0], item.y ?? WALK_Y + dy, item.at[1], item.yaw);
  }

  // Belgian bluestone tree pits around Amsterdam street trees along canal quays & pavements.
  for (const ti of treeIndices) {
    const pt = map.trees[ti];
    if (!pt) continue;
    const dy = map.hasTerrain ? map.groundOffset(pt[0], pt[1]) : 0;
    const y = WALK_Y + dy;
    block(sink, pt[0], y, pt[1], 0.62, 0.018, 0.62, PIT_CURB, 0);
    block(sink, pt[0], y + 0.005, pt[1], 0.48, 0.019, 0.48, PIT_SOIL, 0);
  }
}
