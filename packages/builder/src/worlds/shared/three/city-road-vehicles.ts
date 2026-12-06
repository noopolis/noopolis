// City-styled 3D cars, delivery vans, taxis (with illuminated brake lights when queuing or yielding)
// and live traffic signal heads. Local +X is direction of travel, +Y up, in model metres.
import { illuminated, type Material, type MeshSink } from "./city-mesh.ts";
import { chrome, glass, profile, tyres, wheel } from "./vehicle-parts.ts";

export type CityTrafficStyle = "amsterdam" | "berlin" | "paris" | "tokyo" | "florence" | "modern";
export type SignalPhase = "green" | "amber" | "red";

const PALETTES: Readonly<Record<CityTrafficStyle, readonly string[]>> = {
  amsterdam: ["#4b5a68", "#8f9aa3", "#384654", "#6e7e86", "#9a6c5d", "#516b78", "#c2c7cc", "#41544d"],
  berlin: ["#3c434d", "#7c858f", "#27313d", "#b8bfc7", "#5c6773", "#8a4648", "#3d5669", "#9ba3ab"],
  paris: ["#474f59", "#878e96", "#313a46", "#adb4bc", "#6d5860", "#4f6270", "#c4c2bd", "#5c646d"],
  tokyo: ["#d4d8dd", "#9ea6b0", "#3a404a", "#c6ccd4", "#6d7885", "#e2e4e8", "#505a68", "#8e9aa6"],
  florence: ["#c8c4bc", "#6f7780", "#8e4e4a", "#4a5662", "#b3a592", "#556873", "#d8d4cc", "#3e464f"],
  modern: ["#e5805e", "#79a899", "#d2a45b", "#80a6b4", "#bc7c80", "#72988b", "#d6b884", "#8694ad"],
};

export function trafficStyleFor(architecture: string): CityTrafficStyle {
  if (architecture === "amsterdam" || architecture === "berlin" || architecture === "paris"
    || architecture === "tokyo" || architecture === "florence") {
    return architecture;
  }
  return "modern";
}

export function cityCarColor(architecture: string, finishIndex: number): string {
  const palette = PALETTES[trafficStyleFor(architecture)];
  return palette[Math.abs(finishIndex) % palette.length] ?? "#7c858f";
}

function tailLights(m: MeshSink, rearX: number, y: number, halfZ: number, braking: boolean, highY?: number): void {
  const lamp: Material = braking ? illuminated("#ff2a1a") : "#b54238";
  for (const side of [-1, 1]) {
    m.box(rearX, y, side * halfZ, .036, .08, .17, lamp);
  }
  if (braking && highY !== undefined) {
    m.box(rearX + .06, highY, 0, .03, .042, .34, illuminated("#ff2a1a"));
  }
}

/** City-styled passenger car with optional illuminated brake lights. */
export function cityCar(m: MeshSink, body: Material, style: CityTrafficStyle, braking: boolean): void {
  if (style === "tokyo") {
    // Boxy Japanese kei-car / tall compact hatchback.
    m.box(0, .18, 0, 2.06, .30, .96, body);
    profile(m, [[-.90, .47], [-.76, .95], [.36, .96], [.68, .47]], .86, glass, [glass, body, "#88acaf"]);
    m.box(-.20, .95, 0, 1.12, .055, .88, body);
    m.box(.80, .46, 0, .42, .05, .88, body);
    for (const side of [-1, 1]) {
      for (const x of [-.64, .65]) wheel(m, x, .195, side * .47, .195, .13);
      m.box(-.14, .50, side * .435, .044, .44, .02, body);
      m.box(1.04, .32, side * .31, .034, .085, .18, illuminated("#fff2ba"));
    }
    tailLights(m, -1.04, .34, .31, braking, .88);
    return;
  }
  if (style === "amsterdam" || style === "paris" || style === "florence") {
    // Compact European hatchback (shorter rear overhang, crisp sloped tailgate).
    const len = style === "florence" ? 2.12 : 2.22;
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
    tailLights(m, -half - .01, .33, .32, braking, .81);
    return;
  }
  // Berlin / modern sedan & estate proportions.
  m.box(0, .18, 0, 2.38, .30, 1.04, body);
  profile(m, [[-.92, .47], [-.62, .87], [.27, .88], [.74, .47]], .86, glass, [glass, body, "#88acaf"]);
  m.box(-.15, .87, 0, .90, .06, .89, body);
  m.box(.93, .46, 0, .50, .055, .92, body);
  for (const side of [-1, 1]) {
    for (const x of [-.73, .74]) wheel(m, x, .209, side * .506, .207, .14);
    m.box(-.08, .50, side * .434, .046, .36, .022, body);
    m.box(1.20, .31, side * .33, .035, .09, .20, illuminated("#fff2ba"));
  }
  tailLights(m, -1.20, .32, .33, braking, .82);
}

