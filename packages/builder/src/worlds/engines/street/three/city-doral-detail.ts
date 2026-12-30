// Ground-level exterior detail for Doral Miami & 2026 G20 Summit, drawn per 48-unit detail tile:
// - Main Entrance Arrival Motor Court & Ornate Lion Fountain with Presidential & G20 motorcade
// - Palm-lined Entrance Boulevard, Stone-Arch Balustraded Bridge, Gatehouse & Monument Sign
// - G20 NSSE Security Checkpoints, Concrete Jersey Barriers, Perimeter Fencing & Road Closures (NW 87th / NW 36th)
// - Blue Monster Golf Course: fairway mowing stripes, ornate golf fountain (way 901046847), lake spray fountains,
//   striped flagsticks, golf carts, turquoise Lagoon Resort Pool Complex, 4 tennis courts, and helicopter landing zone.
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, WALK_Y, WATER_Y } from "../layout/city-map-levels.ts";
import { RoofCover, Surface, surfaceOf, type TileSpan } from "../../../shared/three/index.ts";
import { appendFaces } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { rgb, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";
import type { DetailIndex, TileItems } from "./city-detail-index.ts";
import { bridgeCentre, bridgeYaw } from "./doral-lagoon.ts";
import { VILLAS, coping, villaPoint, villaPorch } from "./doral-villas.ts";
import { POOL_SHADES, poolShade } from "./doral-umbrellas.ts";
import { COURT_CENTER, COURT_Y, courtSurround, sandTrap } from "./doral-course.ts";
import { drawDoralCarParks } from "./city-doral-parking.ts";
import {
  drawCharterBus, drawGolfCart, drawVipHelicopter, drawPoliceCruiser, drawPoliceMotorcycle,
  drawPresidentialLimo, drawRescueAmbulance, drawSecretServiceSuv, drawVipVan,
} from "./city-doral-vehicles.ts";

const u = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;
export const CHECKPOINTS = [
  // The first checkpoint shares its west side with the open frontage road.
  [-84, 97, -2.36, true, [1]], [-79, 118, 1.57, false, [-1, 1]],
  [-80.5, -18, 1.57, false, [-1, 1]], [-128, 146, 0, true, [-1, 1]],
] as const;
export const NETS = [[-221.8, 58.5], [-213.4, 58.2], [-220.8, 74.7], [-212.4, 74.2]] as const;
export const PINS = [[-216, -24], [-222, -32], [-234, -44], [-255, 22], [-282, 42]] as const;
const LIMESTONE = "#ece5d5", TRIM = "#f7f3ea", BRONZE = "#2f2a24";
const WATER_TURQ = "#2db2cc", SPRAY = "#edf6fa", HEDGE = "#2f602b", FLOWER_RED = "#c8242e", FLOWER_PINK = "#d84a76";
const CONCRETE = "#c8c5bc", FENCE_METAL = "#383e45", TENT_WHITE = "#f5f4f0", SIGN_GREEN = "#1a6840";

const inTile = (sq: readonly [number, number, number, number], x: number, z: number): boolean =>
  x >= sq[0] && x < sq[1] && z >= sq[2] && z < sq[3];

function coachLamp(m: CitySolids, x: number, z: number, y0: number): void {
  m.box(x, y0, z, u(0.24), u(0.5), u(0.24), BRONZE);
  m.box(x, y0 + u(0.5), z, u(0.1), u(2.7), u(0.1), BRONZE);
  m.box(x, y0 + u(3.2), z, u(0.32), u(0.45), u(0.32), illuminated("#ffdf94", true));
  m.box(x, y0 + u(3.65), z, u(0.36), u(0.12), u(0.36), BRONZE);
}

/** Ornate multi-tier limestone Lion Fountain at the Main Entrance roundabout. */
function drawLionFountain(sink: BackdropSink, ground: GroundSink, cx: number, cz: number): void {
  const m = citySolids();
  const y0 = WALK_Y;
  // Warm travertine/cobble circular arrival motor court plaza (r = 10.8 u) encircling the roundabout.
  const courtPts: [number, number][] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i * TAU) / 32;
    courtPts.push([cx + Math.cos(a) * 11.4, cz + Math.sin(a) * 10.6]);
  }
  ground.polygon(Layer.sidewalk, [courtPts], GROUND_Y + 0.014, rgb("#ded5c4"), surfaceOf(Surface.setts, 0));

  // Manicured hedge & vibrant red/pink flowerbed collar around the fountain basin.
  m.oval(cx, y0, cz, u(6.4), u(6.4), HEDGE, 24);
  m.oval(cx, y0 + u(0.22), cz, u(5.8), u(5.8), FLOWER_RED, 24);
  m.oval(cx, y0 + u(0.30), cz, u(5.1), u(5.1), FLOWER_PINK, 20);
  // Sculpted octagonal limestone fountain basin + shimmering turquoise water.
  m.oval(cx, y0 + u(0.36), cz, u(4.4), u(4.4), LIMESTONE, 12);
  m.oval(cx, y0 + u(0.95), cz, u(4.15), u(4.15), TRIM, 12);
  m.oval(cx, y0 + u(1.02), cz, u(3.8), u(3.8), WATER_TURQ, 16);

  // 6 carved limestone guardian lions on plinths around the basin perimeter.
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    const lx = cx + Math.cos(a) * u(3.1), lz = cz + Math.sin(a) * u(3.1);
    m.box(lx, y0 + u(0.95), lz, u(0.75), u(0.55), u(0.65), LIMESTONE, a);
    m.box(lx, y0 + u(1.5), lz, u(0.95), u(0.85), u(0.52), TRIM, a);
    m.box(lx + Math.cos(a) * u(0.32), y0 + u(2.05), lz + Math.sin(a) * u(0.32), u(0.45), u(0.48), u(0.45), TRIM, a);
  }
  // Central sculpted column, two wide tiered stone bowls, crest statue, and sparkling water jets.
  m.box(cx, y0 + u(1.0), cz, u(1.2), u(4.0), u(1.2), LIMESTONE);
  m.oval(cx, y0 + u(2.4), cz, u(2.25), u(2.25), TRIM, 14);
  m.oval(cx, y0 + u(2.48), cz, u(1.95), u(1.95), WATER_TURQ, 14);
  m.oval(cx, y0 + u(4.2), cz, u(1.55), u(1.55), TRIM, 14);
  m.box(cx, y0 + u(4.35), cz, u(0.72), u(1.15), u(0.72), LIMESTONE);
  // Cascading water streams & illuminated mist plume.
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    m.box(cx + Math.cos(a) * u(1.5), y0 + u(1.1), cz + Math.sin(a) * u(1.5), u(0.1), u(3.1), u(0.1), SPRAY, a);
  }
  // Warm coach lanterns around the arrival court rim.
  for (let i = 0; i < 6; i++) {
    const a = 0.4 + (i * TAU) / 6;
    coachLamp(m, cx + Math.cos(a) * 10.6, cz + Math.sin(a) * 9.8, y0);
  }
  appendFaces(sink, m.faces);
}

