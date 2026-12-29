import { illuminated, materialRgb, selfLit, type CityMesh, type MeshSink, type Posture } from "./city-mesh.ts";
import {
  hasStreetKit, interiorKitVersion, placeFixture, restTagOf, type BaristaFrame, type BedMotion, type Point, robotSitPose, type SitMotion, type VehicleMotion,
  animalStep, robotSeatHeight, walkPhaseFromDistance, walkStepFromDistance, isBodyActivity, robotEnamel, robotHardware, type RobotHardware,
} from "../layout/index.ts";
import type { BodyTraffic, RobotBody, SeatedRider } from "./robot-body-render.ts";
import { windowRoom } from "./window-room.ts";
import { windowLeafModels, type WindowLeafModel } from "./window-leaves.ts";
import { simpleSleepingRobot } from "./robot-body-sleep.ts";
import { robot, seatedRobotMesh } from "./robot-stand-in.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { fitTransitRobotSit, fitTransitStandIn, transitRobotWallShift } from "./cabin-riders.ts";
import { bodyModels } from "./body-models.ts";
import { distantMachine } from "./robot-model.ts";
import { drawTourGuideFlag, finishTintedMesh, instanceEnamel } from "./robot-body-geometry.ts";
import type { RoadVehicleStyle, TransportKindId, VehicleModel } from "@noopolis/model";
import { chrome, cream, glass, horse, plank, profile, timber, tyres, wheel, type Pair } from "./vehicle-parts.ts";
import { carriage, oxWagon } from "./period-vehicles.ts";
import { cafeSale, cafeTable, cafeTill, coffeeCup } from "./cafe-props.ts";
import { personalModels, personalSaddles } from "./personal-vehicle-models.ts";
import { boat, ferry } from "./boat-models.ts";
import { cityBus, cityBusColor } from "./city-buses.ts";
import { atBus, atMinibus, sirioTram } from "./florence-vehicles.ts";
import { doubleDeckerBus, sbahnCar, yellowTram } from "./berlin-vehicles.ts";
import { largeProfileMetro, smallProfileMetro } from "./metro-vehicles.ts";
import { ratpBus, ratpMetro } from "./paris-vehicles.ts";
import { jrCommuterCar, type TokyoTrainModel } from "./tokyo-vehicles.ts";
import { cityCar, cityCarColor, cityTaxi, cityVan, isBrakingState, roadVehicleStyleKey, trafficSignalPost } from "./city-road-vehicles.ts";
import {
  buildOpenVehicle, isEnclosedVehicle, isTransitModel, vehicleCanopyMesh, vehicleSeats, vehicleSeatWorld,
} from "./vehicle-interiors.ts";
import { lookModel, lookPose, lookWhole, restingSize, riddenMesh, riderLook } from "./body-look-models.ts";
import type { DressedFigure, LiveLooks } from "../../core/index.ts";
import { workingBarista } from "./barista-render.ts";
import { riggedModel, trafficRig } from "./traffic-rig.ts";
import { momentLook, withPeriodLook, wornLook, type Tray } from "./worn-look.ts";
import { vehicleOccupants } from "./vehicle-occupants.ts";

// Local +X is the direction of travel. Every dimension is in the city's model metres.
export type TrafficMode = "walk" | "drive" | "van" | "taxi" | "signal" | "cycle" | "bus" | "rail" | "train" | "tram" | "subway" | "ferry" | "horse" | "cart" | "boat";
// A walker is a robot; every other body is a vehicle model a skin or transit line may choose.
export type DrawnModel = VehicleModel | "sbahn-br481" | "metro-small" | "metro-large" | "at-minibus" | "ratp-bus" | "ratp-metro" | TokyoTrainModel | "van" | "taxi" | "signal-green" | "signal-amber" | "signal-red" | "robot" | "table" | "cup" | "cup-empty" | "bottle" | "till" | "sale" | "window-room" | "window-room-narrow" | WindowLeafModel;
export type VehicleModels = Readonly<Partial<Record<TransportKindId, VehicleModel>>>;
// What one traffic body is drawn from: the mode it serves, the model it is drawn as and the finish.
interface Style {
  mode: TrafficMode; hardware: RobotHardware; enamel: string; body: string;
  parked: boolean | undefined; bare: boolean; roadVehicles: RoadVehicleStyle | undefined; braking: boolean; signal: number;
}

