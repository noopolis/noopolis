// Local +X follows the road. Dimensions in metres. Below-grade skirts close the joint
// against the terrain triangles even where the DEM bends under the stone.
import { CITY_UNIT } from "@noopolis/model";
import type { TileProp } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { BackdropSink, rgb, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";

export type AncientFixture = "step" | "half-step" | "kerb" | "drain" | "lacus" | "small-lacus" | "large-lacus" | "tower";
export const treadHeight = .35;
const models = new Map<AncientFixture, Pick<TileProp, "near" | "far">>();
const dark = rgb("#524c45"), lava = rgb("#7e766c"), lavaTop = rgb("#91887c"), lip = rgb("#b8ae9c"), voidInk = rgb("#251f20");
const bronze = rgb("#527368"), water = rgb("#448888"), froth = rgb("#a4ccc0");

// Irregular 12-sided rounded volcanic boulder contour (strictly inside [-1, 1] for cart wheel clearance).
const BOULDER_CONTOUR: readonly (readonly [number, number])[] = [
  [-0.98, -0.32], [-0.82, -0.78], [-0.42, -0.97], [0.06, -0.99],
  [0.54, -0.94], [0.88, -0.68], [0.99, -0.22], [0.95, 0.34],
  [0.74, 0.78], [0.30, 0.98], [-0.26, 0.96], [-0.78, 0.72],
];

// Kerb block or pillowy rounded volcanic stepping stone: darker wet foot, abraded flanks and domed worn tread.
function slab(sink: BackdropSink, length: number, width: number, kerb: boolean, near: boolean): void {
  const x = length / 2, z = width / 2;
  const h = kerb ? .095 : treadHeight;
  const band = (a: Point3[], b: Point3[], paint: Rgb, light: number): void => {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      sink.quad(a[i]!, a[j]!, b[j]!, b[i]!, paint, light - (i * 5 % 7) * .022);
    }
  };
  if (!near) {
    block(sink, 0, kerb ? -.34 : -.17, 0, length * .95, h + (kerb ? .34 : .17), width * .92, kerb ? lip : lava);
    return;
  }
  if (kerb) {
    const cut = .065;
    const corners = [[-1, -.94 + cut], [-1 + cut, -1], [1 - cut * .7, -.98], [1, -1 + cut],
      [.99, 1 - cut], [1 - cut, .94], [-1 + cut * .7, 1], [-.98, 1 - cut * 1.3]] as const;
    const ring = (scale: number, y: number): Point3[] =>
      corners.map(([u, v]) => [x * u * scale, y, z * v * scale]);
    const foot = ring(1, -.12), shoulder = ring(.99, h - .028), top = ring(.94, h);
    band(ring(.98, -.34), foot, dark, .9);
    band(foot, shoulder, lip, .88);
    band(shoulder, top, lip, 1.08);
    for (let i = 0; i < top.length; i++)
      sink.triangle(top[i]!, top[(i + 1) % top.length]!, [0, h + .004, 0], lip, 1.02 + i % 3 * .018);
    return;
  }
  // Stepping stone: rounded pillowy volcanic basalt slab with wheel-abraded flanks and gently domed worn crown.
  const ring = (sx: number, sz: number, y: number, wobble = 0): Point3[] =>
    BOULDER_CONTOUR.map(([u, v], i) => {
      const dy = wobble ? (((i * 7) % 5) - 2) * wobble : 0;
      return [x * u * sx, y + dy, z * v * sz];
    });
  const skirt = ring(.94, .94, -.20);
  const foot = ring(.99, .99, .05);
  const belly = ring(1.00, .99, h * .54, .009);
  const shoulder = ring(.92, .90, h - .068, .008);
  const crown = ring(.70, .68, h, .005);
  band(skirt, foot, dark, .88);
  band(foot, belly, lava, .86);
  band(belly, shoulder, lava, .96);
  band(shoulder, crown, lavaTop, 1.07);
  for (let i = 0; i < crown.length; i++)
    sink.triangle(crown[i]!, crown[(i + 1) % crown.length]!, [x * .03, h + .022, -z * .02], lavaTop, 1.04 + (i % 4) * .014);
}

function drain(sink: BackdropSink, near: boolean): void {
  // A cut through the face with a recessed shadow, cheeks and a lintel.
  block(sink, 0, -.19, 0, 1, .235, .36, lip);
  block(sink, 0, -.185, 0, .54, .16, .38, voidInk);
  if (!near) return;
  for (const side of [-1, 1]) block(sink, .39 * side, -.22, 0, .22, .25, .46, lava);
  block(sink, 0, -.036, 0, .57, .086, .46, lip);
}