/** Ornate bronze golf putting-green fountain (OSM way 901046847). */
function drawGolfBronzeFountain(sink: BackdropSink, cx: number, cz: number): void {
  const m = citySolids();
  const y0 = GROUND_Y + 0.02;
  m.oval(cx, y0, cz, u(7.2), u(7.2), "#4c392b", 24);
  m.oval(cx, y0 + u(0.06), cz, u(6.2), u(6.2), LIMESTONE, 24);
  m.oval(cx, y0 + u(0.25), cz, u(4.6), u(4.6), TRIM, 12);
  m.oval(cx, y0 + u(0.85), cz, u(4.2), u(4.2), WATER_TURQ, 16);
  m.box(cx, y0 + u(0.85), cz, u(1.1), u(4.6), u(1.1), "#7f725f");
  m.oval(cx, y0 + u(2.3), cz, u(2.3), u(2.3), "#8e806b", 12);
  m.oval(cx, y0 + u(3.8), cz, u(1.5), u(1.5), "#9e9078", 12);
  m.box(cx, y0 + u(4.8), cz, u(0.55), u(1.3), u(0.55), TRIM);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    m.box(cx + Math.cos(a) * u(4.4), y0 + u(0.85), cz + Math.sin(a) * u(4.4), u(0.55), u(0.75), u(0.55), TRIM, a);
    m.box(cx + Math.cos(a) * u(4.4), y0 + u(1.6), cz + Math.sin(a) * u(4.4), u(0.62), u(0.45), u(0.62), HEDGE, a);
  }
  appendFaces(sink, m.faces);
}

