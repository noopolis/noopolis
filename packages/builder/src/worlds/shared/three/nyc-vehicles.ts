// New York low-floor city bus in the 2020s dark-blue, light-blue and yellow-wave livery (no logos or brand text),
// with open-cabin and canopy variants for Default and Pixel looks.
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { glass, tyres, wheel } from "./vehicle-parts.ts";

const NYC_DARK_BLUE = "#13347c";
const NYC_NOSE_BLUE = "#1944a2";
const NYC_LIGHT_BLUE = "#2d93db";
const NYC_YELLOW = "#e8b824";
const NYC_DARK = "#151d23";
const NYC_ROOF = "#163a8c";

const cabinFloor = "#2c393c";
const seatCushion = "#2a5680";
const seatBack = "#1f4264";
const dashTone = "#30363c";
const busSeatXs = [1.20, .54, -.12, -.78, -1.44];

function interiorSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - .07, z, .24, .07, width, seatCushion);
  m.box(x - .11, y - .02, z, .055, .24, width, seatBack);
}

/** New York city bus: dark blue body, light-blue and yellow side waves, dark windscreen, yellow rear. */
export function nycBus(m: MeshSink): void {
  const length = 4.18, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .14, .28, width - .12, tyres);
  m.box(0, .28, 0, length, .26, width, NYC_DARK_BLUE);
  m.box(half - .16, .28, 0, .32, .26, width, NYC_NOSE_BLUE);
  m.box(-half + .04, .28, 0, .08, .88, width, NYC_YELLOW);
  m.box(0, .54, 0, length - .06, .14, width + .01, NYC_LIGHT_BLUE);
  m.box(0, .68, 0, length - .06, .50, width - .03, NYC_DARK);
  m.box(0, 1.18, 0, length + .02, .13, width + .02, NYC_DARK_BLUE);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .004);
    m.box(-.10, .51, z, length - .45, .055, .022, NYC_YELLOW);
    m.box(.35, 1.17, z, length * .62, .055, .022, NYC_LIGHT_BLUE);
    for (let x = -half + .20; x < half - .14; x += .68) m.box(x, .68, z, .052, .48, .026, NYC_DARK);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .214, side * (width / 2 - .055), .212, .13);
    m.box(half + .022, .41, side * .38, .042, .085, .18, illuminated("#fff0b0"));
    m.box(-half - .015, .48, side * .38, .032, .14, .10, "#c83232");
  }
  m.box(half + .004, 1.05, 0, .042, .12, width * .74, illuminated("#ffca66"));
  m.box(-half - .012, 1.04, 0, .032, .11, width * .34, illuminated("#ffca66"));
  m.box(-.12, 1.30, 0, 2.8, .10, .86, NYC_ROOF);
}

/** Open-cabin New York city bus showing seated riders inside. */
export function openNycBus(m: MeshSink): void {
  const length = 4.18, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .14, .28, width - .12, tyres);
  m.box(0, .28, 0, length, .18, width, NYC_DARK_BLUE);
  m.box(0, .44, 0, length - .14, .03, width - .12, cabinFloor);
  m.box(half - .06, .44, 0, .12, .26, width, NYC_NOSE_BLUE);
  m.box(-half + .05, .44, 0, .10, .74, width, NYC_YELLOW);
  m.box(half - .22, .46, 0, .26, .24, width - .14, dashTone);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .004);
    m.box(0, .44, side * (width / 2 - .04), length, .24, .08, NYC_LIGHT_BLUE);
    m.box(-.10, .51, z, length - .45, .055, .022, NYC_YELLOW);
    for (let x = -half + .20; x < half - .14; x += .68) m.box(x, .68, z, .052, .48, .026, NYC_DARK);
    m.box(0, 1.18, side * (width / 2 - .04), length + .02, .11, .09, NYC_DARK_BLUE);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .214, side * (width / 2 - .055), .212, .13);
    m.box(half + .022, .41, side * .38, .042, .085, .18, illuminated("#fff0b0"));
    m.box(-half - .015, .48, side * .38, .032, .14, .10, "#c83232");
  }
  m.box(half - .04, 1.18, 0, .14, .11, width + .02, NYC_DARK_BLUE);
  m.box(-half + .04, 1.18, 0, .14, .11, width + .02, NYC_DARK_BLUE);
  m.box(half + .004, 1.05, 0, .042, .12, width * .74, illuminated("#ffca66"));
  m.box(-half - .012, 1.04, 0, .032, .11, width * .34, illuminated("#ffca66"));
  for (const x of busSeatXs) for (const z of [-.25, .25]) interiorSeat(m, x, .56, z, .28);
}

/** Translucent glazing and streamlined dark-blue roof canopy over openNycBus. */
export function nycBusCanopy(m: MeshSink): void {
  const length = 4.18, width = 1.12;
  for (const side of [-1, 1]) m.box(0, .69, side * (width / 2 - .02), length - .14, .48, .025, glass);
  m.box(0, 1.23, 0, length - .18, .04, width - .16, NYC_DARK_BLUE);
  m.box(-.12, 1.28, 0, 2.8, .08, .84, NYC_ROOF);
}
