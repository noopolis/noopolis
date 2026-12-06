// Berlin transit vehicles: BVG Enviro500 double-decker bus, BVG Flexity articulated yellow tram,
// and S-Bahn Berlin BR 481 ochre-and-ruby suburban railcar, with open-cabin variants and translucent
// canopies so seated riders are clearly visible inside.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { chrome, glass, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";

const BVG_YELLOW = "#efc319";
const BVG_DARK = "#1d2126";
const BVG_ROOF = "#e4e7ea";

const SBAHN_OCHRE = "#d9b566";
const SBAHN_RED = "#b8252f";
const SBAHN_MASK = "#2b2f33";
const SBAHN_ROOF = "#6b7075";

const cabinFloor = "#2c393c";
const seatCushion = "#305270";
const seatBack = "#243d54";
const dashTone = "#39484b";

const busSeatXs = [1.20, .54, -.12, -.78, -1.44];
const tramSeatXs = [1.18, .56, -.56, -1.18];
const sbahnSeatXs = [1.95, 1.30, .65, 0, -.65, -1.30, -1.95];

function interiorSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - .07, z, .24, .07, width, seatCushion);
  m.box(x - .11, y - .02, z, .055, .24, width, seatBack);
}

/** Berlin BVG double-decker bus (Enviro500): traffic yellow body, dual charcoal glass decks and white roof cap. */
export function doubleDeckerBus(m: MeshSink): void {
  const length = 4.24, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .16, .24, width - .12, tyres);
  m.box(0, .28, 0, length, .38, width, BVG_YELLOW);
  m.box(0, .64, 0, length - .06, .34, width - .03, BVG_DARK);
  m.box(0, .97, 0, length, .20, width, BVG_YELLOW);
  m.box(0, 1.16, 0, length - .06, .38, width - .03, BVG_DARK);
  m.box(0, 1.54, 0, length + .02, .12, width + .02, BVG_YELLOW);
  m.box(0, 1.66, 0, length - .08, .06, width - .08, BVG_ROOF);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .004);
    for (let x = -half + .18; x < half - .12; x += .68) {
      m.box(x, .64, z, .055, .34, .025, BVG_DARK);
      m.box(x, 1.16, z, .055, .38, .025, BVG_DARK);
    }
    for (const axle of [-.68, .44, .74]) wheel(m, axle * half, .205, side * (width / 2 - .055), .205, .125);
    m.box(half + .022, .42, side * .38, .042, .08, .18, illuminated("#fff0b0"));
  }
  m.box(half + .004, 1.00, 0, .04, .12, width * .62, illuminated("#ffe078"));
}

/** Open-cabin BVG double-decker bus showing seated riders on the upper and lower decks. */
export function openDoubleDeckerBus(m: MeshSink): void {
  const length = 4.24, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .16, .24, width - .12, tyres);
  m.box(0, .28, 0, length, .18, width, BVG_YELLOW);
  m.box(0, .44, 0, length - .14, .03, width - .12, cabinFloor);
  m.box(0, .97, 0, length - .12, .04, width - .10, cabinFloor);
  m.box(half - .06, .44, 0, .12, .26, width, BVG_YELLOW);
  m.box(-half + .06, .44, 0, .12, .26, width, BVG_YELLOW);
  m.box(half - .22, .46, 0, .26, .24, width - .14, dashTone);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .004);
    m.box(0, .44, side * (width / 2 - .04), length, .22, .08, BVG_YELLOW);
    m.box(0, .97, side * (width / 2 - .04), length, .20, .08, BVG_YELLOW);
    m.box(0, 1.54, side * (width / 2 - .04), length + .02, .11, .08, BVG_YELLOW);
    for (let x = -half + .18; x < half - .12; x += .68) {
      m.box(x, .64, z, .055, .34, .025, BVG_DARK);
      m.box(x, 1.16, z, .055, .38, .025, BVG_DARK);
    }
    for (const axle of [-.68, .44, .74]) wheel(m, axle * half, .205, side * (width / 2 - .055), .205, .125);
    m.box(half + .022, .42, side * .38, .042, .08, .18, illuminated("#fff0b0"));
  }
  m.box(half - .04, 1.54, 0, .12, .11, width + .02, BVG_YELLOW);
  m.box(-half + .04, 1.54, 0, .12, .11, width + .02, BVG_YELLOW);
  m.box(half + .004, 1.00, 0, .04, .12, width * .62, illuminated("#ffe078"));
  for (const x of busSeatXs) for (const z of [-.25, .25]) interiorSeat(m, x, 1.10, z, .26);
}