/** High-spray white vertical-and-fan fountain in the Blue Monster lakes. */
function drawLakeSprayFountain(sink: BackdropSink, cx: number, cz: number, size = 1): void {
  const m = citySolids(), u = (metres: number): number => metres * size / CITY_UNIT;
  const y0 = WATER_Y + 0.02;
  m.oval(cx, y0, cz, u(5.5), u(5.5), "#c9e2ec", 16);
  m.box(cx, y0, cz, u(0.75), u(9.5), u(0.75), SPRAY);
  m.box(cx, y0 + u(3.0), cz, u(1.2), u(4.5), u(1.2), "#f4fafc");
  for (let i = 0; i < 10; i++) {
    const a = (i * TAU) / 10;
    const sx = cx + Math.cos(a) * u(3.2), sz = cz + Math.sin(a) * u(3.2);
    m.box(sx, y0 + u(0.3), sz, u(3.8), u(2.6), u(0.25), SPRAY, a);
  }
  appendFaces(sink, m.faces);
}

/** Cream stone-arch balustraded bridge spanning the lagoon inlet on the palm-lined access road. */
function drawLagoonBridge(sink: BackdropSink): void {
  const m = citySolids();
  const [cx, cz] = bridgeCentre, yaw = bridgeYaw, y0 = GROUND_Y + .02;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const len = u(24), halfW = u(2.94);
  for (const side of [-1, 1]) {
    const bx = cx - s * side * halfW, bz = cz + c * side * halfW;
    // Stone arch fascia wall + cream balustrade rail + balusters + corner piers with coach lanterns.
    m.box(bx, y0 - u(0.4), bz, len, u(0.85), u(0.45), "#9e9482", yaw);
    m.box(bx, y0 + u(0.45), bz, len, u(0.18), u(0.42), TRIM, yaw);
    m.box(bx, y0 + u(1.28), bz, len, u(0.16), u(0.42), TRIM, yaw);
    const posts = 18;
    for (let i = 0; i <= posts; i++) {
      const t = -len / 2 + (len * i) / posts;
      m.box(bx + c * t, y0 + u(0.63), bz + s * t, u(0.14), u(0.65), u(0.14), LIMESTONE, yaw);
    }
    for (const end of [-1, 1]) {
      const px = bx + c * end * (len / 2), pz = bz + s * end * (len / 2);
      m.box(px, y0 + u(0.2), pz, u(0.75), u(1.4), u(0.75), TRIM, yaw);
      coachLamp(m, px, pz, y0 + u(1.6));
    }
  }
  appendFaces(sink, m.faces);
}

