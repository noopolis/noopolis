// Data-driven 3D cars, delivery vans, taxis (with illuminated brake lights when queuing or yielding)
// and live traffic signal heads. Local +X is direction of travel, +Y up, in model metres.
import type { RoadVehicleStyle } from "@noopolis/model";
import { illuminated, selfLit, type Material, type MeshSink } from "./city-mesh.ts";
import { carBody, carShapes, headLamps, roofPoint, topAt, cabinTop, type CarShape } from "./car-bodies.ts";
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

export function cityCarColor(style: RoadVehicleStyle | undefined, finishIndex: number): string {
  const palette = (style ?? DEFAULT_ROAD_VEHICLE_STYLE).carPalette;
  return palette[Math.abs(finishIndex) % palette.length] ?? "#7c858f";
}

// Amber indicators at the four corners; `signal` lights the left (-1, local -z) or right (1) pair this moment.
function indicators(m: MeshSink, frontX: number, rearX: number, y: number, halfZ: number, signal: number): void {
  for (const side of [-1, 1]) {
    const lamp: Material = signal === side ? selfLit("#ffa21f") : "#c7893f";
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

/** Styled commercial delivery van (`2.86 x 1.10 x 1.32` matching Simfile `van` profile). */
export function cityVan(m: MeshSink, style: RoadVehicleStyle | undefined, braking: boolean, signal = 0): void {
  const { main, stripe, trim, cabOver } = (style ?? DEFAULT_ROAD_VEHICLE_STYLE).van;
  const length = cabOver ? 2.66 : 2.86;
  const half = length / 2;

  // Lower chassis and bumper.
  m.box(0, .17, 0, length - .06, .24, 1.04, trim);
  // Cargo box body.
  const cargoLen = cabOver ? 1.88 : 1.98;
  const cargoX = -half + cargoLen / 2;
  m.box(cargoX, .32, 0, cargoLen, .96, 1.10, main);
  // Cab and sloped windscreen.
  const cabStart = cargoX + cargoLen / 2;
  if (cabOver) {
    m.box(cabStart + .36, .32, 0, .74, .88, 1.06, main);
    m.box(half - .03, .66, 0, .06, .42, .92, glass);
  } else {
    profile(m, [[cabStart, .32], [cabStart, 1.18], [cabStart + .42, 1.14], [half - .16, .66], [half, .60], [half, .32]], 1.06, main, [main, main, glass, main, main, trim]);
    m.box(cabStart + .46, .74, 0, .28, .34, .92, glass);
  }
  for (const side of [-1, 1]) {
    const z = side * .555;
    m.box(cargoX, .62, z, cargoLen - .10, .14, .018, stripe);
    m.box(cabStart + .24, .74, side * .535, .36, .34, .02, glass);
    for (const x of [-half + .52, half - .50]) wheel(m, x, .225, side * .51, .225, .145);
    m.box(half + .01, .38, side * .36, .036, .09, .18, illuminated("#fff2ba"));
  }
  tailLights(m, -half - .015, .44, .38, braking, [-half - .02, 1.2]);
  indicators(m, half + .02, -half - .03, .38, .5, signal);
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
  if (cfg.stripe) for (const side of [-1, 1]) m.box(0, .35, side * (shape.side + .004), 1.92, .055, .008, cfg.stripe);
}

// A tall boxy cab: the saloon's body under an upright cabin.
let tall: CarShape | undefined;
function tallTaxi(): CarShape {
  tall ??= { ...carShapes.sedan, cabin: [[.42, .52], [.18, .94], [-.6, .95], [-.82, .54]] };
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
export const vehicleModeRadius = (mode: string): number => (mode === "van" ? 1.5 : 1.25);
export const roadVehicleColours = tyres;
