// Open-cabin vehicle meshes, translucent canopies and interior seat layouts for cars, buses, trams and trains.
// Local +X is the direction of travel, +Y up; every dimension is in the city's model metres.
import { cityMesh, illuminated } from "./city-mesh.ts";
import type { CityMesh, Material, MeshSink } from "./city-mesh.ts";
import type { Point } from "../layout/index.ts";
import { robotSeatHeight } from "../layout/index.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";
import { chrome, cream, glass, profile, tyres, wheel, type Pair } from "./vehicle-parts.ts";
import { atBusCanopy, atMinibusCanopy, openAtBus, openAtMinibus, openSirioTram, sirioTramCanopy } from "./florence-vehicles.ts";
import {
  doubleDeckerBusCanopy, openDoubleDeckerBus, openSBahnCar, openYellowTram, sBahnCanopy, yellowTramCanopy,
} from "./berlin-vehicles.ts";
import {
  largeProfileMetroCanopy, METRO_SEAT_XS, openLargeProfileMetro, openSmallProfileMetro, smallProfileMetroCanopy,
} from "./metro-vehicles.ts";
import { openRatpBus, openRatpMetro, ratpBusCanopy, ratpMetroCanopy } from "./paris-vehicles.ts";
import { jrCommuterCanopy, openJrCommuterCar, type TokyoTrainModel } from "./tokyo-vehicles.ts";
import { busSeatPlaces, cityBus, cityBusCanopy } from "./city-buses.ts";
import type { RoadVehicleStyle } from "@noopolis/model";

export type EnclosedVehicleModel =
  | "car" | "bus" | "tram" | "train" | "at-bus" | "at-minibus" | "sirio-tram"
  | "double-decker-bus" | "yellow-tram" | "sbahn-br481" | "metro-small" | "metro-large"
  | "ratp-bus" | "ratp-metro" | TokyoTrainModel;

export interface VehicleSeat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly posture: "riding" | "seated";
}

const cabinFloor = "#2c393c";
const seatCushion = "#7f6348";
const seatBack = "#674f39";
const dashTone = "#39484b";
const busBody = "#518f91";
const canopyCache = new Map<string, CityMesh>();

function seatRows(xs: readonly number[], y: number, zs: readonly number[], scale: number): readonly VehicleSeat[] {
  const list: VehicleSeat[] = [];
  for (const x of xs) for (const z of zs) list.push({ x, y, z, scale, posture: "seated" });
  return list;
}

const carSeats: readonly VehicleSeat[] = [
  { x: -.14, y: .34, z: -.17, scale: .56, posture: "riding" },
  { x: -.14, y: .34, z: .17, scale: .56, posture: "seated" },
  { x: -.56, y: .34, z: -.17, scale: .54, posture: "seated" },
  { x: -.56, y: .34, z: .17, scale: .54, posture: "seated" },
];
const busSeats = seatRows([1.20, .54, -.12, -.78, -1.44], .56, [-.25, .25], .66);
const minibusSeats = seatRows([.68, .08, -.52], .50, [-.19, .19], .58);
const doubleDeckerSeats = seatRows([1.20, .54, -.12, -.78, -1.44], 1.10, [-.25, .25], .56);
const tramSeats = seatRows([1.18, .56, -.56, -1.18], .52, [-.21, .21], .60);
const trainSeats = seatRows([1.65, 1.00, .35, -.35, -1.00, -1.65], .62, [-.23, .23], .66);
const sbahnSeats = seatRows([1.95, 1.30, .65, 0, -.65, -1.30, -1.95], .60, [-.24, .24], .64);
const metroSmallSeats = seatRows(METRO_SEAT_XS, .60, [-.35, .35], .64);
const metroLargeSeats = seatRows(METRO_SEAT_XS, .64, [-.40, .40], .64);

const seatsByModel: Readonly<Record<EnclosedVehicleModel, readonly VehicleSeat[]>> = {
  car: carSeats,
  bus: busSeats,
  tram: tramSeats,
  train: trainSeats,
  "at-bus": busSeats,
  "at-minibus": minibusSeats,
  "sirio-tram": tramSeats,
  "double-decker-bus": doubleDeckerSeats,
  "yellow-tram": tramSeats,
  "sbahn-br481": sbahnSeats,
  "metro-small": metroSmallSeats,
  "metro-large": metroLargeSeats,
  "ratp-bus": busSeats,
  "ratp-metro": sbahnSeats,
  "jr-e235": sbahnSeats,
  "jr-e233": sbahnSeats,
  "jr-e233-kt": sbahnSeats,
  "jr-e231-sobu": sbahnSeats,
};

