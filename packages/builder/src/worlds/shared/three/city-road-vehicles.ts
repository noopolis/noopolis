// Data-driven 3D cars, delivery vans, taxis (with illuminated brake lights when queuing or yielding)
// and live traffic signal heads. Local +X is direction of travel, +Y up, in model metres.
import type { RoadVehicleStyle } from "@noopolis/model";
import { illuminated, selfLit, type Material, type MeshSink } from "./city-mesh.ts";
import { carBody, carShapes, drawnCarShapes, fitCarShape, headLamps, roofPoint, topAt, cabinTop, type CarShape } from "./car-bodies.ts";
import { metres, VEHICLE_SIZES } from "../layout/index.ts";
import { chrome, glass, profile, tyres, wheel } from "./vehicle-parts.ts";

export type SignalPhase = "green" | "amber" | "red";

export const DEFAULT_ROAD_VEHICLE_STYLE: RoadVehicleStyle = {
  carForm: "sedan",
  carPalette: ["#e5805e", "#79a899", "#d2a45b", "#80a6b4", "#bc7c80", "#72988b", "#d6b884", "#8694ad"],
  van: { main: "#e4e6e8", stripe: "#4f7a8a", trim: "#3a4046" },
  taxi: { body: "#e8c443", sign: "#fff09c" },
};

const styleKeys = new WeakMap<RoadVehicleStyle, string>();
let nextStyleId = 0;

export function roadVehicleStyleKey(style: RoadVehicleStyle | undefined): string {
  if (!style) return "default";
  let key = styleKeys.get(style);
  if (!key) {
    key = `s${++nextStyleId}`;
    styleKeys.set(style, key);
  }
  return key;
}

/** The line, rank or depot an id belongs to, as a number, and the vehicle's own number in it. */
export function fleetNumbers(id: string): readonly [group: number, own: number] {
  const cut = id.lastIndexOf("/") + 1, own = cut ? Number(id.slice(cut)) : NaN, plain = Number.isSafeInteger(own) && own >= 0;
  let group = 0;
  for (let i = 0; i < (plain ? cut : id.length); i++) group = (Math.imul(group, 31) + id.charCodeAt(i)) >>> 0;
  return [group, plain ? own : 0];
}

// Unmarked delivery vans: silver and dark grey.
const PLAIN_VANS = ["#9ba0a7", "#2f3339"] as const;
const vanStyles = new WeakMap<RoadVehicleStyle, readonly RoadVehicleStyle[]>();

/** Vans that follow each other take turns: the city's livery, then the unmarked ones. The number alone decides, so a van never changes its look. */
export function vanStyle(style: RoadVehicleStyle | undefined, id: string): RoadVehicleStyle | undefined {
  if (!style) return style;
  let turns = vanStyles.get(style);
  if (!turns) {
    turns = [style, ...PLAIN_VANS.map((paint) => ({ ...style, van: { ...style.van, main: paint, stripe: paint } }))];
    vanStyles.set(style, turns);
  }
  const [group, own] = fleetNumbers(id);
  return turns[(group % turns.length + own) % turns.length];
}

export function cityCarColor(style: RoadVehicleStyle | undefined, finishIndex: number): string {
  const palette = (style ?? DEFAULT_ROAD_VEHICLE_STYLE).carPalette;
  return palette[Math.abs(finishIndex) % palette.length] ?? "#7c858f";
}

// Amber indicators at the four corners; `signal` lights the left (-1), right (1) or both pairs (2).
function indicators(m: MeshSink, frontX: number, rearX: number, y: number, halfZ: number, signal: number): void {
  for (const side of [-1, 1]) {
    const lamp: Material = signal === 2 || signal === side ? selfLit("#ffa21f") : "#c7893f";
    m.box(frontX, y, side * halfZ, .03, .05, .07, lamp);
    m.box(rearX, y + .07, side * halfZ, .03, .045, .07, lamp);
  }
}

// Red tail lamps glow dimly after dusk and bright when braking, with the high third brake light at the top of the rear
// window (`high` its place, x and y).
function tailLights(m: MeshSink, rearX: number, y: number, halfZ: number, braking: boolean, high?: readonly [number, number]): void {
  const lamp: Material = braking ? selfLit("#ff2a1a") : selfLit("#8e2219");
  for (const side of [-1, 1]) {
    m.box(rearX, y, side * halfZ, .036, .08, .17, lamp);
  }
  if (braking && high) m.box(high[0], high[1], 0, .03, .036, .3, selfLit("#ff2a1a"));
}

// The lamps every car body carries: head lamps, tail lamps with the high brake light below the roof's rear edge, and
// the four indicators.
function carLamps(m: MeshSink, shape: CarShape, braking: boolean, signal: number): void {
  const { half, side, cabin } = shape;
  headLamps(m, shape, illuminated("#fff2ba"));
  const highX = cabin[cabin.length - 2]![0] - .06;
  tailLights(m, -half - .005, topAt(shape, -half) - .14, side * .64, braking, [highX, cabinTop(shape, highX) - .06]);
  indicators(m, half + .005, -half - .005, topAt(shape, half) - .13, side * .86, signal);
}

/** Styled passenger car with optional illuminated brake lights. */
export function cityCar(m: MeshSink, body: Material, style: RoadVehicleStyle | undefined, braking: boolean, signal = 0): void {
  const shape = carShapes[(style ?? DEFAULT_ROAD_VEHICLE_STYLE).carForm];
  carBody(m, shape, body);
  carLamps(m, shape, braking, signal);
}