export interface TrafficPose {
  tow?: import("../layout/index.ts").RecoveryGear; damage?: import("../layout/index.ts").CrashAppearance;
  streetVariant?: "bakfiets-family" | "bakfiets-freight" | "touring" | "motorcycle";
  response?: { model: string; siren: boolean; flash: "port" | "starboard" | null };
  id?: string | undefined;
  mode?: string | undefined;
  at?: Point | undefined;
  heading?: number | undefined;
  scale?: number | undefined;
  child?: boolean | undefined;
  distant?: boolean | undefined;
  guide?: boolean | undefined; companionDog?: boolean;
  posture?: string | undefined;
  // What a body at home rests on (home-place.ts RestTag).
  bed?: BedMotion | undefined;
  sit?: SitMotion | undefined; // sitting down or standing up: on its own legs for an authored character, robotSitPose for any other
  rest?: unknown;
  activity?: string | undefined; // what a walker staying put visibly does: talking, listening, browsing
  offstage?: boolean | undefined;
  moving?: boolean | undefined;
  stride?: number | undefined;
  groundDistance?: number | undefined;
  step?: number | undefined; passing?: number | undefined;
  stage?: string | undefined; surface?: string | undefined;
  footFlow?: string | undefined;
  alpha?: number | undefined;
  navigation?: unknown;
  architecture?: string | undefined;
  rideId?: string | undefined;
  driver?: string | undefined;
  parked?: boolean | undefined;
  parkingPlace?: unknown;
  vehicleId?: unknown;
  from?: unknown;
  to?: unknown;
  waiting?: unknown;
  service?: unknown;
  passengers?: unknown[] | undefined;
  walkingPassengers?: readonly string[] | undefined;
  railSeats?: readonly (string | null)[] | undefined;
  riderCount?: number | undefined;
  crowdRiders?: number | undefined;
  stop?: unknown;
  nextStop?: unknown;
  lap?: unknown;
  layoverUntil?: unknown;
  stopName?: unknown;
  nextStopName?: unknown;
  vehicleModel?: string | undefined;
  underground?: boolean | undefined; inside?: unknown; // inside: in a building, where an umbrella stays furled
  roomLight?: number | undefined; windowLit?: boolean | undefined; // windowLit: lit from the room behind, as indoors
  standsOn?: number | undefined; // the map building at whose window it stands
  barista?: BaristaFrame;
  task?: number | undefined; // what a working body's arms do (barista-gait.ts)
  motion?: (() => VehicleMotion) | undefined; // how a vehicle rolls, brakes and turns, asked only when it is drawn
  tray?: Tray | undefined; // a tray carried in the right hand at the waist (worn-look.ts momentLook)
  dressed?: DressedFigure | undefined; // a crowd figure's own body and clothes (a red-light window's figure)
}

// The robot a traffic instance draws in detail: a walker, or the rider of a bicycle, cart or horse.
export interface TrafficBody extends RobotBody { id: string; }
export interface FleetState {
  pose: TrafficPose; looks?: LiveLooks | undefined; road?: RoadVehicleStyle | undefined;
  braking?: boolean; signal?: number; index?: number; count?: number;
}

