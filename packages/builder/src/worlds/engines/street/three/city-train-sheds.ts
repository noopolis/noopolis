// A station's train sheds drawn as steel-and-glass vaults (layout/city-map-sheds.ts), seen through from above as
// Centraal's are: one opaque mesh of light steel ribs, eave beams, columns and the warm lamps hung under the roof, and
// one mesh of glass drawn translucent over them. Both are built once for every shed of the map and drawn as two
// bodies in the traffic pass, whose translucent batch lays the glass over the trains, platforms and people under it.
import { finishSteps, renderLook, type WorkSteps } from "../../../core/index.ts";
import { cityMesh, illuminated, type CityMesh, type MeshSink } from "../../../shared/three/index.ts";
import type { TrafficItem } from "../../../shared/three/index.ts";
import type { Point } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, PLATFORM_OVER_TRACK, TRACK_Y } from "../layout/city-map-levels.ts";
import { landmarkSheds } from "../layout/city-map-landmarks.ts";
import { ribStations, shedColumns, shedFrames, shedLamps, vaultPoint, type ShedFrame } from "../layout/city-map-sheds.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";

const metres = (m: number): number => m / CITY_UNIT;
// Steps across the arch, how much light the glass lets through (its opacity), and the steel's and glass's colours
// as photographed at Centraal: light grey steel, pale blue-grey glass.
const ARCH_STEPS = 12;
export const GLASS_ALPHA = .22;
const STEEL = "#c3cad0", COLUMN = "#6d767d", GLASS = "#cdd8e0", LAMP = "#ffe2a8";
// Historic Amsterdam Centraal warm dark brown-charcoal steel arches and flanges.
const AMS_STEEL = "#5a4f46", AMS_FLANGE = "#3f3730", AMS_COLUMN = "#463e38";
// A rib's width along the shed, how far the steel stands over the glass so the two never fight for a pixel, and the
// eave beam's size.
const RIB = metres(.5), OVER = metres(.12), BEAM = metres(.6);

type Corner = readonly [number, number, number];
const shift = ([x, y, z]: Corner, by: Corner, lift = 0): Point => [x - by[0], y + lift, z - by[2]];

// A rib: a ribbon of steel following the arch at `a`, its top and underside.
function rib(m: MeshSink, frame: ShedFrame, a: number, origin: Corner, steelCol: string, flangeCol: string, deepTruss: boolean): void {
  const drop = deepTruss ? metres(0.82) : OVER;
  for (let i = 0; i < ARCH_STEPS; i++) {
    const s0 = -1 + 2 * i / ARCH_STEPS, s1 = -1 + 2 * (i + 1) / ARCH_STEPS;
    const p = [vaultPoint(frame, a - RIB / 2, s0), vaultPoint(frame, a + RIB / 2, s0), vaultPoint(frame, a + RIB / 2, s1), vaultPoint(frame, a - RIB / 2, s1)];
    m.face(p.map((q) => shift(q, origin, OVER)), steelCol, .95);
    m.face(p.map((q) => shift(q, origin, -drop)), flangeCol, .72);
    if (deepTruss) {
      const top0 = shift(vaultPoint(frame, a, s0), origin, OVER);
      const top1 = shift(vaultPoint(frame, a, s1), origin, OVER);
      const bot1 = shift(vaultPoint(frame, a, s1), origin, -drop);
      const bot0 = shift(vaultPoint(frame, a, s0), origin, -drop);
      m.face([top0, top1, bot1, bot0], steelCol, 0.82);
    }
  }
}

// A purlin along the shed at `s` across it.
function purlin(m: MeshSink, frame: ShedFrame, s: number, origin: Corner, steelCol: string, widthScale = 1): void {
  const half = .5 * RIB * widthScale / frame.half;
  const p = [vaultPoint(frame, frame.from, s - half), vaultPoint(frame, frame.to, s - half), vaultPoint(frame, frame.to, s + half),
    vaultPoint(frame, frame.from, s + half)];
  m.face(p.map((q) => shift(q, origin, OVER)), steelCol, .9);
}