/** Translucent glazing and roof cap over openDoubleDeckerBus. */
export function doubleDeckerBusCanopy(m: MeshSink): void {
  const length = 4.24, width = 1.12;
  for (const side of [-1, 1]) {
    m.box(0, .65, side * (width / 2 - .02), length - .14, .32, .025, glass);
    m.box(0, 1.18, side * (width / 2 - .02), length - .14, .36, .025, glass);
  }
  m.box(0, 1.62, 0, length - .16, .04, width - .14, BVG_ROOF);
}

/** Berlin BVG Flexity articulated low-floor tram: traffic yellow body, charcoal window band and white roof. */
export function yellowTram(m: MeshSink): void {
  const half = 2.04, width = .94, roof = 1.14, cab = .20;
  profile(m, [[-half, .28], [-half, .56], [-half + cab, roof], [half - cab, roof],
    [half, .56], [half, .28]], width, BVG_YELLOW, [BVG_YELLOW, BVG_DARK, BVG_ROOF, BVG_DARK, BVG_YELLOW, BVG_DARK]);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, .32, z, 2 * half - .04, .18, .018, BVG_YELLOW);
    m.box(0, .54, z, 2 * (half - cab) + .04, roof - .64, .016, BVG_DARK);
    for (let x = -half + cab + .16; x < half - cab; x += .56)
      m.box(x, .54, z + side * .01, .048, roof - .64, .02, BVG_DARK);
    for (const end of [-1, 1]) {
      m.box(end * (half - .032), .40, side * .32, .036, .085, .15, illuminated("#fff0b0"));
      for (const axle of [-.15, .15]) wheel(m, end * (half - cab - .34) + axle, .165, side * .34, .16, .09);
    }
  }
  m.box(0, .14, 0, 2 * half - .62, .18, width - .16, tyres);
  m.box(0, roof, 0, 2 * (half - cab) - .14, .06, width * .86, BVG_ROOF);
  for (const joint of [-.66, .66]) m.box(joint, .30, 0, .12, .84, width + .04, "#30343a");
  const elbow: Pair[] = [[-.24, roof + .04], [.02, roof + .21], [.25, roof + .11], [.015, roof + .165]];
  profile(m, elbow, .052, "#394046");
  m.box(.02, roof + .205, 0, .14, .032, .52, chrome);
}

/** Open-cabin BVG Flexity yellow tram showing seated riders inside. */
export function openYellowTram(m: MeshSink): void {
  const half = 2.04, width = .94, roof = 1.14, cab = .20, floorY = .42;
  m.box(0, .14, 0, 2 * half - .62, .18, width - .16, tyres);
  m.box(0, .28, 0, 2 * half - .10, floorY - .26, width - .06, BVG_YELLOW);
  m.box(0, floorY, 0, 2 * (half - cab) - .06, .03, width - .12, cabinFloor);
  for (const end of [-1, 1]) {
    const x0 = end * (half - cab), x1 = end * half;
    const pts: Pair[] = end > 0
      ? [[x0, .28], [x0, roof], [x1, .56], [x1, .28]]
      : [[x1, .28], [x1, .56], [x0, roof], [x0, .28]];
    profile(m, pts, width, BVG_YELLOW, [BVG_YELLOW, BVG_DARK, BVG_YELLOW, BVG_DARK]);
  }
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, floorY, side * (width / 2 - .035), 2 * (half - cab), .20, .07, BVG_YELLOW);
    m.box(0, roof - .08, side * (width / 2 - .038), 2 * (half - cab) + .02, .08, .076, BVG_YELLOW);
    for (let x = -half + cab + .16; x < half - cab; x += .56)
      m.box(x, .54, z + side * .01, .048, roof - .64, .02, BVG_DARK);
    for (const end of [-1, 1]) {
      m.box(end * (half - .032), .40, side * .32, .036, .085, .15, illuminated("#fff0b0"));
      for (const axle of [-.15, .15]) wheel(m, end * (half - cab - .34) + axle, .165, side * .34, .16, .09);
    }
  }
  for (const joint of [-.66, .66]) {
    for (const side of [-1, 1]) m.box(joint, .54, side * (width / 2), .12, .56, .05, "#30343a");
    m.box(joint, roof - .04, 0, .12, .06, width + .04, "#30343a");
  }
  const elbow: Pair[] = [[-.24, roof + .04], [.02, roof + .21], [.25, roof + .11], [.015, roof + .165]];
  profile(m, elbow, .052, "#394046");
  m.box(.02, roof + .205, 0, .14, .032, .52, chrome);
  for (const x of tramSeatXs) for (const z of [-.21, .21]) interiorSeat(m, x, .52, z, .24);
}