// A traffic pose placed in the world: its shared model, size, heading, stride and paint.
export interface TrafficInstance extends BodyTraffic { tow?: NonNullable<TrafficPose["tow"]>; damage?: NonNullable<TrafficPose["damage"]>;
  fleet?: FleetState;
  // The live vehicle shared by the cars and doors of an articulated train.
  consist?: TrafficPose;
  id: string;
  mode: TrafficMode;
  // The model drawn: a robot for a walker, otherwise the vehicle the skin dresses this mode as.
  model: DrawnModel;
  heading: number;
  turn: readonly [number, number];
  ink: readonly [number, number, number];
  body?: TrafficBody;
  footFlow?: string; surface?: string;
  alpha?: number;
  navigation?: unknown;
  service?: unknown;
  vehicleId?: unknown;
  passengers?: unknown[];
  stop?: unknown;
  nextStop?: unknown;
  lap?: unknown;
  waiting?: unknown;
  layoverUntil?: unknown;
  stopName?: unknown;
  nextStopName?: unknown;
  driver?: string;
  parked?: boolean | undefined;
  parkingPlace?: unknown;
  from?: unknown;
  to?: unknown;
  underground?: boolean | undefined;
}

const names: Readonly<Record<string, TrafficMode>> = { walk: "walk", drive: "drive", car: "drive", van: "van", taxi: "taxi", signal: "signal",
  bicycle: "cycle", cycle: "cycle", bus: "bus", rail: "rail", train: "train", tram: "tram", subway: "subway", ferry: "ferry", horse: "horse", mount: "horse", cart: "cart", boat: "boat" };
const templates = new Map<string, CityMesh>();
// Local saddle/support coordinates. Their height is the support surface, in model metres.
const saddles: Partial<Record<DrawnModel, Pair>> = { bicycle: [-.13, .658], cart: [-.36, .62], horse: [-.10, .99], ...personalSaddles };
// The transport kind a mode is, and the model it draws without a dressing.
const kinds: Readonly<Record<TrafficMode, TransportKindId>> = { walk: "walk", drive: "car", van: "car", taxi: "car", signal: "car", cycle: "bicycle",
  bus: "bus", rail: "train", train: "train", tram: "tram", subway: "subway", ferry: "ferry", horse: "horse", cart: "cart", boat: "boat" };
const native: Readonly<Record<TrafficMode, DrawnModel>> = { walk: "robot", drive: "car", van: "van", taxi: "taxi", signal: "signal-green",
  cycle: "bicycle", bus: "bus", rail: "train", train: "train", tram: "tram", subway: "train", ferry: "ferry", horse: "horse", cart: "cart", boat: "boat" };

/** The model a mode is drawn as: the skin's choice for its kind, else its own (a Roman layout's boats sail). */
export function drawnModel(mode: TrafficMode, architecture: string, vehicles: VehicleModels = {}): DrawnModel {
  if (mode === "walk") return "robot";
  if (mode === "van" || mode === "taxi" || mode === "signal") return native[mode];
  return vehicles[kinds[mode]] ?? (mode === "boat" && architecture === "roman" ? "sailboat" : native[mode]);
}

function car(m: MeshSink, style: Pick<Style, "body" | "roadVehicles" | "braking" | "signal">): void {
  cityCar(m, style.body, style.roadVehicles, style.braking, style.signal);
}

