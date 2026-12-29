// What the survey measured on the pavement, each at its own point: lamps by their kind, masts, signals, road signs and
// the streets' name plates (city-survey-signs.ts), bollards, racks, benches, bins, cabinets, advertising columns, and the covers and gully
// grates lying in the ground. Solids are models in metres shared by every copy; +x runs with the traffic beside them.
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { RESIDENT_SCALE, WALK_Y } from "../layout/city-map-levels.ts";
import { drawLitfassColumn } from "../layout/berlin-street-props.ts";
import { drawBerlinHaltestelle } from "../layout/skin-berlin.ts";
import { HUNG, NAME_STEP, type CitySurveyTile, type SurveyObject } from "../layout/city-map-survey.ts";
import { citySolids, type Point2 } from "../../../shared/layout/index.ts";
import { BackdropSink, rgb, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { underStone } from "./berlin-stone-models.ts";
import { appendFaces, beam, block, seedAt } from "./city-detail-parts.ts";
import { namePlate, signPlates } from "./city-survey-signs.ts";
import { SurveySurface } from "./city-survey-paving.ts";
import { drawPavementLife } from "./pavement-life.ts";
import { drawParkedCar, drawRackBikes } from "./city-survey-vehicles.ts";
import { streetProp } from "./street-kit.ts";

const SCALE = 1 / CITY_UNIT;
const STEEL = rgb("#7d8284"), DARK = rgb("#3b4442"), LAMP_GREEN = rgb("#47544f"), CABINET = rgb("#a3a59d"), CABINET_TOP = rgb("#8b8d86");
const BENCH = rgb("#8a6a48"), ORANGE = rgb("#d9651f"), IRON: Rgb = rgb("#4c4a47"), IRON_RIM = rgb("#393734"), HEAD = rgb("#23282a"), BLACK = rgb("#232627");
const CONTAINER = rgb("#3d4a45"), DOME = rgb("#d3d8d6"), GLASS = [rgb("#b9c0bd"), rgb("#6a4327"), rgb("#2f6b41")];
const lit = (hex: string): Rgb => { const [r, g, b] = rgb(hex); return [r, g, -1 - b]; };
const WARM = lit("#ffdda0"), WHITE_GLASS = lit("#fff0d2");

// An upright of `sides` faces, narrowing from r0 at y0 to r1 at y1.
function shaft(sink: BackdropSink, x: number, z: number, y0: number, y1: number, r0: number, r1: number, color: Rgb, sides = 8): void {
  const at = (k: number, r: number, y: number): [number, number, number] => [x + r * Math.cos(k * 2 * Math.PI / sides), y, z + r * Math.sin(k * 2 * Math.PI / sides)];
  for (let k = 0; k < sides; k++) {
    const turn = (k + .5) * 2 * Math.PI / sides, light = color[2] < 0 ? 1 : .82 + .1 * Math.sin(turn) + .07 * Math.cos(turn);
    sink.quad(at(k, r0, y0), at(k + 1, r0, y0), at(k + 1, r1, y1), at(k, r1, y1), color, light);
    sink.triangle([x, y1, z], at(k, r1, y1), at(k + 1, r1, y1), color);
  }
}

// A square box narrowing from half width a0 at y0 to a1 at y1.
function tapered(sink: BackdropSink, y0: number, y1: number, a0: number, a1: number, color: Rgb): void {
  const at = (k: number, a: number, y: number): [number, number, number] => [k % 4 === 0 || k % 4 === 3 ? a : -a, y, k % 4 < 2 ? a : -a];
  for (let k = 0; k < 4; k++) sink.quad(at(k, a0, y0), at(k + 1, a0, y0), at(k + 1, a1, y1), at(k, a1, y1), color, [.95, .84, .78, .9][k]!);
}

// A mast's arm swung out and up over the road, its lamp at the end.
function arm(sink: BackdropSink, side: number, top: number, reach: number, sides: number): void {
  const steps = sides > 4 ? 7 : 3, point = (t: number): [number, number, number] => {
    const turn = t * Math.PI * .52;
    return [side * reach * (1 - Math.cos(turn)), top - .95 + .95 * Math.sin(turn), 0];
  };
  for (let k = 0; k < steps; k++) beam(sink, point(k / steps), point((k + 1) / steps), .07, STEEL);
  const [x, y] = point(1);
  block(sink, x + side * .28, y - .07, 0, .68, .1, .2, STEEL);
  block(sink, x + side * .3, y - .1, 0, .5, .03, .15, WHITE_GLASS);
}

function lamp(sink: BackdropSink, kind: string, gas: boolean, sides: number): void {
  if (gas) {
    shaft(sink, 0, 0, 0, .7, .11, .08, LAMP_GREEN, sides);
    shaft(sink, 0, 0, .7, 3.5, .05, .04, LAMP_GREEN, sides);
    shaft(sink, 0, 0, 3.5, 3.95, .1, .19, WARM, sides);
    shaft(sink, 0, 0, 3.95, 4.15, .26, .06, LAMP_GREEN, sides);
  } else if (kind === "lamp-arm" || kind === "lamp-double") {
    shaft(sink, 0, 0, 0, 1.3, .1, .09, STEEL, sides);
    shaft(sink, 0, 0, 1.3, 7.1, .075, .045, STEEL, sides);
    arm(sink, 1, 8, 1.5, sides);
    if (kind === "lamp-double") arm(sink, -1, 8, 1.5, sides);
  } else if (kind === "lamp-side") {
    shaft(sink, 0, 0, 0, 1.2, .085, .075, STEEL, sides);
    shaft(sink, 0, 0, 1.2, 6, .06, .045, STEEL, sides);
    beam(sink, [0, 5.85, 0], [.5, 6.02, 0], .05, STEEL);
    block(sink, .72, 5.98, 0, .62, .1, .2, STEEL);
    block(sink, .74, 5.95, 0, .46, .03, .15, WHITE_GLASS);
  } else {
    shaft(sink, 0, 0, 0, 1, .08, .07, DARK, sides);
    shaft(sink, 0, 0, 1, 4.1, .05, .04, DARK, sides);
    shaft(sink, 0, 0, 4.1, 4.55, .13, .17, WARM, sides);
    shaft(sink, 0, 0, 4.55, 4.68, .27, .16, DARK, sides);
  }
}

function signal(sink: BackdropSink, go: boolean, sides: number): void {
  shaft(sink, 0, 0, 0, 3.4, .055, .05, STEEL, sides);
  block(sink, -.16, 2.25, 0, .16, .9, .28, HEAD);
  (["#c33127", "#6b5320", "#2c8a55"] as const).forEach((hex, k) => {
    const [r, g, b] = rgb(hex), on = k === (go ? 2 : 0), color: Rgb = on ? lit(go ? "#39d58b" : "#ff4632") : [r * .35, g * .35, b * .35], y = 3 - k * .28;
    disc(sink, -.245, y, 0, .1, color, sides);
  });
  block(sink, .02, 2.15, .2, .22, .5, .16, HEAD);
}

function disc(sink: BackdropSink, x: number, y: number, z: number, r: number, color: Rgb, sides: number): void {
  for (let k = 0; k < sides; k++) {
    const a = k * 2 * Math.PI / sides, b = (k + 1) * 2 * Math.PI / sides;
    sink.triangle([x, y, z], [x, y + r * Math.sin(a), z + r * Math.cos(a)], [x, y + r * Math.sin(b), z + r * Math.cos(b)], color);
  }
}

function build(sink: BackdropSink, { kind, detail }: SurveyObject, variant: number, sides: number): void {
  if (kind.startsWith("lamp-")) return lamp(sink, kind, detail === 1, sides);
  switch (kind) {
    case "mast": shaft(sink, 0, 0, 0, 7.6, .12, .07, STEEL, sides); return;
    case "signal": signal(sink, variant === 1, sides); return;
    case "column": {
      const solids = citySolids();
      drawLitfassColumn(solids, [0, 0, 0], 1, 101 + variant * 977);
      appendFaces(sink, solids.faces);
      return;
    }
    case "cabinet":
      block(sink, 0, 0, 0, .74, .1, .3, CABINET_TOP);
      block(sink, 0, .1, 0, .8, 1.05, .34, CABINET);
      block(sink, 0, 1.15, 0, .86, .06, .4, CABINET_TOP);
      if (sides > 4) for (const z of [-.172, .172]) block(sink, 0, .14, z, .012, .96, .004, CABINET_TOP);
      return;
    case "bin":
      if (!detail) shaft(sink, 0, 0, 0, 1.15, .035, .035, STEEL, 6);
      shaft(sink, 0, -.02, .45, 1.02, .17, .2, ORANGE, sides);
      shaft(sink, 0, -.02, 1.02, 1.12, .21, .13, ORANGE, sides);
      return;
    case "glass":
      // Berlin's square container: dark body drawn in at the foot, a label in the glass's colour, a pale faceted dome with its slots.
      tapered(sink, .1, .36, .46, .66, CONTAINER);
      tapered(sink, .36, 1.2, .66, .66, CONTAINER);
      tapered(sink, 1.2, 1.26, .68, .68, DARK);
      tapered(sink, 1.26, 1.56, .66, .4, DOME);
      tapered(sink, 1.56, 1.72, .4, .06, DOME);
      for (const side of [-1, 1]) {
        block(sink, 0, .66, side * .665, .8, .4, .02, GLASS[detail] ?? CONTAINER);
        block(sink, 0, 1.32, side * .6, .44, .1, .06, BLACK);
      }
      return;
    case "rack":
      for (const x of [-.4, .4]) shaft(sink, x, 0, 0, .8, .024, .024, STEEL, 6);
      beam(sink, [-.42, .8, 0], [.42, .8, 0], .045, STEEL);
      beam(sink, [-.4, .42, 0], [.4, .42, 0], .03, STEEL);
      return;
    case "stop":
      haltestelle(sink, 0, 0);
      return;
    case "shelter":
      // Glass between dark posts: only its frame and the bands printed on it show. It opens to the road at -z.
      for (const x of [-1.95, -.65, .65, 1.95]) shaft(sink, x, .6, 0, 2.35, .04, .04, DARK, sides);
      for (const x of [-1.95, 1.95]) shaft(sink, x, -.35, 0, 2.35, .04, .04, DARK, sides);
      for (const y of [.12, 1.05, 1.6, 2.2]) {
        beam(sink, [-1.95, y, .6], [1.95, y, .6], y > 1 && y < 2 ? .05 : .03, y > 1 && y < 2 ? CABINET : DARK);
        for (const x of [-1.95, 1.95]) beam(sink, [x, y, -.35], [x, y, .6], y > 1 && y < 2 ? .05 : .03, y > 1 && y < 2 ? CABINET : DARK);
      }
      block(sink, 0, 2.35, .06, 4.2, .1, 1.5, DARK);
      block(sink, -.3, .44, .36, 2.2, .05, .36, BENCH);
      for (const x of [-1.2, .6]) shaft(sink, x, .36, 0, .44, .03, .03, DARK, sides);
      haltestelle(sink, 1.62, -.5);
      return;
    default:
      // Black iron with a ball on top.
      shaft(sink, 0, 0, 0, .1, .055, .05, BLACK, sides);
      shaft(sink, 0, 0, .1, .8, .04, .036, BLACK, sides);
      for (const [y0, y1, r0, r1] of [[.79, .83, .02, .055], [.83, .87, .055, .055], [.87, .91, .055, .02]] as const) shaft(sink, 0, 0, y0, y1, r0, r1, BLACK, sides);
  }
}

// The yellow post and sign of a stop, turned across the road as a driver sees it.
function haltestelle(sink: BackdropSink, x: number, z: number): void {
  const solids = citySolids(), size = RESIDENT_SCALE * CITY_UNIT;
  drawBerlinHaltestelle(solids, 0, 0);
  appendFaces(sink, solids.faces.map((face) => ({ ...face, points: face.points.map(([a = 0, b = 0, c = 0]) => [x - c * size, Math.max(0, b * size), z + a * size]) })));
}

// Plates and their posts differ from one to the next, so they join the tile's own triangles instead of one model each.
const signs = new Map<number, Float32Array>();
function made(make: (sink: BackdropSink) => void): Float32Array {
  const sink = new BackdropSink(1 << 12, "berlin");
  make(sink);
  return sink.result();
}
function stamp(sink: BackdropSink, made: Float32Array, { at: [x, z], yaw }: SurveyObject): void {
  const out = made.slice(), c = Math.cos(yaw) * SCALE, s = Math.sin(yaw) * SCALE;
  for (let i = 0; i < out.length; i += 6) {
    const a = made[i]!, b = made[i + 2]!;
    out[i] = x + c * a - s * b;
    out[i + 1] = WALK_Y + made[i + 1]! * SCALE;
    out[i + 2] = z + s * a + c * b;
  }
  sink.append(out);
}
function drawName(sink: BackdropSink, object: SurveyObject): void {
  const { detail, name = "" } = object, post = detail % 2 === 1;
  stamp(sink, made((own) => {
    if (post) shaft(own, 0, 0, 0, 3.2, .03, .03, STEEL, 6);
    namePlate(own, name, detail % NAME_STEP > 1 ? 2.9 : 2.6, post ? .03 : .09);
  }), object);
}
function drawSign(sink: BackdropSink, object: SurveyObject): void {
  const { detail } = object, known = signs.get(detail) ?? made((own) => {
    const hung = detail >= HUNG, top = signPlates(own, detail % HUNG, hung ? -.09 : 0);
    if (!hung) shaft(own, .03, 0, 0, top + .05, .03, .03, STEEL, 6);
  });
  signs.set(detail, known);
  stamp(sink, known, object);
}

const UNPAINTED = [0, 0, 0] as const;
const models = new Map<string, readonly [near: Float32Array, far: Float32Array]>();
function modelOf(object: SurveyObject, variant: number): readonly [Float32Array, Float32Array] {
  const key = object.kind + "/" + (object.kind === "rack" ? 0 : object.detail) + "/" + variant;
  let pair = models.get(key);
  if (!pair) {
    const make = (sides: number): Float32Array => {
      const sink = new BackdropSink(1 << 12, "berlin");
      build(sink, object, variant, sides);
      return sink.result();
    };
    models.set(key, (pair = [make(10), make(4)]));
  }
  return pair;
}

// Covers and grates lie in the ground, over whatever paving is there.
function setIn(ground: GroundSink, layer: number, { kind, at: [x, z], yaw }: SurveyObject): void {
  const code = (surface: number): number => surface + Math.min(.999, ((yaw % Math.PI) + Math.PI) % Math.PI / Math.PI);
  if (kind === "manhole") {
    const round = (r: number): Point2[] => Array.from({ length: 16 }, (_, k): Point2 => [x + r * SCALE * Math.cos(k * Math.PI / 8), z + r * SCALE * Math.sin(k * Math.PI / 8)]);
    ground.polygon(layer, [round(.335)], WALK_Y - .001, IRON_RIM, code(SurveySurface.concrete));
    ground.polygon(layer, [round(.31)], WALK_Y - .001, IRON, code(SurveySurface.iron));
    return;
  }
  const c = Math.cos(yaw) * SCALE, s = Math.sin(yaw) * SCALE;
  const box = (u: number, v: number): Point2[] => [[-u, -v], [u, -v], [u, v], [-u, v]].map(([a = 0, b = 0]): Point2 => [x + c * a - s * b, z + s * a + c * b]);
  ground.polygon(layer, [box(.25, .17)], WALK_Y - .001, IRON_RIM, code(SurveySurface.concrete));
  ground.polygon(layer, [box(.23, .15)], WALK_Y - .001, IRON, code(SurveySurface.grate));
}

/** Draws a tile's surveyed objects: solids as shared models, covers into ground layer `layer`. */
export function drawSurveyObjects(sink: BackdropSink, ground: GroundSink, layer: number, tile: CitySurveyTile): void {
  for (const object of tile.objects) {
    const { kind, at: [x, z], yaw } = object;
    if (underStone("berlin", object.at, .4)) continue;
    if (kind === "manhole" || kind === "gully") { setIn(ground, layer, object); continue; }
    if (kind === "lamp-wall" || kind === "cycle-field") continue;
    if (kind === "sign") { drawSign(sink, object); continue; }
    if (kind === "name") { drawName(sink, object); continue; }
    if (kind === "car") { drawParkedCar(sink, object); continue; }
    if (kind === "table" || kind === "menu" || kind === "awning") { drawPavementLife(sink, object); continue; }
    if (kind === "rack") drawRackBikes(sink, object);
    if (kind === "bench" && streetProp(sink, "bench", x, WALK_Y, z, yaw + Math.PI)) continue;
    const seed = seedAt(x, z, 11), variant = kind === "column" ? seed % 4 : kind === "signal" ? +(Math.abs(Math.sin(yaw)) > .7) : 0;
    const [near, far] = modelOf(object, variant);
    sink.props.push({ near, far, at: [x, WALK_Y, z], scale: SCALE, yaw: kind !== "column" ? yaw : 0, ink: UNPAINTED });
  }
}
