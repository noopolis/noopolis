// Parisian RATP / Ile-de-France Mobilites transit vehicles: IDFM sky-blue and RATP jade-green urban bus,
// and RATP MP 89 / MP 73 metro railcar (visible on Metro 6 Bir-Hakeim viaduct and Metro 5 Austerlitz viaduct),
// with open-cabin variants and translucent canopies so seated riders are clearly visible inside.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { glass, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";

const IDFM_BLUE = "#6ec4e8";
const RATP_GREEN = "#00aa91";
const RATP_WHITE = "#eef0f2";
const RATP_DARK = "#1c2228";
const RATP_ROOF = "#c4ccd2";

const cabinFloor = "#2c393c";
const seatCushion = "#2a6e82";
const seatBack = "#1f5364";
const dashTone = "#39484b";

const busSeatXs = [1.20, .54, -.12, -.78, -1.44];
const metroSeatXs = [1.95, 1.30, .65, 0, -.65, -1.30, -1.95];

function interiorSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - .07, z, .24, .07, width, seatCushion);
  m.box(x - .11, y - .02, z, .055, .24, width, seatBack);
}

/** Parisian RATP / IDFM urban low-floor bus: crisp white body, IDFM sky-blue lower skirt and RATP jade-green waist stripe. */
export function ratpBus(m: MeshSink): void {
  const length = 4.18, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .16, .28, width - .12, tyres);
  m.box(0, .28, 0, length, .26, width, RATP_WHITE);
  m.box(0, .54, 0, length + .01, .16, width + .01, IDFM_BLUE);
  m.box(0, .69, 0, length - .06, .51, width - .03, RATP_DARK);
  m.box(0, 1.19, 0, length + .04, .13, width + .04, IDFM_BLUE);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .004);
    m.box(0, .51, z, length - .04, .06, .022, RATP_GREEN);
    for (let x = -half + .20; x < half - .14; x += .68) m.box(x, .69, z, .052, .50, .026, RATP_DARK);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .214, side * (width / 2 - .055), .212, .13);
    m.box(half + .022, .42, side * .38, .042, .085, .18, illuminated("#fff0b0"));
    m.box(-half - .015, .44, side * .38, .032, .10, .12, "#c83232");
  }
  m.box(half + .004, 1.04, 0, .042, .11, width * .58, illuminated("#ffe078"));
  m.box(-.48, 1.31, 0, .96, .09, .74, RATP_ROOF);
}

/** Open-cabin Parisian RATP / IDFM bus showing seated riders inside. */
export function openRatpBus(m: MeshSink): void {
  const length = 4.18, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .16, .28, width - .12, tyres);
  m.box(0, .28, 0, length, .18, width, RATP_WHITE);
  m.box(0, .44, 0, length - .14, .03, width - .12, cabinFloor);
  m.box(half - .06, .44, 0, .12, .26, width, RATP_WHITE);
  m.box(-half + .06, .44, 0, .12, .26, width, RATP_WHITE);
  m.box(half - .22, .46, 0, .26, .24, width - .14, dashTone);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .004);
    m.box(0, .44, side * (width / 2 - .04), length, .26, .08, IDFM_BLUE);
    m.box(0, .51, z, length - .04, .06, .022, RATP_GREEN);
    for (let x = -half + .20; x < half - .14; x += .68) m.box(x, .69, z, .052, .50, .026, RATP_DARK);
    m.box(0, 1.19, side * (width / 2 - .04), length + .04, .11, .09, IDFM_BLUE);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .214, side * (width / 2 - .055), .212, .13);
    m.box(half + .022, .42, side * .38, .042, .085, .18, illuminated("#fff0b0"));
    m.box(-half - .015, .44, side * .38, .032, .10, .12, "#c83232");
  }
  m.box(half - .04, 1.19, 0, .14, .11, width + .04, IDFM_BLUE);
  m.box(-half + .04, 1.19, 0, .14, .11, width + .04, IDFM_BLUE);
  m.box(half + .004, 1.04, 0, .042, .11, width * .58, illuminated("#ffe078"));
  for (const x of busSeatXs) for (const z of [-.25, .25]) interiorSeat(m, x, .56, z, .28);
}

