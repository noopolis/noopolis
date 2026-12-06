// Florence transit vehicles: Autolinee Toscane urban Mercedes-Benz Citaro bus, compact electric
// Linee C minibus (Rampini Ale EL class) and GEST AnsaldoBreda Sirio tram.
// Local +X is the direction of travel, +Y up; every dimension is in the city's model metres.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { chrome, glass, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";

const busSeatXs = [1.20, .54, -.12, -.78, -1.44];
const minibusSeatXs = [.68, .08, -.52];
const tramSeatXs = [1.18, .56, -.56, -1.18];

const cabinFloor = "#2c393c";
const seatCushion = "#7f6348";
const seatBack = "#674f39";
const dashTone = "#39484b";
const darkGlass = "#1a2229";

const busWhite = "#c8c8ca";
const busCobalt = "#2f5fd1";
const busTeal = "#007a78";
const busPod = "#d4d7da";

const sirioSilver = "#b8adaa";
const sirioRed = "#cc363d";
const sirioBellows = "#434144";
const sirioRib = "#2d2b2e";
const sirioRoofPod = "#8f8987";

const busLength = 4.18;
const busWidth = 1.12;
const busHalf = busLength / 2;

const minibusLength = 2.68;
const minibusWidth = .90;
const minibusHalf = minibusLength / 2;

const tramHalf = 2.02;
const tramWidth = .92;
const tramRoof = 1.13;
const tramCab = .26;
const tramFloorY = .42;

function interiorSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - .07, z, .24, .07, width, seatCushion);
  m.box(x - .11, y - .02, z, .055, .24, width, seatBack);
}

function busRunningGear(m: MeshSink): void {
  m.box(0, .13, 0, busLength - .16, .30, busWidth - .12, tyres);
  for (const side of [-1, 1]) {
    for (const axle of [-1, 1]) wheel(m, axle * busHalf * .65, .216, side * (busWidth / 2 - .055), .214, .13);
    m.box(busHalf + .023, .43, side * .38, .045, .085, .18, illuminated("#fff0b0"));
    m.box(-busHalf - .015, .44, side * .38, .032, .11, .12, "#c53838");
    // Thin Autolinee Toscane teal waist pinstripe and red giglio rear flank emblem.
    m.box(0, .63, side * (busWidth / 2 + .006), busLength - .22, .042, .016, busTeal);
    m.box(-busHalf + .42, .45, side * (busWidth / 2 + .007), .14, .14, .016, sirioRed);
  }
  m.box(busHalf + .002, 1.04, 0, .042, .11, busWidth * .58, illuminated("#eabe73"));
  m.box(-busHalf - .008, .50, 0, .016, .12, .12, sirioRed);
}

/** Closed Autolinee Toscane urban Florence Mercedes-Benz Citaro bus. */
export function atBus(m: MeshSink): void {
  m.box(0, .28, 0, busLength, .42, busWidth, busWhite);
  m.box(0, .69, 0, busLength - .06, .51, busWidth - .025, darkGlass);
  m.box(0, 1.19, 0, busLength + .04, .13, busWidth + .04, busCobalt);
  for (const side of [-1, 1]) {
    const z = side * (busWidth / 2 - .012);
    // Cobalt-blue A-pillars and slim rear corner pillars framing the flush dark glass band.
    m.box(busHalf - .055, .69, z, .11, .51, .065, busCobalt);
    m.box(-busHalf + .055, .69, z, .11, .51, .065, busWhite);
    for (let x = -busHalf + .62; x < busHalf - .4; x += .72) {
      m.box(x, .69, side * (busWidth / 2 - .004), .045, .51, .022, darkGlass);
    }
  }
  busRunningGear(m);
  m.box(-.45, 1.31, 0, 1.05, .09, .74, busPod);
}

