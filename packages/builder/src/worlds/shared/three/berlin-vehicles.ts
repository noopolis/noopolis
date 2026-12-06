// Berlin BVG street transit vehicles: the Enviro500 double-decker bus and the Flexity Berlin articulated tram,
// dressed in BVG traffic yellow (#efc319), charcoal window glazing (#1d2126) and white roof caps (#e4e7ea).
import { illuminated, type MeshSink } from "./city-mesh.ts";
import { chrome, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";

const BVG_YELLOW = "#efc319";
const BVG_DARK = "#1d2126";
const BVG_ROOF = "#e4e7ea";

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