/** Translucent glazing and IDFM sky-blue roof canopy over openRatpBus. */
export function ratpBusCanopy(m: MeshSink): void {
  const length = 4.18, width = 1.12;
  for (const side of [-1, 1]) m.box(0, .70, side * (width / 2 - .02), length - .14, .49, .025, glass);
  m.box(0, 1.24, 0, length - .18, .04, width - .16, IDFM_BLUE);
  m.box(-.48, 1.29, 0, .96, .08, .72, RATP_ROOF);
}

/** Parisian RATP Metro MP 89 / MP 73 railcar: white body, jade-green skirt, IDFM sky-blue brow and dark panoramic cab. */
export function ratpMetro(m: MeshSink): void {
  const half = 2.95, width = 1.00, roof = 1.32, cab = .30;
  m.box(0, .15, 0, 2 * half - .52, .20, width - .16, tyres);
  profile(m, [[-half, .28], [-half, .60], [-half + cab, roof], [half - cab, roof],
    [half, .60], [half, .28]], width, RATP_WHITE, [RATP_GREEN, RATP_DARK, RATP_ROOF, RATP_DARK, RATP_GREEN, RATP_DARK]);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, .30, z, 2 * half - .04, .28, .02, RATP_GREEN);
    m.box(0, .64, z, 2 * (half - cab) + .04, roof - .80, .016, RATP_DARK);
    m.box(0, roof - .10, z, 2 * (half - cab) + .04, .10, .02, IDFM_BLUE);
    for (let x = -half + cab + .22; x < half - cab; x += .66) m.box(x, .64, z + side * .01, .052, roof - .78, .02, RATP_WHITE);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .56), .30, z + side * .018, .34, .82, .022, RATP_WHITE);
      m.box(end * (half - .03), .44, side * .33, .036, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.18, .18]) wheel(m, end * (half - cab - .42) + axle, .165, side * .34, .16, .09);
    }
  }
  m.box(0, roof, 0, 2 * (half - cab) - .12, .055, width * .84, RATP_ROOF);
}

/** Open-cabin RATP Metro railcar showing seated riders inside on elevated viaducts (Metro 6 Bir-Hakeim). */
export function openRatpMetro(m: MeshSink): void {
  const half = 2.95, width = 1.00, roof = 1.32, cab = .30, floorY = .46;
  m.box(0, .15, 0, 2 * half - .52, .20, width - .16, tyres);
  m.box(0, .28, 0, 2 * half - .08, floorY - .26, width - .06, RATP_GREEN);
  m.box(0, floorY, 0, 2 * (half - cab) - .06, .03, width - .12, cabinFloor);
  for (const end of [-1, 1]) {
    const x0 = end * (half - cab), x1 = end * half;
    const pts: Pair[] = end > 0
      ? [[x0, .28], [x0, roof], [x1, .60], [x1, .28]]
      : [[x1, .28], [x1, .60], [x0, roof], [x0, .28]];
    profile(m, pts, width, RATP_WHITE, [RATP_GREEN, RATP_DARK, RATP_GREEN, RATP_DARK]);
  }
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, floorY, side * (width / 2 - .036), 2 * (half - cab), .18, .07, RATP_WHITE);
    m.box(0, .30, z, 2 * half - .04, .22, .02, RATP_GREEN);
    m.box(0, roof - .10, side * (width / 2 - .038), 2 * (half - cab) + .04, .10, .076, IDFM_BLUE);
    for (let x = -half + cab + .22; x < half - cab; x += .66) m.box(x, .64, z + side * .01, .052, roof - .78, .02, RATP_WHITE);
    for (const end of [-1, 1]) {
      m.box(end * (half - .03), .44, side * .33, .036, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.18, .18]) wheel(m, end * (half - cab - .42) + axle, .165, side * .34, .16, .09);
    }
  }
  for (const x of metroSeatXs) for (const z of [-.23, .23]) interiorSeat(m, x, .58, z, .25);
}

/** Translucent glazing and grey roof canopy drawn over riders inside openRatpMetro. */
export function ratpMetroCanopy(m: MeshSink): void {
  const half = 2.95, width = 1.00, roof = 1.32, cab = .30, span = 2 * (half - cab) - .06;
  for (const side of [-1, 1]) m.box(0, .64, side * (width / 2 - .015), span, roof - .76, .02, glass);
  m.box(0, roof - .01, 0, span, .05, width - .14, RATP_ROOF);
}