/** Open-cabin Autolinee Toscane urban Florence bus matching the standard bus seat layout. */
export function openAtBus(m: MeshSink): void {
  m.box(0, .28, 0, busLength, .18, busWidth, busWhite);
  m.box(0, .44, 0, busLength - .14, .03, busWidth - .12, cabinFloor);
  m.box(busHalf - .06, .44, 0, .12, .26, busWidth, busWhite);
  m.box(-busHalf + .06, .44, 0, .12, .26, busWidth, busWhite);
  m.box(busHalf - .22, .46, 0, .26, .24, busWidth - .14, dashTone);
  for (const side of [-1, 1]) {
    m.box(0, .44, side * (busWidth / 2 - .04), busLength, .26, .08, busWhite);
    // Cobalt-blue A-pillars, rear pillars and slim dark window mullions.
    m.box(busHalf - .055, .69, side * (busWidth / 2 - .03), .11, .51, .07, busCobalt);
    m.box(-busHalf + .055, .69, side * (busWidth / 2 - .03), .11, .51, .07, busWhite);
    for (let x = -busHalf + .62; x < busHalf - .4; x += .72) {
      m.box(x, .69, side * (busWidth / 2 - .01), .042, .51, .028, darkGlass);
    }
    m.box(0, 1.19, side * (busWidth / 2 - .04), busLength + .04, .11, .09, busCobalt);
  }
  m.box(busHalf - .04, 1.19, 0, .14, .11, busWidth + .04, busCobalt);
  m.box(-busHalf + .04, 1.19, 0, .14, .11, busWidth + .04, busCobalt);
  busRunningGear(m);
  for (const x of busSeatXs) for (const z of [-.25, .25]) interiorSeat(m, x, .56, z, .28);
}

/** Translucent glazing and roof canopy drawn over riders inside openAtBus. */
export function atBusCanopy(m: MeshSink): void {
  for (const side of [-1, 1]) {
    m.box(0, .70, side * (busWidth / 2 - .02), busLength - .14, .49, .025, glass);
  }
  m.box(busHalf - .02, .70, 0, .025, .49, busWidth - .14, glass);
  m.box(-busHalf + .02, .70, 0, .025, .49, busWidth - .14, glass);
  m.box(0, 1.24, 0, busLength - .18, .04, busWidth - .16, busCobalt);
  m.box(-.45, 1.28, 0, 1.05, .09, .72, busPod);
}

function minibusRunningGear(m: MeshSink): void {
  m.box(0, .12, 0, minibusLength - .14, .26, minibusWidth - .10, tyres);
  for (const side of [-1, 1]) {
    for (const axle of [-1, 1]) wheel(m, axle * minibusHalf * .62, .185, side * (minibusWidth / 2 - .05), .182, .11);
    m.box(minibusHalf + .02, .38, side * .29, .04, .075, .14, illuminated("#fff0b0"));
    m.box(-minibusHalf - .015, .39, side * .29, .03, .095, .10, "#c53838");
    m.box(0, .56, side * (minibusWidth / 2 + .006), minibusLength - .16, .04, .015, busTeal);
    m.box(-minibusHalf + .32, .40, side * (minibusWidth / 2 + .007), .11, .11, .015, sirioRed);
  }
  m.box(minibusHalf + .002, .94, 0, .038, .095, minibusWidth * .56, illuminated("#eabe73"));
  m.box(-minibusHalf - .008, .44, 0, .015, .10, .10, sirioRed);
}

/** Closed Autolinee Toscane compact electric Linee C minibus for Florence's medieval ZTL streets. */
export function atMinibus(m: MeshSink): void {
  m.box(0, .24, 0, minibusLength, .36, minibusWidth, busWhite);
  m.box(0, .60, 0, minibusLength - .06, .46, minibusWidth - .025, darkGlass);
  m.box(0, 1.05, 0, minibusLength + .03, .11, minibusWidth + .03, busCobalt);
  for (const side of [-1, 1]) {
    const z = side * (minibusWidth / 2 - .012);
    m.box(minibusHalf - .05, .60, z, .095, .46, .055, busCobalt);
    m.box(-minibusHalf + .05, .60, z, .095, .46, .055, busWhite);
    for (let x = -minibusHalf + .56; x < minibusHalf - .38; x += .68) {
      m.box(x, .60, side * (minibusWidth / 2 - .004), .04, .46, .02, darkGlass);
    }
  }
  minibusRunningGear(m);
  m.box(-.16, 1.15, 0, .96, .085, .62, busTeal);
}