/** Resort entry gatehouse pavilion & monument sign wall off NW 87th Avenue. */
function drawResortGatehouse(sink: BackdropSink, cx: number, cz: number, yaw: number): void {
  const m = citySolids();
  const y0 = WALK_Y;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // Central Mediterranean guard pavilion with terracotta hipped roof + twin entry barriers.
  m.box(cx, y0, cz, u(5.2), u(3.4), u(3.6), LIMESTONE, yaw);
  m.box(cx, y0 + u(3.4), cz, u(6.2), u(0.3), u(4.4), TRIM, yaw);
  const at = (x: number, y: number, z: number): [number, number, number] =>
    [cx + u(x * c - z * s), y0 + u(y), cz + u(x * s + z * c)];
  const a = at(-3.16, 3.7, -2.27), b = at(3.16, 3.7, -2.27), d = at(-3.16, 3.7, 2.27), e = at(3.16, 3.7, 2.27);
  const l = at(-1.04, 4.93, 0), r = at(1.04, 4.93, 0);
  const longSlope = 1.23 / 2.27, endSlope = 1.23 / 2.12;
  sink.quad(a, l, r, b, rgb("#b46744"), .72, { cover: RoofCover.pantile, gx: -s * longSlope, gz: c * longSlope });
  sink.quad(d, e, r, l, rgb("#a85c40"), 1, { cover: RoofCover.pantile, gx: s * longSlope, gz: -c * longSlope });
  sink.triangle(a, d, l, rgb("#b96141"), .84, { cover: RoofCover.pantile, gx: c * endSlope, gz: s * endSlope });
  sink.triangle(b, r, e, rgb("#b2613e"), .93, { cover: RoofCover.pantile, gx: -c * endSlope, gz: -s * endSlope });
  const pt = (p: readonly [number, number, number]): readonly [number, number] => [p[0], p[2]];
  for (const [p, q] of [[a, b], [e, d], [d, a], [b, e]] as const) coping(sink, pt(p), pt(q), a[1], false);
  coping(sink, pt(l), pt(r), l[1], true);
  for (const side of [-1, 1]) for (const end of [true, false]) {
    const span = end ? 2.62 : 4.17, wall = end ? 2.6 : 1.8;
    const frame = (across: number, h: number, depth: number, w: number, height: number, thick: number, colour: string) => {
      const along = side * (wall + depth);
      const [x, y, z] = end ? at(along, h, across) : at(across, h, along);
      m.box(x, y, z, u(end ? thick : w), u(height), u(end ? w : thick), colour, yaw);
    };
    frame(0, .85, .022, span + .19, 1.97, .06, "#a59a89");
    frame(0, .95, .058, span, 1.72, .04, "#354346");
    frame(0, .8, .072, span + .32, .14, .21, TRIM);
    frame(0, 2.71, .06, span + .25, .16, .18, TRIM);
    for (const h of [1.01, 2.22, 2.66]) frame(0, h, .092, span, .047, .058, "#cabfae");
    const count = end ? 3 : 5;
    for (let i = 0; i <= count; i++) frame(span * (i / count - .5), .93, .108, .074, 1.82, .09, TRIM);
  }
  for (const side of [-1, 1]) {
    const offset = u(side > 0 ? 10.5 : -19.5);
    const wx = cx - s * offset, wz = cz + c * offset;
    m.box(wx, y0, wz, u(1.2), u(2.3), u(7.5), LIMESTONE, yaw);
    m.box(wx, y0 + u(2.3), wz, u(1.4), u(0.24), u(7.8), TRIM, yaw);
    m.box(wx + c * u(0.62), y0 + u(1.0), wz + s * u(0.62), u(0.08), u(0.72), u(5.2), "#c9a64c", yaw);
    const gx = cx - s * side * u(4.8), gz = cz + c * side * u(4.8);
    m.box(gx, y0 + u(0.95), gz, u(0.14), u(0.14), u(4.2), "#e83424", yaw);
  }
  appendFaces(sink, m.faces);
}

