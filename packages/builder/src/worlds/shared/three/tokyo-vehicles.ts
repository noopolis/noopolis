// Tokyo JR East commuter EMUs: stainless-steel bodies with dark cab masks and signature line bands
// for Yamanote (E235-0 lime green), Keihin-Tohoku (E233-1000 sky blue), Chuo Rapid (E233-0 vermilion
// orange) and Chuo-Sobu Local (E231-500 canary yellow), with open cabins and translucent canopies.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { glass, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";

export type TokyoTrainModel = "jr-e235" | "jr-e233" | "jr-e233-kt" | "jr-e231-sobu";

interface JrLivery {
  accent: string;
  doors: string;
  stripeY: number;
  stripeH: number;
}

const STEEL = "#cfd3d6";
const ROOF = "#adb3b8";
const MASK = "#181d22";
const CABIN_FLOOR = "#2c393c";
const SEAT_CUSHION = "#3a6648";
const SEAT_BACK = "#2c4f38";

const seatXs = [1.95, 1.30, .65, 0, -.65, -1.30, -1.95];

const liveries: Readonly<Record<TokyoTrainModel, JrLivery>> = {
  "jr-e235": { accent: "#80c241", doors: "#80c241", stripeY: 1.18, stripeH: .14 },
  "jr-e233": { accent: "#eb5c01", doors: STEEL, stripeY: .42, stripeH: .20 },
  "jr-e233-kt": { accent: "#00b2e5", doors: STEEL, stripeY: .42, stripeH: .20 },
  "jr-e231-sobu": { accent: "#ffd400", doors: STEEL, stripeY: .42, stripeH: .20 },
};

function interiorSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - .07, z, .24, .07, width, SEAT_CUSHION);
  m.box(x - .11, y - .02, z, .055, .24, width, SEAT_BACK);
}

/** Closed JR East commuter railcar in the given line's stainless-and-stripe livery. */
export function jrCommuterCar(m: MeshSink, model: TokyoTrainModel): void {
  const livery = liveries[model];
  const half = 3.1, width = 1.04, roof = 1.38, cab = .32;
  m.box(0, .15, 0, 2 * half - .55, .20, width - .16, tyres);
  profile(m, [[-half, .28], [-half, .62], [-half + cab, roof], [half - cab, roof],
    [half, .62], [half, .28]], width, STEEL, [livery.accent, MASK, ROOF, MASK, livery.accent, MASK]);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, livery.stripeY, z, 2 * half - .04, livery.stripeH, .022, livery.accent);
    m.box(0, .66, z, 2 * (half - cab) + .04, roof - .84, .016, MASK);
    for (let x = -half + cab + .22; x < half - cab; x += .68)
      m.box(x, .66, z + side * .01, .055, roof - .82, .02, STEEL);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .62), .30, z + side * .018, .36, .88, .022, livery.doors);
      m.box(end * (half - .032), .44, side * .35, .038, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.18, .18]) wheel(m, end * (half - cab - .45) + axle, .165, side * .36, .16, .09);
    }
  }
  m.box(0, roof, 0, 2 * (half - cab) - .12, .06, width * .84, ROOF);
}

/** Open-cabin JR East commuter railcar showing seated riders inside. */
export function openJrCommuterCar(m: MeshSink, model: TokyoTrainModel): void {
  const livery = liveries[model];
  const half = 3.1, width = 1.04, roof = 1.38, cab = .32, floorY = .48;
  m.box(0, .15, 0, 2 * half - .55, .20, width - .16, tyres);
  m.box(0, .28, 0, 2 * half - .08, floorY - .26, width - .06, STEEL);
  m.box(0, floorY, 0, 2 * (half - cab) - .06, .03, width - .12, CABIN_FLOOR);
  for (const end of [-1, 1]) {
    const x0 = end * (half - cab), x1 = end * half;
    const pts: Pair[] = end > 0
      ? [[x0, .28], [x0, roof], [x1, .62], [x1, .28]]
      : [[x1, .28], [x1, .62], [x0, roof], [x0, .28]];
    profile(m, pts, width, STEEL, [livery.accent, MASK, livery.accent, MASK]);
  }
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, floorY, side * (width / 2 - .038), 2 * (half - cab), .20, .07, STEEL);
    m.box(0, livery.stripeY, z, 2 * half - .04, livery.stripeH, .022, livery.accent);
    m.box(0, roof - .10, side * (width / 2 - .04), 2 * (half - cab) + .04, .10, .08, STEEL);
    for (let x = -half + cab + .22; x < half - cab; x += .68)
      m.box(x, .66, z + side * .01, .055, roof - .82, .02, STEEL);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .62), .30, z + side * .018, .36, .34, .022, livery.doors);
      m.box(end * (half - .032), .44, side * .35, .038, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.18, .18]) wheel(m, end * (half - cab - .45) + axle, .165, side * .36, .16, .09);
    }
  }
  for (const x of seatXs) for (const z of [-.24, .24]) interiorSeat(m, x, .60, z, .26);
}

/** Translucent glazing and silver roof canopy drawn over riders inside openJrCommuterCar. */
export function jrCommuterCanopy(m: MeshSink): void {
  const half = 3.1, width = 1.04, roof = 1.38, cab = .32, span = 2 * (half - cab) - .06;
  for (const side of [-1, 1]) m.box(0, .68, side * (width / 2 - .015), span, roof - .80, .02, glass);
  m.box(0, roof - .01, 0, span, .05, width - .14, ROOF);
}