export function isEnclosedVehicle(model: string): model is EnclosedVehicleModel {
  return Object.hasOwn(seatsByModel, model);
}

export function isTransitModel(model: string): boolean {
  return model !== "car" && isEnclosedVehicle(model);
}

const citySeats = new WeakMap<RoadVehicleStyle, readonly VehicleSeat[]>();

/** The seats of a vehicle model; a city bus seats its riders as the city's buses are built (city-buses.ts). */
export function vehicleSeats(model: string, roadVehicles?: RoadVehicleStyle): readonly VehicleSeat[] | undefined {
  if (model !== "bus" || !roadVehicles?.bus) return isEnclosedVehicle(model) ? seatsByModel[model] : undefined;
  const key = roadVehicles;
  let seats = citySeats.get(key);
  if (!seats) citySeats.set(key, seats = busSeatPlaces(roadVehicles).map((p): VehicleSeat => ({ ...p, scale: 1, posture: "seated" })));
  return seats;
}

// World position of a seated rider, matching trafficPoint's rotation convention.
/** A place in a vehicle, along it, over the road and across it, in the world. */
export const vehicleSpot = (at: readonly number[], [c = 1, s = 0]: readonly number[], scale: number, x: number, y: number, z: number): Point =>
  [at[0]! + scale * (c * x - s * z), at[1]! + scale * y, at[2]! + scale * (s * x + c * z)];

export function vehicleSeatWorld(at: Point, turn: readonly [number, number], scale: number, seat: VehicleSeat): Point {
  const [ax = 0, ay = 0, az = 0] = at;
  const [c, s] = turn;
  const y = seat.y - robotSeatHeight * seat.scale;
  return [ax + scale * (c * seat.x - s * seat.z), ay + scale * y, az + scale * (s * seat.x + c * seat.z)];
}

function interiorSeat(m: MeshSink, x: number, y: number, z: number, width: number): void {
  m.box(x, y - .07, z, .24, .07, width, seatCushion);
  m.box(x - .11, y - .02, z, .055, .24, width, seatBack);
}

// Open-cabin car: full exterior silhouette with seats, dashboard, steering wheel and thin pillars.
export function openCar(m: MeshSink, body: Material): void {
  m.box(.84, .18, 0, .66, .30, 1.04, body);
  m.box(-.96, .18, 0, .42, .30, 1.04, body);
  m.box(-.14, .18, 0, 1.24, .09, 1.00, body);
  m.box(-.14, .27, 0, 1.18, .025, .86, cabinFloor);
  for (const side of [-1, 1]) {
    m.box(-.14, .27, side * .47, 1.24, .21, .10, body);
    const z = side * .506;
    for (const x of [-.72, .73]) wheel(m, x, .209, z, .207, .14);
    // Thin A, B and C pillars plus roof side rails so the interior stays open from above.
    m.box(.46, .48, side * .41, .055, .39, .04, body);
    m.box(-.08, .48, side * .41, .05, .39, .035, body);
    m.box(-.64, .48, side * .41, .06, .39, .04, body);
    m.box(-.12, .87, side * .40, .86, .04, .055, body);
    m.box(1.18, .31, side * .33, .035, .09, .2, illuminated("#fff2ba"));
    m.box(-1.18, .31, side * .33, .035, .075, .16, "#c55e50");
  }
  m.box(.91, .46, 0, .5, .055, .92, body);
  m.box(.36, .30, 0, .24, .22, .84, dashTone);
  m.box(.19, .45, -.17, .05, .15, .18, tyres);
  m.box(.30, .87, 0, .06, .04, .84, body);
  m.box(-.56, .87, 0, .06, .04, .84, body);
  for (const seat of carSeats) interiorSeat(m, seat.x, seat.y, seat.z, .26);
}

// Translucent windshield, rear glass and roof panel drawn after opaque riders.
function carCanopy(m: MeshSink): void {
  profile(m, [[.27, .88], [.72, .47], [.66, .47], [.24, .85]], .82, glass);
  profile(m, [[-.89, .47], [-.59, .87], [-.54, .85], [-.82, .47]], .82, glass);
  m.box(-.13, .89, 0, .84, .03, .78, glass);
}