/** Styled commercial delivery van, drawn at a long-wheelbase panel van's real size (vehicle-sizes.ts). */
export function cityVan(m: MeshSink, style: RoadVehicleStyle | undefined, braking: boolean, signal = 0): void {
  const { main, stripe, trim, cabOver } = (style ?? DEFAULT_ROAD_VEHICLE_STYLE).van;
  const u = metres, size = VEHICLE_SIZES.van, length = u(cabOver ? 5.4 : size.length), half = length / 2;
  const width = u(size.width), roof = u(size.height), floor = u(.62), wheelR = u(.34);
  // Lower chassis and bumper.
  m.box(0, u(.3), 0, length - u(.1), u(.32), width - u(.06), trim);
  // Cargo box body, its cab in front.
  const cargoLen = length * (cabOver ? .72 : .66), cargoX = -half + cargoLen / 2, cabStart = cargoX + cargoLen / 2;
  m.box(cargoX, floor, 0, cargoLen, roof - floor, width, main);
  if (cabOver) {
    m.box(cabStart + (half - cabStart) / 2, floor, 0, half - cabStart, roof - floor - u(.12), width - u(.04), main);
    m.box(half - u(.04), roof * .66, 0, u(.08), roof * .3, width * .84, glass);
  } else {
    // A sloped bonnet and windscreen ahead of the tall cargo box.
    profile(m, [[cabStart, floor], [cabStart, roof - u(.04)], [cabStart + u(.55), roof - u(.12)], [half - u(.32), u(1.2)], [half, u(1.08)], [half, floor]],
      width - u(.04), main, [main, main, glass, main, main, trim]);
    m.box(cabStart + u(.62), u(1.55), 0, u(.46), u(.6), width * .86, glass);
  }
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + u(.01));
    m.box(cargoX, u(1.05), z, cargoLen - u(.2), u(.2), u(.02), stripe);
    m.box(cabStart + u(.38), u(1.55), side * (width / 2), u(.6), u(.55), u(.02), glass);
    for (const x of [-half + u(1.05), half - u(.95)]) wheel(m, x, wheelR, side * (width / 2 - u(.12)), wheelR, u(.24));
    m.box(half + u(.01), u(.72), side * width * .34, u(.05), u(.14), u(.26), illuminated("#fff2ba"));
  }
  tailLights(m, -half - u(.02), u(.85), width * .38, braking, [-half - u(.03), roof - u(.08)]);
  indicators(m, half + u(.03), -half - u(.04), u(.7), width * .46, signal);
}

/** Styled taxi with livery and glowing roof sign. */
export function cityTaxi(m: MeshSink, style: RoadVehicleStyle | undefined, braking: boolean, signal = 0): void {
  const cfg = (style ?? DEFAULT_ROAD_VEHICLE_STYLE).taxi;
  const shape = cfg.tall ? tallTaxi() : carShapes.sedan;
  carBody(m, shape, cfg.body);
  carLamps(m, shape, braking, signal);
  const [x, y] = roofPoint(shape);
  m.box(x, y, 0, .26, .03, .36, "#282c32");
  m.box(x, y + .03, 0, .24, .1, .34, illuminated(cfg.sign));
  if (cfg.stripe) for (const side of [-1, 1]) m.box(0, shape.waist * .7, side * (shape.side + .004), shape.half * 1.62, .055, .008, cfg.stripe);
}

// A tall boxy cab: the saloon's body under an upright cabin.
let tall: CarShape | undefined;
function tallTaxi(): CarShape {
  tall ??= fitCarShape({ ...drawnCarShapes.sedan, cabin: [[.42, .52], [.18, .94], [-.6, .95], [-.82, .54]] }, { ...VEHICLE_SIZES.taxi, height: 1.6 });
  return tall;
}

/** Street-corner traffic signal pole and illuminated red/amber/green lamp head (arm along local -Z over lanes). */
export function trafficSignalPost(m: MeshSink, phase: SignalPhase): void {
  const pole = "#3d444c";
  const box = "#22262b";
  m.box(0, 0, 0, .11, 2.45, .11, pole);
  m.box(0, 2.38, -.22, .09, .09, .54, pole);
  m.box(0, 2.02, -.42, .22, .68, .24, box);
  m.box(0, 2.00, -.42, .04, .06, .06, chrome);
  const red: Material = phase === "red" ? illuminated("#ff3222") : "#481c1a";
  const amber: Material = phase === "amber" ? illuminated("#ffb018") : "#4a3814";
  const green: Material = phase === "green" ? illuminated("#2ce67e") : "#16442c";
  for (const face of [-1, 1]) {
    const fx = face * .12;
    m.box(fx, 2.49, -.42, .03, .14, .14, red);
    m.box(fx, 2.31, -.42, .03, .14, .14, amber);
    m.box(fx, 2.13, -.42, .03, .14, .14, green);
  }
}

export const ROAD_VEHICLE_MODES: ReadonlySet<string> = new Set(["car", "drive", "van", "taxi"]);
export const isBrakingState = (pose: { waiting?: unknown; navigation?: unknown; moving?: unknown; parked?: unknown }): boolean => {
  if (pose.parked) return false;
  if (pose.waiting) return true;
  return pose.navigation === "waiting" || pose.navigation === "crowded" || pose.navigation === "full";
};
export const roadVehicleColours = tyres;
