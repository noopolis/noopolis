// Data-driven 3D cars, delivery vans, taxis (with illuminated brake lights when queuing or yielding)
// and live traffic signal heads. Local +X is direction of travel, +Y up, in model metres.
import type { RoadVehicleStyle } from "@noopolis/model";
import { illuminated, selfLit, type Material, type MeshSink } from "./city-mesh.ts";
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

/** Styled passenger car with optional illuminated brake lights. */
export function cityCar(m: MeshSink, body: Material, style: RoadVehicleStyle | undefined, braking: boolean, signal = 0): void {
  const form = (style ?? DEFAULT_ROAD_VEHICLE_STYLE).carForm;
  if (form === "kei") {
    // Tall compact boxy hatchback.
    m.box(0, .18, 0, 2.06, .30, .96, body);
    profile(m, [[-.90, .47], [-.76, .95], [.36, .96], [.68, .47]], .86, glass, [glass, body, "#88acaf"]);
    m.box(-.20, .95, 0, 1.12, .055, .88, body);
    m.box(.80, .46, 0, .42, .05, .88, body);
    for (const side of [-1, 1]) {
      for (const x of [-.64, .65]) wheel(m, x, .195, side * .47, .195, .13);
      m.box(-.14, .50, side * .435, .044, .44, .02, body);
      m.box(1.04, .32, side * .31, .034, .085, .18, illuminated("#fff2ba"));
    }
    tailLights(m, -1.04, .34, .31, braking, [-.78, .92]);
    indicators(m, 1.05, -1.05, .32, .43, signal);
    return;
  }
  if (form === "hatchback" || form === "compact-hatchback") {
    // Compact hatchback (shorter rear overhang, sloped tailgate).
    const len = form === "compact-hatchback" ? 2.12 : 2.22;
    const half = len / 2;
    m.box(0, .18, 0, len, .30, 1.00, body);
    profile(m, [[-half + .18, .47], [-half + .42, .87], [.24, .88], [.66, .47]], .84, glass, [glass, body, "#88acaf"]);
    m.box(-.16, .87, 0, .86, .055, .86, body);
    m.box(half - .26, .46, 0, .48, .05, .88, body);
    for (const side of [-1, 1]) {
      for (const x of [-.66, .68]) wheel(m, x, .20, side * .49, .20, .135);
      m.box(-.08, .50, side * .425, .044, .36, .02, body);
      m.box(half + .01, .31, side * .32, .034, .085, .19, illuminated("#fff2ba"));
    }
    tailLights(m, -half - .01, .33, .32, braking, [-half + .4, .84]);
    indicators(m, half + .02, -half - .02, .31, .45, signal);
    return;
  }
  // Sedan and estate proportions.
  m.box(0, .18, 0, 2.38, .30, 1.04, body);
  profile(m, [[-.92, .47], [-.62, .87], [.27, .88], [.74, .47]], .86, glass, [glass, body, "#88acaf"]);
  m.box(-.15, .87, 0, .90, .06, .89, body);
  m.box(.93, .46, 0, .50, .055, .92, body);
  for (const side of [-1, 1]) {
    for (const x of [-.73, .74]) wheel(m, x, .209, side * .506, .207, .14);
    m.box(-.08, .50, side * .434, .046, .36, .022, body);
    m.box(1.20, .31, side * .33, .035, .09, .20, illuminated("#fff2ba"));
  }
  tailLights(m, -1.20, .32, .33, braking, [-.9, .5]);
  indicators(m, 1.21, -1.21, .31, .47, signal);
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
  const half = 1.18;
  const roofY = cfg.tall ? .95 : .88;

  m.box(0, .18, 0, 2.36, .30, 1.04, cfg.body);
  profile(m, [[-.90, .47], [-.66, roofY], [.28, roofY], [.72, .47]], .86, glass, [glass, cfg.body, "#88acaf"]);
  m.box(-.16, roofY, 0, .94, .06, .89, cfg.body);
  m.box(.92, .46, 0, .48, .055, .92, cfg.body);
  m.box(-.06, roofY + .06, 0, .24, .11, .34, illuminated(cfg.sign));
  m.box(-.06, roofY + .05, 0, .26, .03, .36, "#282c32");

  for (const side of [-1, 1]) {
    for (const x of [-.72, .73]) wheel(m, x, .209, side * .506, .207, .14);
    m.box(-.08, .50, side * .434, .046, roofY - .50, .022, cfg.body);
    if (cfg.stripe) m.box(0, .35, side * .525, 1.92, .055, .016, cfg.stripe);
    m.box(half + .01, .31, side * .33, .035, .09, .20, illuminated("#fff2ba"));
  }
  tailLights(m, -half - .01, .32, .33, braking, [-.9, .5]);
  indicators(m, half + .02, -half - .02, .31, .47, signal);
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
