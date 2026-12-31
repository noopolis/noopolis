// Generic procedural fallback vehicle meshes (railcar, bicycle, cart, small grid-world bus).
import type { RobotHardware } from "../layout/index.ts";
import { illuminated, selfLit, type MeshSink } from "./city-mesh.ts";
import { robot } from "./robot-stand-in.ts";
import { chrome, cream, glass, horse, plank, profile, timber, tyres, wheel, type Pair } from "./vehicle-parts.ts";

export interface GenericVehicleStyle {
  readonly mode: string;
  readonly hardware: RobotHardware;
  readonly enamel: string;
  readonly parked: boolean | undefined;
  readonly bare: boolean;
}

export function railcar(m: MeshSink, { mode }: Pick<GenericVehicleStyle, "mode">): void {
  const train = mode === "train", half = train ? 2.96 : 2.02, width = train ? 1 : .92;
  const roof = train ? 1.43 : 1.13, cab = train ? .62 : .23;
  const body = train ? "#d8dbd0" : "#d88a53", band = train ? "#507898" : "#933f3d";
  // A regional driving cab tapers towards the headlamps. The streetcar has
  // blunt ends, an articulated centre and an exposed diamond pantograph.
  profile(m, [[-half,.32], [-half,.59], [-half+cab,roof], [half-cab,roof],
    [half,.59], [half,.32]], width, body, [body,glass,body,glass,body,band]);
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, .4, z, 2 * half - .05, .135, .018, band);
    m.box(0, .64, z, 2 * (half - cab) + .06, roof - .79, .016, glass);
    for (let x = -half + cab + .14; x < half - cab; x += train ? .68 : .57)
      m.box(x, .63, z + side * .012, .055, roof - .76, .021, body);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .34), .32, z + side * .02, .30, .88, .023, band);
      m.box(end * (half - cab - .34), .68, z + side * .034, .19, .39, .018, glass);
      m.box(end * (half - .035), .42, side * .34, .038, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.15, .15]) wheel(m, end * (half - cab - .32) + axle, .173, side * .342, .17, .093);
    }
  }
  m.box(0,.16,0,2 * half - .67,.21,width - .16,tyres);
  if (train) {
    m.box(0,roof,0,2 * (half - cab) - .22,.075,width * .77,"#8599a2");
    for (const x of [-1.16, 1.16]) m.box(x,roof+.07,0,.61,.036,.56,"#9aacae");
  } else {
    m.box(0,.35,0,.17,.81,width + .055,"#635d58");
    const elbow: Pair[] = [[-.25,roof+.02],[.02,roof+.205],[.26,roof+.105],[.015,roof+.16]];
    profile(m, elbow, .056, "#425752");
    m.box(.02,roof+.20,0,.14,.035,.53,chrome);
  }
}

export function cycle(m: MeshSink, style: GenericVehicleStyle): void {
  for (const x of [-.54, .56]) wheel(m, x, .304, 0, .30, .10, true);
  profile(m, [[-.55, .30], [-.13, .61], [.05, .31], [-.47, .30]], .095, style.enamel);
  profile(m, [[-.07, .33], [.41, .65], [.48, .68], [.025, .29]], .09, style.enamel);
  profile(m, [[.40, .80], [.58, .29], [.53, .26], [.34, .79]], .092, "#4d645e");
  m.box(.37, .755, 0, .10, .065, .46, chrome);
  m.box(.48, .69, 0, .06, .06, .08, illuminated("#fff2ba"));
  m.box(-.15, .605, 0, .30, .06, .20, "#6b5340");
  m.box(-.54, .61, 0, .32, .045, .16, "#4d645e");
  m.box(-.70, .61, 0, .04, .055, .08, selfLit("#d9473a"));
  if (!style.parked && !style.bare) robot(m, style, -.1, .48, true);
}

export function cart(m: MeshSink, style: GenericVehicleStyle): void {
  horse(m, .78);
  for (const side of [-1, 1]) {
    wheel(m, -.62, .363, side * .455, .355, .109, true, true);
    m.box(.09, .63, side * .28, 1.61, .07, .065, timber);
  }
  m.box(-.68, .49, 0, 1.37, .13, .85, plank);
  for (const side of [-1, 1]) m.box(-.76, .62, side * .39, 1.22, .32, .085, "#bea078");
  if (!style.parked && !style.bare) robot(m, style, -.36, .60, true);
}

// The grid worlds' small bus, whose bus bays are sized for it; a city that styles its buses draws them full size.
export function smallBus(m: MeshSink): void {
  const length = 4.18, width = 1.12, half = length / 2, body = "#518f91";
  m.box(0, .13, 0, length - .16, .3, width - .12, tyres);
  m.box(0, .28, 0, length, .44, width, body);
  m.box(0, .69, 0, length - .07, .53, width - .035, glass);
  m.box(0, 1.19, 0, length + .04, .13, width + .04, cream);
  for (const side of [-1, 1]) {
    const z = side * width / 2;
    m.box(0, .58, z, length, .09, .025, cream);
    for (let x = -half + .14; x < half - .1; x += .68)
      m.box(x, .67, z, .065, .52, .033, cream);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .216, side * (width / 2 - .055), .214, .13);
    m.box(half + .023, .43, side * .38, .045, .085, .18, illuminated("#fff0b0"));
  }
  m.box(half + .002, 1.02, 0, .042, .12, width * .58, illuminated("#eabe73"));
  m.box(-.59, 1.31, 0, .9, .1, .75, "#adc2b8");
}
