// The looks of the personal transport package's vehicles: a black Dutch upright bike, a racing bike, an e-bike,
// a front-box cargo bike, a moped and a shared e-moped. Local +X is the direction of travel, in model metres;
// each draws its rider through `rider` at the saddle (the support surface `personalSaddles` gives).
import type { MeshSink } from "./city-mesh.ts";
import { illuminated } from "./city-mesh.ts";
import { chrome, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";

export type PersonalModel = "omafiets" | "racer-bike" | "e-bike" | "cargo-bike" | "moped" | "e-moped";
type Draw = (m: MeshSink) => void;

// Where each rider sits: [x, support height].
export const personalSaddles: Readonly<Record<PersonalModel, Pair>> = {
  omafiets: [-.2, .74], "racer-bike": [-.14, .78], "e-bike": [-.13, .67], "cargo-bike": [-.24, .72], moped: [-.22, .7], "e-moped": [-.2, .68],
};

function lamp(m: MeshSink, x: number, y: number): void {
  m.box(x, y, 0, .06, .06, .08, illuminated("#fff2ba"));
}

const omafiets: Draw = (m) => {
  const frame = "#1b1e21";
  for (const x of [-.6, .62]) wheel(m, x, .335, 0, .33, .09, true);
  profile(m, [[-.6, .34], [-.22, .66], [-.12, .62], [-.5, .3]], .09, frame);
  profile(m, [[-.16, .64], [.02, .3], [.1, .32], [-.08, .66]], .09, frame);
  profile(m, [[.02, .3], [.5, .8], [.56, .78], [.1, .32]], .09, frame);
  profile(m, [[.46, .98], [.64, .33], [.58, .31], [.4, .96]], .09, frame);
  m.box(.36, .98, 0, .16, .05, .54, chrome);
  m.box(-.62, .62, 0, .4, .05, .2, frame);
  m.box(-.3, .36, .07, .5, .12, .04, frame);
  lamp(m, .58, .74);
  m.box(-.2, .7, 0, .28, .07, .2, "#3a2a20");
};

const racerBike: Draw = (m) => {
  const frame = "#c8372d";
  for (const x of [-.55, .57]) wheel(m, x, .33, 0, .33, .05, true);
  profile(m, [[-.55, .33], [-.14, .74], [-.08, .72], [-.47, .31]], .06, frame);
  profile(m, [[-.1, .73], [.48, .76], [.48, .7], [-.08, .67]], .06, frame);
  profile(m, [[-.12, .72], [.0, .33], [.06, .35], [-.06, .72]], .06, frame);
  profile(m, [[.0, .33], [.46, .72], [.5, .68], [.06, .31]], .06, frame);
  profile(m, [[.5, .76], [.57, .33], [.53, .32], [.46, .75]], .06, "#e8e2dc");
  m.box(.52, .78, 0, .08, .05, .42, "#22262a");
  for (const z of [-.19, .19]) m.box(.58, .7, z, .05, .14, .04, "#22262a");
  m.box(-.14, .78, 0, .26, .04, .12, "#22262a");
};

const eBike: Draw = (m) => {
  const frame = "#7f8c93";
  for (const x of [-.54, .56]) wheel(m, x, .304, 0, .30, .1, true);
  profile(m, [[-.55, .3], [-.13, .62], [.05, .31], [-.47, .3]], .1, frame);
  profile(m, [[-.07, .33], [.41, .65], [.48, .68], [.025, .29]], .1, frame);
  profile(m, [[.4, .8], [.58, .29], [.53, .26], [.34, .79]], .092, frame);
  m.box(.2, .47, 0, .34, .1, .12, "#2b2f33");
  m.box(-.54, .3, 0, .14, .14, .14, "#3b4045");
  m.box(.37, .755, 0, .1, .065, .46, chrome);
  lamp(m, .48, .69);
  m.box(-.13, .67, 0, .3, .06, .2, "#2b2f33");
  m.box(-.55, .6, 0, .34, .05, .18, "#3b4045");
};

const cargoBike: Draw = (m) => {
  const frame = "#2f4a3f", box = "#8a5a35";
  wheel(m, -.62, .3, 0, .3, .1, true);
  wheel(m, 1.08, .25, 0, .25, .1, true);
  profile(m, [[-.62, .3], [-.24, .66], [-.16, .64], [-.52, .28]], .1, frame);
  profile(m, [[-.2, .65], [.1, .3], [1.08, .25], [1.08, .3], [.12, .36], [-.14, .66]], .1, frame);
  profile(m, [[.12, .86], [.18, .36], [.12, .34], [.06, .84]], .09, frame);
  m.box(.12, .88, 0, .12, .05, .56, chrome);
  m.box(.64, .52, 0, .72, .08, .62, box);
  for (const z of [-.3, .3]) m.box(.64, .64, z, .72, .26, .04, box);
  for (const x of [.27, 1.0]) m.box(x, .64, 0, .04, .26, .62, box);
  lamp(m, 1.02, .82);
  m.box(-.24, .72, 0, .28, .06, .2, "#2a2320");
};

function scooterBody(m: MeshSink, paint: string, panel: string, boxy: boolean): void {
  for (const x of [-.55, .6]) wheel(m, x, .22, 0, .22, .13, false, false, true);
  m.box(.05, .26, 0, .62, .06, .36, tyres);
  if (boxy) m.box(-.3, .46, 0, .62, .34, .44, paint);
  else profile(m, [[-.66, .3], [-.62, .58], [-.4, .66], [.0, .62], [.04, .32]], .44, paint);
  profile(m, [[.3, .26], [.5, .26], [.56, .86], [.44, .9]], .4, boxy ? panel : paint);
  m.box(.48, .95, 0, .08, .06, .56, chrome);
  lamp(m, .58, .78);
  m.box(-.22, .68, 0, .5, .05, .3, "#232628");
  if (boxy) m.box(-.62, .68, 0, .2, .22, .34, panel);
}

const moped: Draw = (m) => scooterBody(m, "#9fc5b8", "#e9e2d3", false);
const eMoped: Draw = (m) => scooterBody(m, "#3aa36a", "#f1f3ef", true);

const draws: Readonly<Record<PersonalModel, Draw>> = {
  omafiets, "racer-bike": racerBike, "e-bike": eBike, "cargo-bike": cargoBike, moped, "e-moped": eMoped,
};

/** A builder per look that draws the vehicle and, unless it stands parked or bare, its rider through `rider`. */
export function personalModels<S>(rider: (m: MeshSink, style: S, x: number, y: number) => void): Record<PersonalModel, (m: MeshSink, style: S) => void> {
  const look = (id: PersonalModel) => (m: MeshSink, style: S): void => {
    const [x, surface] = personalSaddles[id];
    draws[id](m);
    rider(m, style, x + .03, surface - .178);
  };
  return {
    omafiets: look("omafiets"), "racer-bike": look("racer-bike"), "e-bike": look("e-bike"),
    "cargo-bike": look("cargo-bike"), moped: look("moped"), "e-moped": look("e-moped"),
  };
}