// The glass: one strip along the shed for each step of the arch, and the end screens closing the arch.
export function shedGlass(m: MeshSink, frame: ShedFrame, origin: Corner): void {
  for (let i = 0; i < ARCH_STEPS; i++) {
    const s0 = -1 + 2 * i / ARCH_STEPS, s1 = -1 + 2 * (i + 1) / ARCH_STEPS;
    const p = [vaultPoint(frame, frame.from, s0), vaultPoint(frame, frame.to, s0), vaultPoint(frame, frame.to, s1), vaultPoint(frame, frame.from, s1)];
    m.face(p.map((q) => shift(q, origin)), illuminated(GLASS), .95);
  }
  for (const a of [frame.from, frame.to]) {
    const arch = Array.from({ length: ARCH_STEPS + 1 }, (_, i) => shift(vaultPoint(frame, a, -1 + 2 * i / ARCH_STEPS), origin));
    m.face(arch, illuminated(GLASS), .85);
  }
}

// The steel and lamps of one shed.
function steel(m: MeshSink, map: CityMap, frame: ShedFrame, origin: Corner): void {
  const ams = map.city === "amsterdam" && renderLook() === "detailed";
  const steelCol = ams ? AMS_STEEL : STEEL, flangeCol = ams ? AMS_FLANGE : STEEL, colColor = ams ? AMS_COLUMN : COLUMN;
  for (const a of ribStations(frame)) rib(m, frame, a, origin, steelCol, flangeCol, ams);
  const purlinSpots = ams ? [-.82, -.64, -.44, -.22, 0, .22, .44, .64, .82] : [-.5, 0, .5];
  for (const s of purlinSpots) purlin(m, frame, s, origin, steelCol, ams ? 0.52 : 1);
  const yaw = Math.atan2(frame.u[1], frame.u[0]), length = frame.to - frame.from;
  for (const s of [-1, 1]) {
    const [x, y, z] = vaultPoint(frame, (frame.from + frame.to) / 2, s);
    m.box(x - origin[0], y - BEAM, z - origin[2], length, BEAM, BEAM, steelCol, yaw);
  }
  for (const [x, z] of shedColumns(map, frame))
    m.box(x - origin[0], GROUND_Y, z - origin[2], metres(.45), frame.eave - GROUND_Y, metres(.45), colColor, yaw);
  for (const { at: [x, z], y } of shedLamps(map, frame)) {
    m.box(x - origin[0], y + metres(.25), z - origin[2], metres(.08), frame.eave - y - metres(.25), metres(.08), colColor, yaw);
    m.box(x - origin[0], y, z - origin[2], metres(1.6), metres(.25), metres(.5), illuminated(LAMP), yaw);
  }
}

const radiusOf = (mesh: CityMesh): number => mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(p[0]!, p[2]!))), 0);