function basin(sink: BackdropSink, near: boolean, kind: AncientFixture): void {
  const small = kind === "small-lacus", large = kind === "large-lacus";
  const x = small ? .6 : large ? .8 : .75, z = small ? .47 : large ? .7 : .6, t = .135;
  const stone = lava;
  block(sink, 0, -.29, 0, 2 * x + .08, .39, 2 * z + .08, dark);
  if (near) {
    for (const side of [-1, 1]) {
      block(sink, 0, .1, side * (z - t / 2), 2 * x, .66, t, stone);
      block(sink, side * (x - t / 2), .1, 0, t, .654, 2 * (z - t) - .009, stone);
      for (const end of [-1, 1]) {
        block(sink, side * (x - .1), .762, end * (z - .09), .046, .014, .19, bronze);
        block(sink, side * (x - .1), .68, end * z, .044, .09, .022, bronze);
      }
    }
  } else block(sink, 0, .1, 0, x * 2, .55, z * 2, stone);
  block(sink, 0, .635, 0, 2 * (x - t), .036, 2 * (z - t), water);
  block(sink, 0, .74, z - .07, .5, .76, .25, stone);
  if (!near) return;
  block(sink, 0, 1.49, z - .07, .56, .075, .31, lip);
  // A relief mask and bronze outlet. The stream bends into the water.
  const face = z - .21;
  block(sink, 0, .912, face, .29, .45, .087, lip);
  for (const side of [-1, 1]) {
    block(sink, side * .078, 1.19, face - .047, .079, .032, .027, dark);
    block(sink, side * .078, 1.23, face - .06, .13, .039, .05, stone);
    block(sink, side * .16, 1.06, face, .055, .18, .086, lip);
  }
  block(sink, 0, 1.08, face - .074, .063, .154, .098, stone);
  block(sink, 0, .986, face - .071, .111, .071, .18, bronze);
  for (let i = 0; i < 5; i++) {
    const point = (t: number): Point3 => [0, 1.02 - .35 * t * t, face - .159 - .18 * t];
    beam(sink, point(i / 5), point((i + 1) / 5), .024, froth);
  }
  block(sink, 0, .672, face - .339, .105, .006, .078, froth);
}

function waterTower(sink: BackdropSink, near: boolean): void {
  const brick = rgb("#a7674b"), lead = rgb("#5e5d5a"), leadRim = rgb("#6c6a66"), recessedWater = rgb("#465052");
  block(sink, 0, -.33, 0, 1.19, .65, 1.19, lava);
  block(sink, 0, .32, 0, .99, 5.2, .99, brick);
  block(sink, 0, 5.52, 0, 1.24, .24, 1.24, lip);
  // Hollow-rimmed weathered lead reservoir (castellum secundarium) with dark recessed water inside, not a flush teal cap.
  block(sink, 0, 5.76, 0, 1.1, .56, 1.1, lead);
  if (!near) {
    block(sink, 0, 6.32, 0, 1.14, .18, 1.14, leadRim);
    return;
  }
  for (let i = 1; i < 26; i++)
    block(sink, 0, .32 + i * .2, 0, 1.01, .024, 1.01, i % 5 ? rgb("#be8767") : lip);
  for (const x of [-.12, .12]) {
    block(sink, x, 0, -.55, .094, 6.18, .109, lead);
    for (let i = 1; i < 6; i++) block(sink, x, i, -.55, .124, .06, .15, dark);
  }
  for (const side of [-1, 1]) {
    block(sink, 0, 6.32, side * .52, 1.14, .18, .1, leadRim);
    block(sink, side * .52, 6.32, 0, .1, .18, .94, leadRim);
  }
  block(sink, 0, 6.32, 0, .94, .015, .94, recessedWater);
}

function make(kind: AncientFixture, near: boolean): Float32Array {
  const sink = new BackdropSink(1024);
  switch (kind) {
    case "step": slab(sink, 1.14, .93, false, near); break;
    case "half-step": slab(sink, 1.1, .42, false, near); break;
    case "kerb": slab(sink, 1, .34, true, near); break;
    case "drain": drain(sink, near); break;
    case "lacus": case "small-lacus": case "large-lacus": basin(sink, near, kind); break;
    case "tower": waterTower(sink, near); break;
  }
  return sink.result();
}

export function ancientProp(map: CityMap, kind: AncientFixture, x: number, y: number, z: number, yaw: number, length = 1, height?: number): TileProp {
  let model = models.get(kind);
  if (!model) {
    model = { near: make(kind, true), far: make(kind, false) };
    models.set(kind, model);
  }
  const slope = (angle: number): number => {
    if (!map.hasTerrain || kind === "tower" || kind.endsWith("lacus")) return 0;
    const dx = Math.cos(angle) * .2, dz = Math.sin(angle) * .2;
    return (map.groundOffset(x + dx, z + dz) - map.groundOffset(x - dx, z - dz)) / .4;
  };
  const heightScale = kind === "tower" ? (height ?? 6) / 6.5 : kind === "large-lacus" ? .85 / .76 :
    kind === "step" || kind === "half-step" ? (height ?? treadHeight) / treadHeight : 1;
  return { ...model, at: [x, y + map.groundOffset(x, z), z], scale: 1 / CITY_UNIT, yaw,
    masonry: { length, heightScale, riseX: slope(yaw), riseZ: slope(yaw + Math.PI / 2) } };
}