// Open-cabin bus: side skirts, interior floor, rows of seats, thin mullions and roof frame.
// The small bus of the grid worlds, whose bus bays are sized for it; cities that style their buses draw them at
// their real size (city-buses.ts).
export function openBus(m: MeshSink): void {
  const length = 4.18, width = 1.12, half = length / 2;
  m.box(0, .13, 0, length - .16, .30, width - .12, tyres);
  m.box(0, .28, 0, length, .18, width, busBody);
  m.box(0, .44, 0, length - .14, .03, width - .12, cabinFloor);
  m.box(half - .06, .44, 0, .12, .28, width, busBody);
  m.box(-half + .06, .44, 0, .12, .28, width, busBody);
  m.box(half - .22, .46, 0, .26, .24, width - .14, dashTone);
  for (const side of [-1, 1]) {
    const z = side * width / 2;
    m.box(0, .44, side * (width / 2 - .04), length, .26, .08, busBody);
    m.box(0, .58, z, length, .09, .025, cream);
    for (let x = -half + .14; x < half - .1; x += .68)
      m.box(x, .67, z, .065, .52, .033, cream);
    m.box(0, 1.19, side * (width / 2 - .04), length + .04, .11, .09, cream);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .216, side * (width / 2 - .055), .214, .13);
    m.box(half + .023, .43, side * .38, .045, .085, .18, illuminated("#fff0b0"));
  }
  m.box(half - .04, 1.19, 0, .14, .11, width + .04, cream);
  m.box(-half + .04, 1.19, 0, .14, .11, width + .04, cream);
  m.box(half + .002, 1.02, 0, .042, .12, width * .58, illuminated("#eabe73"));
  for (const seat of busSeats) interiorSeat(m, seat.x, seat.y, seat.z, .28);
}
function busCanopy(m: MeshSink): void {
  const length = 4.18, width = 1.12;
  for (const side of [-1, 1]) m.box(0, .70, side * (width / 2 - .02), length - .14, .49, .025, glass);
  m.box(0, 1.24, 0, length - .18, .04, width - .16, cream);
  m.box(-.59, 1.29, 0, .9, .08, .72, "#adc2b8");
}

// Open-cabin tram or train: end cabs, lower body, interior seats, window mullions and roof rails.
export function openRailcar(m: MeshSink, train: boolean): void {
  const half = train ? 2.96 : 2.02, width = train ? 1 : .92;
  const roof = train ? 1.43 : 1.13, cab = train ? .62 : .23;
  const body = train ? "#d8dbd0" : "#d88a53", band = train ? "#507898" : "#933f3d";
  const floorY = train ? .50 : .42;
  m.box(0, .16, 0, 2 * half - .67, .21, width - .16, tyres);
  m.box(0, .32, 0, 2 * half - .10, floorY - .30, width - .06, body);
  m.box(0, floorY, 0, 2 * (half - cab) - .06, .03, width - .12, cabinFloor);
  for (const end of [-1, 1]) {
    const sign = end;
    const x0 = sign * (half - cab), x1 = sign * half;
    const pts: Pair[] = sign > 0
      ? [[x0, .32], [x0, roof], [x1, .59], [x1, .32]]
      : [[x1, .32], [x1, .59], [x0, roof], [x0, .32]];
    profile(m, pts, width, body, [body, glass, body, band]);
  }
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + .008);
    m.box(0, floorY, side * (width / 2 - .035), 2 * (half - cab), .24, .07, body);
    m.box(0, .4, z, 2 * half - .05, .135, .018, band);
    for (let x = -half + cab + .14; x < half - cab; x += train ? .68 : .57)
      m.box(x, .63, z + side * .012, .055, roof - .76, .021, body);
    m.box(0, roof - .08, side * (width / 2 - .04), 2 * (half - cab), .08, .08, body);
    for (const end of [-1, 1]) {
      m.box(end * (half - cab - .34), .32, z + side * .02, .30, .34, .023, band);
      m.box(end * (half - .035), .42, side * .34, .038, .09, .15, illuminated("#fff0b0"));
      for (const axle of [-.15, .15]) wheel(m, end * (half - cab - .32) + axle, .173, side * .342, .17, .093);
    }
  }
  if (!train) {
    m.box(0, .35, 0, .17, .28, width + .055, "#635d58");
    for (const side of [-1, 1]) m.box(0, .63, side * (width / 2), .17, .53, .055, "#635d58");
    m.box(0, roof - .04, 0, .17, .06, width + .055, "#635d58");
    const elbow: Pair[] = [[-.25, roof + .02], [.02, roof + .205], [.26, roof + .105], [.015, roof + .16]];
    profile(m, elbow, .056, "#425752");
    m.box(.02, roof + .20, 0, .14, .035, .53, chrome);
  }
  for (const seat of train ? trainSeats : tramSeats) interiorSeat(m, seat.x, seat.y, seat.z, .26);
}