/** G20 NSSE security checkpoint: concrete Jersey barriers, perimeter fencing, screening tent, and police unit. */
function drawSecurityCheckpoint(sink: BackdropSink, cx: number, cz: number, yaw: number, withTent: boolean, sides: readonly number[]): void {
  const m = citySolids();
  const y0 = GROUND_Y + 0.02;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // Row of heavy concrete Jersey barriers across the closed lanes.
  for (const side of sides) for (let n = 1; n <= 3; n++) {
    const i = side * n;
    const bx = cx - s * i * u(3.2), bz = cz + c * i * u(3.2);
    m.box(bx, y0, bz, u(0.68), u(0.92), u(2.9), CONCRETE, yaw);
    m.box(bx, y0 + u(0.92), bz, u(0.32), u(0.18), u(2.9), "#e87822", yaw);
  }
  // Security perimeter fence wings + Miami green road-name & closure signage.
  for (const side of sides) {
    const fx = cx - s * side * u(13.5), fz = cz + c * side * u(13.5);
    m.box(fx, y0, fz, u(0.12), u(2.4), u(7.5), FENCE_METAL, yaw);
    const sgx = cx - s * side * u(9.5), sgz = cz + c * side * u(9.5);
    m.box(sgx, y0, sgz, u(0.1), u(3.2), u(0.1), "#585e66");
    m.box(sgx, y0 + u(2.6), sgz, u(0.12), u(0.65), u(2.2), SIGN_GREEN, yaw);
  }
  // White Secret Service vehicle-screening canopy tent.
  if (withTent) {
    const tx = cx + c * u(4.0), tz = cz + s * u(4.0);
    for (const [dx, dz] of [[-u(2.6), -u(2.6)], [u(2.6), -u(2.6)], [-u(2.6), u(2.6)], [u(2.6), u(2.6)]] as const) {
      m.box(tx + c * dx - s * dz, y0, tz + s * dx + c * dz, u(0.1), u(2.9), u(0.1), "#cfd4dc");
    }
    m.box(tx, y0 + u(2.85), tz, u(5.6), u(0.55), u(5.6), TENT_WHITE, yaw);
  }
  appendFaces(sink, m.faces);
  // Staged Miami-Dade police cruiser guarding the checkpoint.
  drawPoliceCruiser(sink, cx - c * u(4.5) - s * u(3.2), y0, cz - s * u(4.5) + c * u(3.2), yaw + 0.35);
}

/** The courts need physical surfaces even where the high view fades out. */
function drawPoolAndTennis(sink: BackdropSink, ground: GroundSink, sq: readonly [number, number, number, number]): void {
  if (inTile(sq, -141, 21)) for (const [x, z] of POOL_SHADES) poolShade(sink, x, z);
  if (inTile(sq, ...COURT_CENTER)) courtSurround(sink, ground);
  for (const [cx, cz] of NETS) {
    if (!inTile(sq, cx, cz)) continue;
    const y = COURT_Y;
    const panel = (x: number, z: number, w: number, h: number, paint: string, level: number) => {
      const pt = (a: number, b: number): [number, number, number] => [cx + u(x + a * w), y + level * .001, cz + u(z + b * h)];
      ground.quad(level === 2 ? Layer.paint : Layer.cover, pt(-.5, -.5), pt(.5, -.5), pt(.5, .5), pt(-.5, .5),
        rgb(paint), surfaceOf(Surface.paint, 0));
    };
    panel(0, 0, 10.97, 23.77, "#375967", 1);
    const line = "#bdc5bb";
    for (const side of [-1, 1]) {
      for (const x of [4.115, 5.485]) panel(side * x, 0, .055, 23.77, line, 2);
      panel(0, side * 11.885, 11.02, .08, line, 2);
      panel(0, side * 6.4, 8.23, .055, line, 2);
    }
    panel(0, 0, .055, 12.8, line, 2);
    const m = citySolids();
    for (const side of [-1, 1]) m.box(cx + side * u(5.4), y, cz, u(.08), u(1.06), u(.08), FENCE_METAL);
    for (let k = 1; k < 10; k++) m.box(cx, y + u(.091 * k), cz, u(10.8), u(.026), u(.02), FENCE_METAL);
    for (let k = -35; k <= 35; k++) m.box(cx + u(.15 * k), y, cz, u(.016), u(.91), u(.018), FENCE_METAL);
    m.box(cx, y + u(.885), cz, u(10.8), u(.055), u(.04), line);
    appendFaces(sink, m.faces);
  }
}

