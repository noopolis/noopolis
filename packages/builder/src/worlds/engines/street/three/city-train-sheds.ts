// A station's train sheds drawn as steel-and-glass vaults (layout/city-map-sheds.ts), seen through from above as
// Centraal's are: one opaque mesh of light steel ribs, eave beams, columns and the warm lamps hung under the roof, and
// one mesh of glass drawn translucent over them. Both are built once for every shed of the map and drawn as two
// bodies in the traffic pass, whose translucent batch lays the glass over the trains, platforms and people under it.
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import { cityMesh, illuminated, type CityMesh, type MeshSink } from "../../../shared/three/city-mesh.ts";
import type { TrafficItem } from "../../../shared/three/scene-input.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { ribStations, shedColumns, shedFrames, shedLamps, vaultPoint, type ShedFrame } from "../layout/city-map-sheds.ts";

const metres = (m: number): number => m / CITY_UNIT;
// Steps across the arch, how much light the glass lets through (its opacity), and the steel's and glass's colours
// as photographed at Centraal: light grey steel, pale blue-grey glass.
const ARCH_STEPS = 12;
export const GLASS_ALPHA = .22;
const STEEL = "#c3cad0", COLUMN = "#6d767d", GLASS = "#cdd8e0", LAMP = "#ffe2a8";
// A rib's width along the shed, how far the steel stands over the glass so the two never fight for a pixel, and the
// eave beam's size.
const RIB = metres(.5), OVER = metres(.12), BEAM = metres(.6);

type Corner = readonly [number, number, number];
const shift = ([x, y, z]: Corner, by: Corner, lift = 0): Point => [x - by[0], y + lift, z - by[2]];

// A rib: a ribbon of steel following the arch at `a`, its top and underside.
function rib(m: MeshSink, frame: ShedFrame, a: number, origin: Corner): void {
  for (let i = 0; i < ARCH_STEPS; i++) {
    const s0 = -1 + 2 * i / ARCH_STEPS, s1 = -1 + 2 * (i + 1) / ARCH_STEPS;
    const p = [vaultPoint(frame, a - RIB / 2, s0), vaultPoint(frame, a + RIB / 2, s0), vaultPoint(frame, a + RIB / 2, s1), vaultPoint(frame, a - RIB / 2, s1)];
    m.face(p.map((q) => shift(q, origin, OVER)), STEEL, .95);
    m.face(p.map((q) => shift(q, origin, -OVER)), STEEL, .7);
  }
}

// A purlin along the shed at `s` across it.
function purlin(m: MeshSink, frame: ShedFrame, s: number, origin: Corner): void {
  const half = .5 * RIB / frame.half;
  const p = [vaultPoint(frame, frame.from, s - half), vaultPoint(frame, frame.to, s - half), vaultPoint(frame, frame.to, s + half),
    vaultPoint(frame, frame.from, s + half)];
  m.face(p.map((q) => shift(q, origin, OVER)), STEEL, .9);
}

// The glass: one strip along the shed for each step of the arch, and the end screens closing the arch.
function glass(m: MeshSink, frame: ShedFrame, origin: Corner): void {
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
  for (const a of ribStations(frame)) rib(m, frame, a, origin);
  for (const s of [-.5, 0, .5]) purlin(m, frame, s, origin);
  const yaw = Math.atan2(frame.u[1], frame.u[0]), length = frame.to - frame.from;
  for (const s of [-1, 1]) {
    const [x, y, z] = vaultPoint(frame, (frame.from + frame.to) / 2, s);
    m.box(x - origin[0], y - BEAM, z - origin[2], length, BEAM, BEAM, STEEL, yaw);
  }
  for (const [x, z] of shedColumns(map, frame))
    m.box(x - origin[0], GROUND_Y, z - origin[2], metres(.45), frame.eave - GROUND_Y, metres(.45), COLUMN, yaw);
  for (const { at: [x, z], y } of shedLamps(map, frame)) {
    m.box(x - origin[0], y + metres(.25), z - origin[2], metres(.08), frame.eave - y - metres(.25), metres(.08), COLUMN, yaw);
    m.box(x - origin[0], y, z - origin[2], metres(1.6), metres(.25), metres(.5), illuminated(LAMP), yaw);
  }
}

const radiusOf = (mesh: CityMesh): number => mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(p[0]!, p[2]!))), 0);

/** The map's train sheds built one shed per step so large multi-platform stations never create a long task. */
export function* trainShedBodiesInSteps(map: CityMap): WorkSteps<TrafficItem[]> {
  const frames = shedFrames(map);
  if (!frames.length) return [];
  let x = 0, z = 0;
  for (const frame of frames) {
    const [cx, , cz] = vaultPoint(frame, (frame.from + frame.to) / 2, 0);
    x += cx / frames.length;
    z += cz / frames.length;
  }
  const origin: Corner = [x, 0, z], frame = cityMesh(), pane = cityMesh();
  for (const shed of frames) {
    steel(frame, map, shed, origin);
    glass(pane, shed, origin);
    yield;
  }
  const body = (mesh: CityMesh, alpha: number): TrafficItem => {
    mesh.radius = radiusOf(mesh);
    return { mesh, at: [x, 0, z], scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1], ...(alpha < 1 && { alpha }) };
  };
  return [body(frame, 1), body(pane, GLASS_ALPHA)];
}

/** The map's train sheds as two bodies, steel and glass, about the middle of all of them; none when it has no sheds. */
export const trainShedBodies = (map: CityMap): TrafficItem[] => finishSteps(trainShedBodiesInSteps(map));