// Narrow individual island-platform butterfly canopies leaving open-sky track corridors so trains read clearly.
const CANOPY_ROOF = "#3d434c", CANOPY_TRIM = "#cfd6dc";
function butterflyCanopy(m: MeshSink, map: CityMap, frame: ShedFrame, origin: Corner): void {
  const yaw = Math.atan2(frame.u[1], frame.u[0]), length = frame.to - frame.from;
  const mid = (frame.from + frame.to) / 2;
  const [mx, , mz] = vaultPoint(frame, mid, 0);
  const trackY = cityRailElevation(map).trackYAt(mx, mz, TRACK_Y);
  const deckBase = trackY > TRACK_Y + 0.5 ? trackY + PLATFORM_OVER_TRACK : GROUND_Y;
  const half = Math.min(frame.half * 0.42, metres(4.2)), eave = deckBase + metres(5.6), tiltH = metres(0.45);
  const cx = mx - origin[0], cz = mz - origin[2];
  // Twin gently upturned butterfly roof wings and pale silver fascia trim strictly over the island platform.
  for (const side of [-1, 1] as const) {
    const [x0, , z0] = vaultPoint(frame, frame.from, 0), [x1, , z1] = vaultPoint(frame, frame.to, 0);
    const ox = frame.v[0] * side * half, oz = frame.v[1] * side * half;
    m.face([
      [x0 - origin[0], eave, z0 - origin[2]],
      [x1 - origin[0], eave, z1 - origin[2]],
      [x1 + ox - origin[0], eave + tiltH, z1 + oz - origin[2]],
      [x0 + ox - origin[0], eave + tiltH, z0 + oz - origin[2]],
    ], CANOPY_ROOF, 0.94);
    m.box(cx + ox, eave + tiltH - metres(0.14), cz + oz, length, metres(0.28), metres(0.22), CANOPY_TRIM, yaw);
  }
  // Central row of slim steel columns standing on the elevated platform deck and warm under-canopy platform lighting.
  const cols = Math.max(2, Math.floor(length / metres(18)));
  for (let i = 0; i <= cols; i++) {
    const a = frame.from + (length * (i + 0.5)) / (cols + 1);
    const [vx, , vz] = vaultPoint(frame, a, 0);
    m.box(vx - origin[0], deckBase, vz - origin[2], metres(0.38), eave - deckBase, metres(0.38), COLUMN, yaw);
    m.box(vx - origin[0], eave - metres(0.18), vz - origin[2], metres(2.4), metres(0.14), metres(0.4), illuminated(LAMP), yaw);
  }
  for (const { at: [x, z] } of shedLamps(map, frame)) {
    m.box(x - origin[0], eave - metres(0.22), z - origin[2], metres(1.8), metres(0.14), metres(0.36), illuminated(LAMP), yaw);
  }
}

/** The map's train sheds built one shed per step so large multi-platform stations never create a long task. */
export function* trainShedBodiesInSteps(map: CityMap): WorkSteps<TrafficItem[]> {
  const frames = shedFrames(map);
  const landmarkGlass = landmarkSheds(map);
  const all = [...frames, ...landmarkGlass];
  if (!all.length) return [];
  let x = 0, z = 0;
  for (const frame of all) {
    const [cx, , cz] = vaultPoint(frame, (frame.from + frame.to) / 2, 0);
    x += cx / all.length;
    z += cz / all.length;
  }
  const origin: Corner = [x, 0, z], frame = cityMesh(), pane = cityMesh();
  const butterfly = cityStreetscape(map.city)?.shedStyle === "butterfly";
  const detailed = renderLook() === "detailed";
  for (const shed of frames) {
    if (detailed && map.city === "paris" && shed.building.name === "Bir-Hakeim") continue;
    if (detailed && map.city === "amsterdam" && shed.building.name === "Noordkap") continue;
    if (butterfly) {
      butterflyCanopy(frame, map, shed, origin);
    } else {
      steel(frame, map, shed, origin);
      shedGlass(pane, shed, origin);
    }
    yield;
  }
  for (const shed of landmarkGlass) {
    shedGlass(pane, shed, origin);
    yield;
  }
  const body = (mesh: CityMesh, alpha: number): TrafficItem => {
    mesh.radius = radiusOf(mesh);
    return { mesh, at: [x, 0, z], scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1], ...(alpha < 1 && { alpha }) };
  };
  if (!pane.faces.length) return [body(frame, 1)];
  return frame.faces.length ? [body(frame, 1), body(pane, GLASS_ALPHA)] : [body(pane, GLASS_ALPHA)];
}

/** The map's train sheds as two bodies, steel and glass, about the middle of all of them; none when it has no sheds. */
export const trainShedBodies = (map: CityMap): TrafficItem[] => finishSteps(trainShedBodiesInSteps(map));