/** Translucent glazing and white roof cap over openYellowTram. */
export function yellowTramCanopy(m: MeshSink): void {
  const half = 2.04, width = .94, roof = 1.14, cab = .20, span = 2 * (half - cab) - .06;
  for (const side of [-1, 1]) m.box(0, .58, side * (width / 2 - .015), span, roof - .68, .02, glass);
  m.box(0, roof - .01, 0, span, .05, width - .14, BVG_ROOF);
}

/** S-Bahn Berlin BR 481 railcar: ochre upper body, ruby-red lower band & doors, dark cab mask. */
export function sbahnCar(m: MeshSink): void {
  const half = 3.1, width = 1.04, roof = 1.38, cab = .36;
  m.box(0, .15, 0, 2 * half - .55, .20, width - .16, tyres);
  profile(m, [[-half, .28], [-half, .62], [-half + cab, roof], [half - cab, roof],
    [half, .62], [half, .28]], width, SBAHN_OCHRE, [SBAHN_RED, SBAHN_MASK, SBAHN_ROOF, SBAHN_MASK, SBAHN_RED, SBAHN_MASK]);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, .30, z, 2 * half - .04, .36, .02, SBAHN_RED);
    m.box(0, .68, z, 2 * (half - cab) + .04, roof - .84, .016, SBAHN_MASK);
    for (let x = -half + cab + .22; x < half - cab; x += .68)
      m.box(x, .68, z + side * .01, .055, roof - .82, .02, SBAHN_OCHRE);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .62), .30, z + side * .018, .36, .88, .022, SBAHN_RED);
      m.box(end * (half - .032), .44, side * .35, .038, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.18, .18]) wheel(m, end * (half - cab - .45) + axle, .165, side * .36, .16, .09);
    }
  }
  m.box(0, roof, 0, 2 * (half - cab) - .12, .06, width * .84, SBAHN_ROOF);
}

/** Open-cabin S-Bahn Berlin BR 481 railcar with iconic ochre/red livery and visible seated riders. */
export function openSBahnCar(m: MeshSink): void {
  const half = 3.1, width = 1.04, roof = 1.38, cab = .36, floorY = .48;
  m.box(0, .15, 0, 2 * half - .55, .20, width - .16, tyres);
  m.box(0, .28, 0, 2 * half - .08, floorY - .26, width - .06, SBAHN_RED);
  m.box(0, floorY, 0, 2 * (half - cab) - .06, .03, width - .12, cabinFloor);
  for (const end of [-1, 1]) {
    const x0 = end * (half - cab), x1 = end * half;
    const pts: Pair[] = end > 0
      ? [[x0, .28], [x0, roof], [x1, .62], [x1, .28]]
      : [[x1, .28], [x1, .62], [x0, roof], [x0, .28]];
    profile(m, pts, width, SBAHN_OCHRE, [SBAHN_RED, SBAHN_MASK, SBAHN_RED, SBAHN_MASK]);
  }
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, floorY, side * (width / 2 - .038), 2 * (half - cab), .20, .07, SBAHN_RED);
    m.box(0, roof - .10, side * (width / 2 - .04), 2 * (half - cab) + .04, .10, .08, SBAHN_OCHRE);
    for (let x = -half + cab + .22; x < half - cab; x += .68)
      m.box(x, .68, z + side * .01, .055, roof - .82, .02, SBAHN_OCHRE);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .62), .30, z + side * .018, .36, .34, .022, SBAHN_RED);
      m.box(end * (half - .032), .44, side * .35, .038, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.18, .18]) wheel(m, end * (half - cab - .45) + axle, .165, side * .36, .16, .09);
    }
  }
  for (const x of sbahnSeatXs) for (const z of [-.24, .24]) interiorSeat(m, x, .60, z, .26);
}

/** Translucent glazing and grey roof canopy drawn over riders inside openSBahnCar. */
export function sBahnCanopy(m: MeshSink): void {
  const half = 3.1, width = 1.04, roof = 1.38, cab = .36, span = 2 * (half - cab) - .06;
  for (const side of [-1, 1]) m.box(0, .68, side * (width / 2 - .015), span, roof - .80, .02, glass);
  m.box(0, roof - .01, 0, span, .05, width - .14, SBAHN_ROOF);
}