function railcarCanopy(m: MeshSink, train: boolean): void {
  const half = train ? 2.96 : 2.02, width = train ? 1 : .92;
  const roof = train ? 1.43 : 1.13, cab = train ? .62 : .23;
  const span = 2 * (half - cab) - .06;
  for (const side of [-1, 1]) m.box(0, .64, side * (width / 2 - .015), span, roof - .74, .02, glass);
  m.box(0, roof - .02, 0, span, .04, width - .14, train ? "#8599a2" : "#d88a53");
  if (train) {
    for (const x of [-1.16, 1.16]) m.box(x, roof + .04, 0, .61, .036, .56, "#9aacae");
  }
}

export { openAtBus, openAtMinibus, openDoubleDeckerBus, openSBahnCar, openSirioTram, openYellowTram };

export function buildOpenVehicle(model: EnclosedVehicleModel, m: MeshSink, mode: string, body: Material, roadVehicles?: RoadVehicleStyle): void {
  if (model === "car") openCar(m, body);
  else if (model === "bus" && roadVehicles?.bus) cityBus(m, roadVehicles, false, 0, true);
  else if (model === "bus") openBus(m);
  else if (model === "at-bus") openAtBus(m);
  else if (model === "at-minibus") openAtMinibus(m);
  else if (model === "sirio-tram") openSirioTram(m);
  else if (model === "double-decker-bus") openDoubleDeckerBus(m);
  else if (model === "yellow-tram") openYellowTram(m);
  else if (model === "sbahn-br481") openSBahnCar(m);
  else if (model === "metro-small") openSmallProfileMetro(m);
  else if (model === "metro-large") openLargeProfileMetro(m);
  else if (model === "ratp-bus") openRatpBus(m);
  else if (model === "ratp-metro") openRatpMetro(m);
  else if (model === "jr-e235" || model === "jr-e233" || model === "jr-e233-kt" || model === "jr-e231-sobu") openJrCommuterCar(m, model);
  else openRailcar(m, model === "train" && (mode === "train" || mode === "rail" || mode === "subway"));
}

export function vehicleCanopyMesh(model: EnclosedVehicleModel, mode: string, roadVehicles?: RoadVehicleStyle): CityMesh {
  const train = mode === "train" || mode === "rail" || mode === "subway";
  const key = model === "tram" || model === "train" ? (train ? "train" : "tram") : model === "bus" ? "bus/" + (roadVehicles?.bus?.form ?? "") : model;
  let mesh = canopyCache.get(key);
  if (!mesh) {
    const sink = cityMesh();
    if (model === "car") carCanopy(sink);
    else if (model === "bus" && roadVehicles?.bus) cityBusCanopy(sink, roadVehicles);
    else if (model === "bus") busCanopy(sink);
    else if (model === "at-bus") atBusCanopy(sink);
    else if (model === "at-minibus") atMinibusCanopy(sink);
    else if (model === "sirio-tram") sirioTramCanopy(sink);
    else if (model === "double-decker-bus") doubleDeckerBusCanopy(sink);
    else if (model === "yellow-tram") yellowTramCanopy(sink);
    else if (model === "sbahn-br481") sBahnCanopy(sink);
    else if (model === "metro-small") smallProfileMetroCanopy(sink);
    else if (model === "metro-large") largeProfileMetroCanopy(sink);
    else if (model === "ratp-bus") ratpBusCanopy(sink);
    else if (model === "ratp-metro") ratpMetroCanopy(sink);
    else if (model === "jr-e235" || model === "jr-e233" || model === "jr-e233-kt" || model === "jr-e231-sobu") jrCommuterCanopy(sink);
    else railcarCanopy(sink, train);
    const radius = .22 + sink.faces.reduce((r, f) => Math.max(r, ...f.points.map(p => Math.hypot(...p))), 0);
    mesh = finishTintedMesh(sink, radius);
    canopyCache.set(key, mesh);
  }
  return mesh;
}
