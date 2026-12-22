// Instanced real-shape Amsterdam street props, parked European vehicles, irregular Dutch bicycles,
// moored canal boats and real BAG-berth houseboats rendered through the shared TileProps pipeline.
import {
  amsterdamStreetMesh, amsterdamStreetSize, carBodyClearanceM, hasAmsterdamStreetAssets,
  resolveStreetCar, STREET_CAR_SPECS, type StreetCarId, type StreetCarPlacement,
} from "../../../shared/three/index.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BRIDGE_Y, WALK_Y } from "../layout/city-map-levels.ts";
import type { StreetAssetKind, StreetHouseboat, StreetPlacement } from "../layout/city-map-street.ts";
import { onBridgeDeck } from "../layout/city-bridge-decks.ts";
import { rgb, type BackdropSink } from "./city-backdrop-sink.ts";
import { block } from "./city-detail-parts.ts";

const UNIT_SCALE = 1 / CITY_UNIT;
const PIT_CURB = rgb("#8f8b83");
const PIT_SOIL = rgb("#4c433a");
const TREE_TRUNK_CLEAR_M = 0.78; // 0.34 m trunk radius + >= 0.44 m air gap to car body
const POST_CLEAR_M = 0.48; // >= 0.40 m required clearance from any bollard, lamp, or post
const CAR_NUDGES_UNITS = [0, 0.35, -0.35, 0.72, -0.72, 1.08, -1.08] as const;

/** True if point (px, pz) lies within `minClearM` metres of any car body in `cars`. */
export function nearAnyStreetCar(cars: readonly StreetCarPlacement[], px: number, pz: number, minClearM = POST_CLEAR_M): boolean {
  for (const c of cars) {
    if (Math.abs(c.at[0] - px) > 3.2 || Math.abs(c.at[2] - pz) > 3.2) continue;
    if (carBodyClearanceM(c.at[0], c.at[2], c.yaw, c.id, px, pz, CITY_UNIT) < minClearM) return true;
  }
  return false;
}

function carSpotClear(
  cx: number,
  cz: number,
  yaw: number,
  id: StreetCarId,
  map: CityMap,
  placed: readonly StreetCarPlacement[],
): boolean {
  // Keep every car body >= 0.44 m clear of every street tree trunk surface.
  for (const [tx, tz] of map.trees) {
    if (Math.abs(tx - cx) > 3.0 || Math.abs(tz - cz) > 3.0) continue;
    if (carBodyClearanceM(cx, cz, yaw, id, tx, tz, CITY_UNIT) < TREE_TRUNK_CLEAR_M) return false;
  }
  // Keep every car body >= 0.45 m clear of fixed street lamps and traffic signals.
  for (const f of map.furniture) {
    if (f.kind !== "lamp" && f.kind !== "signals") continue;
    if (Math.abs(f.at[0] - cx) > 3.0 || Math.abs(f.at[1] - cz) > 3.0) continue;
    if (carBodyClearanceM(cx, cz, yaw, id, f.at[0], f.at[1], CITY_UNIT) < POST_CLEAR_M) return false;
  }
  // Keep nudged cars separated from neighbouring parked cars along the row.
  const myLen = STREET_CAR_SPECS[id].lengthM;
  for (const other of placed) {
    const minSepU = (myLen + STREET_CAR_SPECS[other.id].lengthM) * 0.5 / CITY_UNIT + 0.14;
    if (Math.hypot(other.at[0] - cx, other.at[2] - cz) < minSepU * 0.85) return false;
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
    const nominal = amsterdamStreetSize(hb.kind) ?? [17.0, 4.3, 2.7];
    const lenScale = Math.max(0.55, Math.min(1.65, hb.lengthM / Math.max(nominal[0], 1)));
    const widScale = Math.max(0.65, Math.min(1.45, hb.widthM / Math.max(nominal[1], 1)));
    emitAmsterdamStreetProp(sink, hb.kind, hb.at[0], waterY, hb.at[1], hb.yaw, {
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
      lit: true,
    });
  }

  for (const car of cars) {
    const { id, paintHex } = resolveStreetCar(car.kind, car.at[0], car.at[1], sink.cars, CITY_UNIT);
    const rotY = -car.yaw;
    const fx = Math.sin(rotY), fz = Math.cos(rotY);
    for (const shift of CAR_NUDGES_UNITS) {
      const cx = car.at[0] + fx * shift, cz = car.at[1] + fz * shift;
      if (!carSpotClear(cx, cz, car.yaw, id, map, sink.cars)) continue;
      const dy = map.hasTerrain ? map.groundOffset(cx, cz) : 0;
      // Amsterdam quay parking bays sit at WALK_Y (0.33), matching the stone quay & pavement surface.
      sink.cars.push({ id, at: [cx, WALK_Y + dy, cz], yaw: car.yaw, paintHex, scale: UNIT_SCALE, moving: false });
      break;
    }
  }

  for (const bike of bikes) {
    const onBridge = onBridgeDeck(map, bike.at[0], bike.at[1]);
    const dy = map.hasTerrain ? map.groundOffset(bike.at[0], bike.at[1]) : 0;
    const baseY = (onBridge ? BRIDGE_Y : WALK_Y) + dy;
    // Organic lean roll for parked Dutch bicycles leaning against bridge railings and each other.
    const seed = Math.abs(Math.round(bike.at[0] * 73 + bike.at[1] * 131)) % 17;
    const roll = bike.kind === "bike-cargo" ? 0 : ((seed - 8) / 8) * (onBridge ? 0.20 : 0.12);
    emitAmsterdamStreetProp(sink, bike.kind, bike.at[0], baseY, bike.at[1], bike.yaw, { roll });
  }

  for (const item of furniture) {
    if (nearAnyStreetCar(sink.cars, item.at[0], item.at[1], POST_CLEAR_M)) continue;
    const dy = map.hasTerrain ? map.groundOffset(item.at[0], item.at[1]) : 0;
    emitAmsterdamStreetProp(sink, item.kind, item.at[0], WALK_Y + dy, item.at[1], item.yaw);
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