/** Open-cabin Autolinee Toscane electric Linee C minibus. */
export function openAtMinibus(m: MeshSink): void {
  m.box(0, .24, 0, minibusLength, .16, minibusWidth, busWhite);
  m.box(0, .39, 0, minibusLength - .12, .03, minibusWidth - .10, cabinFloor);
  m.box(minibusHalf - .055, .39, 0, .11, .22, minibusWidth, busWhite);
  m.box(-minibusHalf + .055, .39, 0, .11, .22, minibusWidth, busWhite);
  m.box(minibusHalf - .19, .41, 0, .22, .20, minibusWidth - .12, dashTone);
  for (const side of [-1, 1]) {
    m.box(0, .39, side * (minibusWidth / 2 - .035), minibusLength, .22, .07, busWhite);
    m.box(minibusHalf - .05, .60, side * (minibusWidth / 2 - .028), .095, .46, .06, busCobalt);
    m.box(-minibusHalf + .05, .60, side * (minibusWidth / 2 - .028), .095, .46, .06, busWhite);
    m.box(0, 1.05, side * (minibusWidth / 2 - .035), minibusLength + .03, .10, .075, busCobalt);
  }
  m.box(minibusHalf - .035, 1.05, 0, .12, .10, minibusWidth + .03, busCobalt);
  m.box(-minibusHalf + .035, 1.05, 0, .12, .10, minibusWidth + .03, busCobalt);
  minibusRunningGear(m);
  for (const x of minibusSeatXs) for (const z of [-.19, .19]) interiorSeat(m, x, .50, z, .22);
}

/** Translucent glazing and roof canopy drawn over riders inside openAtMinibus. */
export function atMinibusCanopy(m: MeshSink): void {
  for (const side of [-1, 1]) {
    m.box(0, .61, side * (minibusWidth / 2 - .018), minibusLength - .12, .44, .022, glass);
  }
  m.box(minibusHalf - .018, .61, 0, .022, .44, minibusWidth - .12, glass);
  m.box(-minibusHalf + .018, .61, 0, .022, .44, minibusWidth - .12, glass);
  m.box(0, 1.09, 0, minibusLength - .14, .04, minibusWidth - .14, busCobalt);
  m.box(-.16, 1.13, 0, .96, .085, .60, busTeal);
}

function sirioBellowsAndGear(m: MeshSink, open: boolean): void {
  m.box(0, .16, 0, 2 * tramHalf - .67, .21, tramWidth - .16, tyres);
  if (open) {
    m.box(0, .35, 0, .20, .28, tramWidth + .05, sirioBellows);
    for (const side of [-1, 1]) m.box(0, .63, side * (tramWidth / 2), .20, .50, .055, sirioBellows);
    m.box(0, tramRoof - .06, 0, .20, .08, tramWidth + .05, sirioBellows);
  } else {
    m.box(0, .35, 0, .20, .80, tramWidth + .05, sirioBellows);
  }
  for (const dx of [-.06, .06]) {
    if (open) {
      for (const side of [-1, 1]) m.box(dx, .35, side * (tramWidth / 2 + .02), .024, .76, .024, sirioRib);
    } else {
      m.box(dx, .35, 0, .024, .80, tramWidth + .06, sirioRib);
    }
  }
  // Diamond pantograph over the centre roof bridge.
  const elbow: Pair[] = [[-.25, tramRoof + .02], [.02, tramRoof + .205], [.26, tramRoof + .105], [.015, tramRoof + .16]];
  profile(m, elbow, .056, "#425752");
  m.box(.02, tramRoof + .20, 0, .14, .035, .53, chrome);
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      m.box(end * (tramHalf - .035), .41, side * .31, .04, .09, .14, illuminated("#fff0b0"));
      for (const axle of [-.15, .15]) wheel(m, end * (tramHalf - tramCab - .32) + axle, .173, side * .342, .17, .093);
    }
    m.box(end * (tramHalf - .02), .97, 0, .04, .08, tramWidth * .5, illuminated("#f2c778"));
  }
  for (const axle of [-.14, .14]) for (const side of [-1, 1]) wheel(m, axle, .173, side * .342, .17, .093);
}