/** Crisp alternating warm-sage mowing stripes across the Blue Monster golf fairways & flagsticks on putting greens. */
function drawGolfCourseDetail(sink: BackdropSink, ground: GroundSink, sq: readonly [number, number, number, number]): void {
  const [x0, x1, z0, z1] = sq;
  // Mowing stripes drawn on Layer.land so Layer.water (golf lakes!) and Layer.cover (tennis courts/paths) cleanly stay on top!
  if (x1 > -340 && x0 < -195 && z1 > -140 && z0 < 80) {
    const stripeW = u(4.2);
    const sx0 = Math.max(x0, -340), sx1 = Math.min(x1, -195);
    const sz0 = Math.max(z0, -140), sz1 = Math.min(z1, 80);
    const y = GROUND_Y + 0.004;
    const startIdx = Math.floor(sx0 / stripeW);
    for (let i = startIdx; i * stripeW < sx1; i += 2) {
      const a = Math.max(sx0, i * stripeW), b = Math.min(sx1, (i + 1) * stripeW);
      if (b - a < 0.2) continue;
      ground.quad(Layer.land, [a, y, sz0], [b, y, sz0], [b, y, sz1], [a, y, sz1], rgb("#5c6d3e"), surfaceOf(Surface.grass, 0));
    }
  }
  // Striped black-and-white golf flagsticks on key putting greens near the clubhouse & 18th hole.
  const m = citySolids();
  for (const [px, pz] of PINS) {
    if (!inTile(sq, px, pz)) continue;
    for (let k = 0; k < 6; k++) {
      m.box(px, GROUND_Y + u(k * 0.36), pz, u(0.05), u(0.36), u(0.05), k % 2 === 0 ? "#f7f5f0" : "#1c1f24");
    }
    m.box(px + u(0.28), GROUND_Y + u(1.92), pz, u(0.52), u(0.34), u(0.03), "#f7f5f0");
  }
  if (m.faces.length) appendFaces(sink, m.faces);
}