function railcar(m: MeshSink, { mode }: Pick<Style, "mode">): void {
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

function cycle(m: MeshSink, style: Style): void {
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

function cart(m: MeshSink, style: Style): void {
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
function smallBus(m: MeshSink): void {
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

const build: Readonly<Record<DrawnModel, (m: MeshSink, style: Style) => void>> = { car, van: (m, s) => { cityVan(m, s.roadVehicles, s.braking, s.signal); },
  bottle: m => { m.box(0, 0, 0, .13, .051, .051, "#396649"); m.box(.084, .013, 0, .05, .025, .025, "#315739"); m.box(0, 0, 0, .052, .054, .054, cream); },
  table: (m) => { cafeTable(m); }, cup: (m) => { coffeeCup(m, true); }, "cup-empty": (m) => { coffeeCup(m, false); },
  till: (m) => { cafeTill(m); }, sale: (m) => { cafeSale(m); }, "window-room": (m) => { windowRoom(m); }, "window-room-narrow": (m) => { windowRoom(m, true); }, ...windowLeafModels, ...personalModels<Style>((m, s, x, y) => { if (!s.parked && !s.bare) robot(m, s, x, y, true); }),
  taxi: (m, s) => { cityTaxi(m, s.roadVehicles, s.braking, s.signal); }, "signal-green": (m) => { trafficSignalPost(m, "green"); },
  "signal-amber": (m) => { trafficSignalPost(m, "amber"); }, "signal-red": (m) => { trafficSignalPost(m, "red"); },
  bus: (m, s) => { if (s.roadVehicles?.bus) cityBus(m, s.roadVehicles, s.braking, s.signal); else smallBus(m); }, tram: railcar, train: railcar, bicycle: cycle, robot, cart, boat: (m) => { boat(m, false); }, sailboat: (m) => { boat(m, true); }, carriage, ferry,
  "at-bus": (m) => { atBus(m); }, "at-minibus": (m) => { atMinibus(m); }, "sirio-tram": (m) => { sirioTram(m); },
  "ox-wagon": (m, { mode }) => { oxWagon(m, mode === "train" || mode === "rail"); },
  "double-decker-bus": (m) => { doubleDeckerBus(m); }, "yellow-tram": (m) => { yellowTram(m); },
  "sbahn-br481": (m) => { sbahnCar(m); }, "metro-small": (m) => { smallProfileMetro(m); }, "metro-large": (m) => { largeProfileMetro(m); },
  "ratp-bus": (m) => { ratpBus(m); }, "ratp-metro": (m) => { ratpMetro(m); },
  "jr-e235": (m) => { jrCommuterCar(m, "jr-e235"); }, "jr-e233": (m) => { jrCommuterCar(m, "jr-e233"); },
  "jr-e233-kt": (m) => { jrCommuterCar(m, "jr-e233-kt"); }, "jr-e231-sobu": (m) => { jrCommuterCar(m, "jr-e231-sobu"); },
  horse(m: MeshSink, style: Style): void { horse(m, 0); if (!style.bare) robot(m, style, -.10, .93, true); } };
const isDrawnModel = (name: string | undefined): name is DrawnModel => !!name && Object.hasOwn(build, name);

function template(model: DrawnModel, mode: TrafficMode, hardware: RobotHardware, parked: boolean | undefined, bare = false, open = false, guide = false, roadVehicles?: RoadVehicleStyle, braking = false, signal = 0): CityMesh {
  const saddle = saddles[model], hasRider = model === "robot" || !!saddle;
  const machine = hasRider && !bare && !parked && bodyModels("robot-far");
  const length = model === "tram" || model === "train" || model === "ox-wagon" ? (mode === "tram" ? "/short" : "/long") : "";
  const roadTag = model === "car" || model === "van" || model === "taxi" || model === "bus" ? `/${roadVehicleStyleKey(roadVehicles)}${braking ? "/b" : ""}${signal ? "/s" + signal : ""}` : "";
  const mounted = (model === "horse" || model === "cart" || model === "carriage") && bodyModels("far");
  const key = (mounted ? "mount/" : "") + (open && isEnclosedVehicle(model) ? model + length + (model === "bus" ? roadTag : "") + "/open"
    : bare ? model + "/carrier" : hasRider
      ? [model, !!machine, hardware.chassis, hardware.head, hardware.display, hardware.aerial % 3 === 0,
        !!parked, model === "robot" && guide ? "guide" : ""].join("/")
      : model + length + roadTag);
  const isSignal = model === "signal-red" || model === "signal-amber" || model === "signal-green";
  const cafe = model === "table" || model === "till" || model === "cup" || model === "cup-empty";
  const templateKey = isSignal && hasStreetKit("near") ? key + "/kit" : cafe ? key + "/" + interiorKitVersion() : key;
  let mesh = templates.get(templateKey);
  if (!mesh) {
    const style: Style = { mode, hardware, enamel: instanceEnamel, body: instanceEnamel, parked, bare, roadVehicles, braking, signal };
    mesh = riggedModel((sink) => {
      if (isSignal && hasStreetKit("near") && placeFixture(sink, model, [0, 0, 0], Math.PI / 2)) return;
      if (open && isEnclosedVehicle(model)) buildOpenVehicle(model, sink, mode, style.body, roadVehicles);
      else if (machine && saddle) {
        build[model](sink, { ...style, bare: true });
        distantMachine(sink, machine, hardware, "riding", saddle[0], saddle[1] - robotSeatHeight);
      } else if (machine) distantMachine(sink, machine, hardware, "standing", 0, 0);
      else build[model](sink, style);
      if (model === "robot" && guide) drawTourGuideFlag(sink);
    }, (sink) => finishTintedMesh(sink, .22 + sink.faces.reduce((r, f) => Math.max(r, ...f.points.map(p => Math.hypot(...p))), 0)));
    templates.set(templateKey, mesh);
  }
  return mesh;
}

export function trafficInstances(poses: readonly TrafficPose[], architecture = "modern", vehicles: VehicleModels = {}, roadVehicles?: RoadVehicleStyle, looks?: LiveLooks): TrafficInstance[] {
  const rides = new Set<string>(), instances: TrafficInstance[] = [];
  for (const given of poses) {
    const isRobotSit = given.sit && !given.dressed && (!looks || looks(given.id ?? "") === "robot" && !looks.character?.(given.id ?? ""));
    const hwSit = isRobotSit ? robotHardware(String(given.driver || given.id || "")) : undefined;
    const pose = hwSit ? robotSitPose(fitTransitRobotSit(given, [seatedRobotMesh(hwSit), ...detailedRobotParts(hwSit, "seated")],
      [template("robot", "walk", hwSit, false, false, false, Boolean(given.guide)), ...detailedRobotParts(hwSit, "standing")])) : given;
    const mode = names[String(pose.mode || "").toLowerCase()], poseId = pose.id, at = pose.at;
    if (!mode || !poseId || pose.offstage || at?.length !== 3 || !Number.isFinite(at[0]) || !Number.isFinite(at[1]) || !Number.isFinite(at[2])) continue;
    if (pose.barista && looks?.(poseId) === "counter-bot") { workingBarista(instances, poseId, pose.scale ?? 1, pose.barista); continue; }
    const ride = mode !== "walk" ? pose.rideId : undefined, heading = typeof pose.heading === "number" && Number.isFinite(pose.heading) ? pose.heading : 0;
    const turn: readonly [number, number] = [Math.cos(heading), Math.sin(heading)];
    if (ride) {
      const here = [mode, ride, ...at.map(n => Math.round(n * 50)), ...turn.map(n => Math.round(n * 100))].join("/");
      if (rides.has(here)) continue;
      rides.add(here);
    }
    const id = ride || poseId, hardware = robotHardware(String(pose.driver || poseId));
    let scale = (typeof pose.scale === "number" && pose.scale > 0 ? pose.scale : 1) * (pose.child && pose.posture !== "sleeping" && (mode === "walk" || mode === "cycle") ? .77 : 1);
    const poseArch = pose.architecture || architecture, road = mode === "drive" || mode === "van" || mode === "taxi", motion = pose.parked ? undefined : pose.motion?.();
    const motor = road || mode === "bus", braking = motor && (motion ? motion.braking : isBrakingState(pose)), signal = pose.damage?.pose.blink ? 2 : motor && motion ? motion.signal : 0;
    const model = isDrawnModel(pose.vehicleModel) ? pose.vehicleModel : drawnModel(mode, poseArch, vehicles);
    let poseAt = at, body: TrafficBody | undefined, riders: SeatedRider[] | undefined;
    const saddle = saddles[model], enclosed = !pose.underground && isEnclosedVehicle(model);
    const seats = enclosed ? vehicleSeats(model, roadVehicles) : undefined, occupants = enclosed ? vehicleOccupants(model, pose, seats?.length || 16) : [];
    if (mode === "walk") {
      const posture: Posture = pose.posture === "sleeping" || pose.posture === "seated" || pose.posture === "working" ? pose.posture : "standing", dressed = pose.dressed;
      const moment = withPeriodLook(dressed ? { ...wornLook(dressed.clothes, posture, false, 0), ...momentLook(pose.tray, !!pose.inside, posture), ...(dressed.outfit && { outfit: dressed.outfit }) }
        : momentLook(pose.tray, !!pose.inside, posture), looks?.periodOutfit?.(poseId));
      const look = pose.companionDog ? lookModel("dog", poseId) : looks && lookModel(dressed ? "person" : looks(poseId), poseId, lookPose(posture), !!pose.child, moment, dressed?.profile ?? looks.profile?.(poseId), pose.task);
      const rest = restTagOf(pose.rest), walker: TrafficBody = { id: poseId, hardware, posture,
        idle: posture !== "standing" || (!pose.moving && !pose.stride) || pose.stage === "waiting" || pose.footFlow === "waiting" };
      if (pose.guide) walker.guide = true;
      if (pose.distant) walker.distant = true;
      if (pose.stage === "waiting") walker.waiting = true;
      if (look) walker.look = look;
      if (pose.bed) walker.bed = pose.bed;
      if (pose.sit) walker.sit = pose.sit;
      if (rest) walker.rest = rest;
      if (pose.tray) walker.tray = pose.tray;
      if (posture === "standing" && !pose.moving && isBodyActivity(pose.activity)) walker.activity = pose.activity;
      body = walker;
      if (look && posture === "seated" && rest?.kind === "transit" && rest.floor && !looks?.character?.(poseId)) {
        const fitted = fitTransitStandIn([...look.close, ...look.near, lookWhole(look)], scale, rest.floor, rest.back ?? .15 * rest.floor / .46, rest.armrest ?? 1, at, turn, look.scale);
        poseAt = fitted.at; scale = fitted.scale;
      } else if (look) scale *= look.scale;
      else if (posture === "standing" && !pose.sit && rest?.kind === "transit" && rest.floor && rest.armrest) {
        poseAt = transitRobotWallShift([template(model, mode, hardware, pose.parked, false, false, Boolean(pose.guide)), ...detailedRobotParts(hardware, "standing")], scale, rest.floor, rest.armrest, at, turn);
      }
    }
    else if (saddle && !pose.parked) {
      const [x, surface] = saddle, [ax = 0, ay = 0, az = 0] = at, riderId = pose.driver || poseId;
      const period = looks?.periodOutfit?.(riderId);
      const look = looks && riderLook(looks(riderId), riderId, looks.profile?.(riderId), period ? withPeriodLook(undefined, period) : undefined);
      const seat: Point = [ax + x * scale * turn[0], ay + (surface - robotSeatHeight) * scale, az + x * scale * turn[1]];
      body = { id: riderId, hardware, posture: "riding", at: seat, carrierMesh: template(model, mode, hardware, false, true), ...(look && { look }) };
    } else if (seats?.length && occupants.length) {
      const visibleCount = Math.min(occupants.length, seats.length);
      riders = occupants.slice(0, visibleCount).map((riderId, index): SeatedRider => {
        const seat = seats[index]!, riderHardware = robotHardware(riderId), look = looks && lookModel(looks(riderId), riderId, lookPose(seat.posture), false, undefined, looks.profile?.(riderId));
        return { id: riderId, hardware: riderHardware, posture: seat.posture, idle: true, heading,
          at: vehicleSeatWorld(at, turn, scale, seat), scale: look ? restingSize(look, scale * seat.scale) : scale * seat.scale,
          ink: look?.ink ?? materialRgb(robotEnamel(riderHardware)), fallbackMesh: look ? lookWhole(look) : seatedRobotMesh(riderHardware), ...(look && { look }) };
      });
    }
    const open = !pose.underground && (!!riders?.length || isTransitModel(model)) && !(model === "car" && !!roadVehicles);
    const stride = pose.stride;
    if (body?.look?.look === "person" && !body.idle && mode === "walk")
      body.passing = pose.passing ?? (typeof stride === "number" ? Math.cos(walkPhaseFromDistance(stride, scale)) : 0);
    const distance = pose.groundDistance ?? stride, look = body?.look; if (body && distance !== undefined) body.stride = distance;
    const gaitStep = distance !== undefined && (look?.look === "horse" || look?.look === "dog" || look?.look === "cat")
      ? animalStep(distance, scale, look.mid.idleFrame?.[3] ?? .3, look.mid.gait?.[1])
      : typeof pose.step === "number" && Number.isFinite(pose.step) ? pose.step
      : typeof stride === "number" && Number.isFinite(stride) ? walkStepFromDistance(stride, scale) : 0;
    const instance: TrafficInstance = { id, mode, model, at: poseAt, heading, scale, turn, ...(pose.inside ? { indoors: true } : {}), ...(pose.surface ? { surface: pose.surface } : {}),
      step: mode === "walk" && body?.posture === "standing" && !body.idle ? gaitStep : 0,
      ink: (mode === "walk" ? body?.look?.ink : undefined) ?? materialRgb(mode === "drive" ? cityCarColor(roadVehicles, hardware.finish)
        : model === "bus" && roadVehicles?.bus ? cityBusColor(roadVehicles, hardware.finish) : robotEnamel(hardware)),
      mesh: body?.look ? (saddle && body.carrierMesh ? riddenMesh(body.carrierMesh, body.look, saddle) : body.look.mid) : body?.posture === "sleeping" ? simpleSleepingRobot(hardware)
        : body?.posture === "seated" ? seatedRobotMesh(hardware)
          : template(model, mode, hardware, pose.parked, false, open, Boolean(pose.guide), roadVehicles, braking, signal) };
    if (pose.damage) instance.damage = pose.damage; if (pose.tow) instance.tow = pose.tow;
    if (body) instance.body = body;
    if (mode !== "walk" && mode !== "signal") instance.fleet = { pose, road: roadVehicles, looks, braking, signal };
    if (mode !== "walk" && !pose.parked) Object.assign(instance, trafficRig(mode, motion, pose, scale, saddle?.[1]));
    if (open && isEnclosedVehicle(model)) {
      if (riders?.length) instance.riders = riders;
      instance.canopy = { mesh: vehicleCanopyMesh(model, mode, roadVehicles), alpha: .20 };
    }
    // Lamp-lit 1, indoors 4: a pose may give both (a red-light window's figure, 5) without settling as indoors does.
    if (pose.roomLight || pose.inside || pose.windowLit) instance.roomLight = (pose.roomLight ?? 0) | (pose.inside || pose.windowLit ? 4 : 0);
    if (pose.underground) instance.underground = true;
    if (pose.standsOn !== undefined) instance.standsOn = pose.standsOn;
    if (pose.footFlow) instance.footFlow = pose.footFlow;
    if (pose.alpha !== undefined) instance.alpha = pose.alpha;
    if (pose.navigation) instance.navigation = pose.navigation;
    if (pose.service) Object.assign(instance, { service: pose.service, vehicleId: pose.vehicleId, passengers: pose.passengers || [],
      stop: pose.stop, nextStop: pose.nextStop, lap: pose.lap, waiting: pose.waiting,
      layoverUntil: pose.layoverUntil, stopName: pose.stopName, nextStopName: pose.nextStopName });
    if (pose.driver) Object.assign(instance, { driver: pose.driver, vehicleId: pose.vehicleId, parked: pose.parked,
      parkingPlace: pose.parkingPlace, waiting: pose.waiting, from: pose.from, to: pose.to });
    instances.push(instance);
  }
  return instances;
}