/** City-styled commercial delivery van (`2.86 x 1.10 x 1.32` matching Simfile `van` profile). */
export function cityVan(m: MeshSink, style: CityTrafficStyle, braking: boolean): void {
  const palette: Record<CityTrafficStyle, { main: string; stripe: string; trim: string }> = {
    amsterdam: { main: "#e8eae6", stripe: "#e06d24", trim: "#38414a" },
    berlin: { main: "#efc622", stripe: "#c42b28", trim: "#2d3238" },
    paris: { main: "#e4e6e8", stripe: "#4a637c", trim: "#373e47" },
    tokyo: { main: "#eaedf0", stripe: "#2c7c6f", trim: "#3a424c" },
    florence: { main: "#e9e6de", stripe: "#5b7766", trim: "#3e4246" },
    modern: { main: "#e4e6e8", stripe: "#4f7a8a", trim: "#3a4046" },
  };
  const { main, stripe, trim } = palette[style];
  const cabOver = style === "tokyo";
  const length = cabOver ? 2.66 : 2.86;
  const half = length / 2;

  // Lower chassis & bumper.
  m.box(0, .17, 0, length - .06, .24, 1.04, trim);
  // Cargo box body.
  const cargoLen = cabOver ? 1.88 : 1.98;
  const cargoX = -half + cargoLen / 2;
  m.box(cargoX, .32, 0, cargoLen, .96, 1.10, main);
  // Cab + sloped windscreen.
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
    // Side delivery livery stripe + cab side window.
    m.box(cargoX, .62, z, cargoLen - .10, .14, .018, stripe);
    m.box(cabStart + .24, .74, side * .535, .36, .34, .02, glass);
    for (const x of [-half + .52, half - .50]) wheel(m, x, .225, side * .51, .225, .145);
    m.box(half + .01, .38, side * .36, .036, .09, .18, illuminated("#fff2ba"));
  }
  tailLights(m, -half - .015, .44, .38, braking, 1.20);
}

/** City-styled taxi with authentic livery and glowing roof sign. */
export function cityTaxi(m: MeshSink, style: CityTrafficStyle, braking: boolean): void {
  const spec: Record<CityTrafficStyle, { body: string; sign: string; stripe?: string; tall?: boolean }> = {
    amsterdam: { body: "#2c3645", sign: "#ffe074", stripe: "#4f8ec9" },
    berlin: { body: "#e6d8a8", sign: "#ffd538" },
    paris: { body: "#353d47", sign: "#50e392" },
    tokyo: { body: "#1f2e4a", sign: "#ffd668", stripe: "#d4b464", tall: true },
    florence: { body: "#edeae2", sign: "#ff5c42", stripe: "#d99d3b" },
    modern: { body: "#e8c443", sign: "#fff09c" },
  };
  const cfg = spec[style];
  const half = 1.18;
  const roofY = cfg.tall ? .95 : .88;

  m.box(0, .18, 0, 2.36, .30, 1.04, cfg.body);
  profile(m, [[-.90, .47], [-.66, roofY], [.28, roofY], [.72, .47]], .86, glass, [glass, cfg.body, "#88acaf"]);
  m.box(-.16, roofY, 0, .94, .06, .89, cfg.body);
  m.box(.92, .46, 0, .48, .055, .92, cfg.body);
  // Roof TAXI sign / Tokyo andon lantern.
  m.box(-.06, roofY + .06, 0, .24, .11, .34, illuminated(cfg.sign));
  m.box(-.06, roofY + .05, 0, .26, .03, .36, "#282c32");

  for (const side of [-1, 1]) {
    for (const x of [-.72, .73]) wheel(m, x, .209, side * .506, .207, .14);
    m.box(-.08, .50, side * .434, .046, roofY - .50, .022, cfg.body);
    if (cfg.stripe) m.box(0, .35, side * .525, 1.92, .055, .016, cfg.stripe);
    m.box(half + .01, .31, side * .33, .035, .09, .20, illuminated("#fff2ba"));
  }
  tailLights(m, -half - .01, .32, .33, braking, roofY - .06);
}

/** Street-corner traffic signal pole and illuminated red/amber/green lamp head. */
export function trafficSignalPost(m: MeshSink, phase: SignalPhase): void {
  const pole = "#3d444c";
  const box = "#22262b";
  // Slim vertical mast + top overhang bracket.
  m.box(0, 0, 0, .11, 2.45, .11, pole);
  m.box(0, 2.38, .22, .09, .09, .54, pole);
  // Signal housing facing along -X / +X approaching lanes.
  m.box(0, 2.02, .42, .22, .68, .24, box);
  m.box(0, 2.00, .42, .04, .06, .06, chrome);
  const red: Material = phase === "red" ? illuminated("#ff3222") : "#481c1a";
  const amber: Material = phase === "amber" ? illuminated("#ffb018") : "#4a3814";
  const green: Material = phase === "green" ? illuminated("#2ce67e") : "#16442c";
  for (const face of [-1, 1]) {
    const fx = face * .12;
    m.box(fx, 2.49, .42, .03, .14, .14, red);
    m.box(fx, 2.31, .42, .03, .14, .14, amber);
    m.box(fx, 2.13, .42, .03, .14, .14, green);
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