/** Draws all bespoke Doral exterior detail & G20 motorcades owned by this 48-unit tile. */
export function drawDoralDetail(
  sink: BackdropSink,
  ground: GroundSink,
  detail: DetailIndex,
  items: TileItems,
  spans?: Map<number, TileSpan>,
): void {
  const sq = items.square;
  const yRoad = GROUND_Y + 0.02;

  // 1. Main Entrance Arrival Motor Court, Ornate Lion Fountain & Presidential/G20 Motorcade (aligned to OSM way #458/#558)!
  // Recorded under sentinel span 999001 so the high-res 3D GLB entrance replaces it cleanly once streamed in.
  if (inTile(sq, -151.5, -13.5)) {
    const flatStart = sink.floats / 6;
    drawLionFountain(sink, ground, -151.5, -13.5);
    // Presidential Limousine pulled cleanly beneath the Porte-Cochere VIP red carpet (way #558).
    drawPresidentialLimo(sink, -161.2, yRoad + 0.02, -12.0, 1.06);
    // Secret Service armored black SUVs flanking ahead and behind the limousine along the porte-cochere drive.
    drawSecretServiceSuv(sink, -158.6, yRoad + 0.02, -7.8, 0.85, true);
    drawSecretServiceSuv(sink, -163.4, yRoad + 0.02, -16.8, 1.24, true);
    drawSecretServiceSuv(sink, -154.6, yRoad + 0.02, -5.2, 0.25, true);
    // Leading Miami-Dade Police Cruiser & 3 Police Escort Motorcycles clearing the arrival roundabout.
    drawPoliceCruiser(sink, -145.4, yRoad + 0.02, -9.0, -0.45);
    drawPoliceMotorcycle(sink, -142.2, yRoad + 0.02, -11.4, -0.82);
    drawPoliceMotorcycle(sink, -143.2, yRoad + 0.02, -13.6, -1.05);
    drawPoliceMotorcycle(sink, -145.6, yRoad + 0.02, -18.2, -2.15);
    // Black VIP Delegation Passenger Vans arriving along the north/east motor court curve.
    drawVipVan(sink, -149.4, yRoad + 0.02, -22.2, -2.85);
    drawVipVan(sink, -155.8, yRoad + 0.02, -23.4, 2.88);
    const flatEnd = sink.floats / 6;
    if (spans && flatEnd > flatStart) spans.set(999001, [flatStart, flatEnd, 0, 0]);
  }

  // 2. Palm-Lined Access Boulevard, Balustraded Stone Bridge, Gatehouse & Arriving Delegation Convoy (aligned to OSM way #456/#538)!
  if (inTile(sq, -113.0, 34.0)) {
    // Exact road axis of way #456 between [-115.7, 45.6] and [-109.8, 15.1] (angle -1.38 rad = NNE).
    drawLagoonBridge(sink);
    drawPoliceMotorcycle(sink, -112.1, yRoad, 27.5, bridgeYaw);
    drawPoliceMotorcycle(sink, -112.4, yRoad, 29.3, bridgeYaw);
  }
  if (inTile(sq, -94.0, 86.0)) {
    drawResortGatehouse(sink, -94.0, 86.0, -2.36);
    drawPoliceCruiser(sink, -97.6, yRoad, 82.2, -2.36);
    drawRescueAmbulance(sink, -99.3, yRoad, 86.2, -2.19);
  }

  // 3. G20 NSSE Security Checkpoints & Road Closures (NW 87th Ave at x=-80 & NW 36th St per Dec 14-15 record).
  for (const [x, z, turn, tent, sides] of CHECKPOINTS) {
    if (inTile(sq, x, z)) drawSecurityCheckpoint(sink, x, z, turn, tent, sides);
  }
  if (inTile(sq, -79, 118)) drawCharterBus(sink, -78.8, yRoad, 108.0, -1.57);

  // 4. Golf Course Landmarks: Bronze Putting-Green Fountain, Blue Monster Lake Fountains, Golf Carts, Pool & Tennis.
  if (inTile(sq, -227.1, -36.6)) drawGolfBronzeFountain(sink, -227.1, -36.6);
  if (inTile(sq, -127.6, 23.5)) drawLakeSprayFountain(sink, -127.6, 23.5, 0.3);
  if (inTile(sq, -245, -108)) drawLakeSprayFountain(sink, -245, -108);
  if (inTile(sq, -206, -12)) {
    // Lined-up white Doral golf carts by the clubhouse starter plaza.
    for (let i = 0; i < 6; i++) {
      drawGolfCart(sink, -204 - i * 1.45, yRoad, -10 - i * 0.85, -0.68);
    }
  }
  // 5. VIP Helicopter Landing Zone on the northwest Blue Monster practice lawn.
  if (inTile(sq, -268, -72)) {
    const pad = citySolids();
    pad.oval(-268, yRoad, -72, u(10.5), u(10.5), "#545860", 24);
    pad.oval(-268, yRoad + 0.015, -72, u(9.2), u(9.2), "#e8d66a", 24);
    pad.oval(-268, yRoad + 0.025, -72, u(8.6), u(8.6), "#545860", 24);
    appendFaces(sink, pad.faces);
    drawVipHelicopter(sink, -268, yRoad + 0.03, -72, 0.52);
  }

  for (const villa of VILLAS) if (inTile(sq, ...villaPoint(villa[1]))) villaPorch(sink, ground, villa);
  drawPoolAndTennis(sink, ground, sq);
  drawGolfCourseDetail(sink, ground, sq);
  for (const cover of detail.map.cover) {
    if (cover.kind !== "playground") continue;
    const [a, b, c, d] = cover.box;
    if (inTile(sq, (a + b) / 2, (c + d) / 2)) sandTrap(ground, cover);
  }
  drawDoralCarParks(sink, ground, sq);
}