/** Closed GEST AnsaldoBreda Sirio bi-directional articulated tram for Florence. */
export function sirioTram(m: MeshSink): void {
  profile(m, [[-tramHalf, .32], [-tramHalf, .58], [-tramHalf + tramCab, tramRoof], [tramHalf - tramCab, tramRoof],
    [tramHalf, .58], [tramHalf, .32]], tramWidth, sirioSilver, [sirioSilver, darkGlass, sirioSilver, darkGlass, sirioSilver, tyres]);
  for (const end of [-1, 1]) {
    const x0 = end * (tramHalf - tramCab), x1 = end * tramHalf;
    const pts: Pair[] = end > 0
      ? [[x0, .32], [x0, .58], [x1, .58], [x1, .32]]
      : [[x1, .32], [x1, .58], [x0, .58], [x0, .32]];
    profile(m, pts, tramWidth + .012, sirioRed);
    m.box(x0 + end * .02, tramRoof - .08, 0, .08, .08, tramWidth + .012, sirioRed);
  }
  for (const side of [-1, 1]) {
    const z = side * (tramWidth / 2 + .008);
    // Bold Florentine crimson cant-rail stripe and continuous dark window band.
    m.box(0, tramRoof - .09, z, 2 * (tramHalf - tramCab) + .04, .09, .02, sirioRed);
    m.box(0, .60, z, 2 * (tramHalf - tramCab) + .04, tramRoof - .70, .018, darkGlass);
    for (let x = -tramHalf + tramCab + .2; x < tramHalf - tramCab - .1; x += .62) {
      if (Math.abs(x) > .16) m.box(x, .60, z + side * .006, .042, tramRoof - .70, .016, sirioSilver);
    }
    for (const end of [-1, 1]) {
      m.box(end * 1.48, .34, z + side * .014, .26, .68, .022, sirioSilver);
      m.box(end * 1.48, .58, z + side * .022, .18, .40, .018, darkGlass);
    }
  }
  for (const x of [-.85, .85]) m.box(x, tramRoof, 0, .72, .055, tramWidth * .62, sirioRoofPod);
  sirioBellowsAndGear(m, false);
}

/** Open-cabin GEST AnsaldoBreda Sirio articulated tram matching the standard tram seat layout. */
export function openSirioTram(m: MeshSink): void {
  m.box(0, .32, 0, 2 * tramHalf - .10, tramFloorY - .30, tramWidth - .06, sirioSilver);
  m.box(0, tramFloorY, 0, 2 * (tramHalf - tramCab) - .06, .03, tramWidth - .12, cabinFloor);
  for (const end of [-1, 1]) {
    const x0 = end * (tramHalf - tramCab), x1 = end * tramHalf;
    const pts: Pair[] = end > 0
      ? [[x0, .32], [x0, tramRoof], [x1, .58], [x1, .32]]
      : [[x1, .32], [x1, .58], [x0, tramRoof], [x0, .32]];
    const edges = end > 0
      ? [sirioSilver, darkGlass, sirioRed, tyres]
      : [sirioRed, darkGlass, sirioSilver, tyres];
    profile(m, pts, tramWidth, sirioSilver, edges);
    const apron: Pair[] = end > 0
      ? [[x0, .32], [x0, .58], [x1, .58], [x1, .32]]
      : [[x1, .32], [x1, .58], [x0, .58], [x0, .32]];
    profile(m, apron, tramWidth + .012, sirioRed);
    m.box(x0 + end * .02, tramRoof - .08, 0, .08, .08, tramWidth + .012, sirioRed);
  }
  for (const side of [-1, 1]) {
    const z = side * (tramWidth / 2 + .008);
    m.box(0, tramFloorY, side * (tramWidth / 2 - .035), 2 * (tramHalf - tramCab), .20, .07, sirioSilver);
    m.box(0, tramRoof - .09, side * (tramWidth / 2 - .038), 2 * (tramHalf - tramCab) + .02, .09, .076, sirioRed);
    for (let x = -tramHalf + tramCab + .2; x < tramHalf - tramCab - .1; x += .62) {
      if (Math.abs(x) > .16) m.box(x, .60, z + side * .006, .042, tramRoof - .70, .022, sirioSilver);
    }
    for (const end of [-1, 1]) {
      m.box(end * 1.48, .34, z + side * .014, .26, .28, .022, sirioSilver);
    }
  }
  sirioBellowsAndGear(m, true);
  for (const x of tramSeatXs) for (const z of [-.21, .21]) interiorSeat(m, x, .52, z, .24);
}

/** Translucent glazing and roof canopy drawn over riders inside openSirioTram. */
export function sirioTramCanopy(m: MeshSink): void {
  const span = 2 * (tramHalf - tramCab) - .06;
  for (const side of [-1, 1]) {
    m.box(0, .61, side * (tramWidth / 2 - .015), span, tramRoof - .71, .02, glass);
  }
  m.box(0, tramRoof - .02, 0, span, .04, tramWidth - .14, sirioSilver);
  for (const x of [-.85, .85]) m.box(x, tramRoof + .02, 0, .72, .05, tramWidth * .58, sirioRoofPod);
}
