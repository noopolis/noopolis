// @ts-nocheck
import { cityMesh, illuminated, materialRgb } from "./city-mesh.ts";
import { robotSeatHeight } from "./robot-body-chassis.ts";
import { simpleSleepingRobot } from "./robot-body-sleep.ts";
import { finishTintedMesh, instanceEnamel } from "./robot-body-geometry.ts";
import { robotEnamel, robotHardware } from "../layout/robot-hardware.ts";

// Local +X is the direction of travel. Every dimension is in the city's model metres.
const glass = "#385b64", tyres = "#34413f", chrome = "#b9cbc0", cream = "#f3e4be";
const carColors = ["#e5805e", "#79a899", "#d2a45b", "#80a6b4", "#bc7c80", "#72988b", "#d6b884", "#8694ad", "#9db8ad"];
const names = { walk: "walk", drive: "drive", car: "drive", bicycle: "cycle", cycle: "cycle",
  bus: "bus", rail: "rail", train: "train", tram: "tram", horse: "horse", mount: "horse", cart: "cart", boat: "boat" };
const templates = new Map();
// Local saddle/support coordinates. Their height is the support surface, in model metres.
const saddles = { cycle: [-.13, .658], cart: [-.36, .62], horse: [-.10, .99] };

function wheel(m, x, y, z, radius, depth, open = false, wood = false) {
  const ring = (r, side) => Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z + side * depth / 2];
  });
  const left = ring(radius, -1), right = ring(radius, 1), color = wood ? "#76573d" : tyres;
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    m.face([left[i], left[j], right[j], right[i]], color, .82);
  }
  for (const side of [-1, 1]) {
    const outside = side > 0 ? right : left;
    const inside = ring(radius * (open ? .74 : .52), side);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      m.face([outside[i], outside[j], inside[j], inside[i]], color);
    }
    if (!open) m.face(inside, chrome, .79);
    else {
      m.box(x, y - radius * .78, z + side * depth * .48, .038, radius * 1.56, .022, wood ? "#d1ab72" : chrome);
      m.box(x, y - .018, z + side * depth * .48, radius * 1.56, .036, .022, wood ? "#d1ab72" : chrome);
    }
  }
}

// Extrude a profile along the axle. The two ends give windscreens and boat bows a clear silhouette.
function profile(m, points, width, color, edges = []) {
  const side = z => points.map(([x, y]) => [x, y, z]);
  const left = side(-width / 2), right = side(width / 2);
  m.face(left, color, .8);
  m.face(right, color, .94);
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    m.face([left[i], left[j], right[j], right[i]], edges[i] || color);
  }
}

function car(m, { body }) {
  m.box(0, .18, 0, 2.34, .3, 1.04, body);
  profile(m, [[-.89, .47], [-.59, .87], [.27, .88], [.72, .47]], .85, glass, [glass, body, "#88acaf"]);
  m.box(-.13, .87, 0, .88, .06, .89, body);
  m.box(.91, .46, 0, .5, .055, .92, body);
  for (const side of [-1, 1]) {
    const z = side * .506;
    for (const x of [-.72, .73]) wheel(m, x, .209, z, .207, .14);
    m.box(-.08, .5, side * .434, .046, .36, .022, body);
    m.box(1.18, .31, side * .33, .035, .09, .2, illuminated("#fff2ba"));
    m.box(-1.18, .31, side * .33, .035, .075, .16, "#c55e50");
  }
}

function bus(m) {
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

function railcar(m, { mode }) {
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
    const elbow = [[-.25,roof+.02],[.02,roof+.205],[.26,roof+.105],[.015,roof+.16]];
    profile(m, elbow, .056, "#425752");
    m.box(.02,roof+.20,0,.14,.035,.53,chrome);
  }
}

function robot(m, { hardware: h, enamel }, x = 0, y = 0, seated = false) {
  const width = h.chassis === "armoured" ? .48 : h.chassis === "scout" ? .36 : .42;
  const hip = seated ? .14 : .44;
  for (const side of [-1, 1]) {
    const z = side * .131;
    m.box(x + (seated ? .1 : .015), y + .015, z, seated ? .24 : .123, seated ? .14 : hip, .13, "#647876");
    if (!seated) m.box(x + .039, y, z, .21, .09, .17, enamel);
    m.box(x + (seated ? .085 : .016), y + hip + .078, side * (width / 2 + .081),
      seated ? .32 : .135, seated ? .13 : .246, .127, enamel);
  }
  m.box(x, y + hip, 0, .295, .34, width, enamel);
  m.box(x + .153, y + hip + .093, 0, .025, .12, .21, "#4b6362");
  const head = y + hip + .366, wide = h.head === 1 ? .50 : .44;
  m.box(x, head, 0, .342, .299, wide, enamel);
  m.box(x + .177, head + .041, 0, .025, .195, wide * .85, "#284447");
  const lights = h.display === "matrix" ? [-.12, -.06, 0, .06, .12] : [-.093, .093];
  for (const eye of lights) m.box(x + .195, head + .113, eye, .016, h.display === "signal" ? .04 : .066, .043, "#c9f4db");
  if (h.aerial % 3 !== 0) {
    m.box(x - .032, head + .299, .105, .035, .095, .035, "#677574");
    m.box(x - .03, head + .38, .105, .062, .047, .062, enamel);
  }
}

function cycle(m, style) {
  for (const x of [-.54, .56]) wheel(m, x, .304, 0, .30, .064, true);
  profile(m, [[-.55, .30], [-.13, .61], [.05, .31], [-.47, .30]], .07, "#466662");
  profile(m, [[-.07, .33], [.41, .65], [.48, .68], [.025, .29]], .062, style.enamel);
  profile(m, [[.40, .80], [.58, .29], [.53, .26], [.34, .79]], .066, "#516862");
  m.box(.37, .755, 0, .09, .055, .37, chrome);
  m.box(-.15, .605, 0, .28, .053, .18, "#594d40");
  if (!style.bare) robot(m, style, -.1, .48, true);
}

function horse(m, x) {
  const coat = "#a77c57";
  m.box(x, .57, 0, 1.08, .42, .39, coat);
  for (const end of [-1, 1]) for (const side of [-1, 1])
    m.box(x + end * .37, 0, side * .135, .115, .62, .105, "#705840");
  m.box(x + .35, .9, 0, .30, .50, .265, coat);
  m.box(x + .53, 1.23, 0, .52, .21, .225, coat);
  for (const s of [-1, 1]) m.box(x + .40, 1.42, s * .083, .08, .12, .058, "#816047");
  m.box(x - .55, .48, 0, .12, .44, .11, "#655344");
}

function cart(m, style) {
  horse(m, .78);
  for (const side of [-1, 1]) {
    wheel(m, -.62, .363, side * .455, .355, .109, true, true);
    m.box(.09, .63, side * .28, 1.61, .07, .065, "#987147");
  }
  m.box(-.68, .49, 0, 1.37, .13, .85, "#a58157");
  for (const side of [-1, 1]) m.box(-.76, .62, side * .39, 1.22, .32, .085, "#bea078");
  if (!style.parked && !style.bare) robot(m, style, -.36, .60, true);
}

function boat(m, { roman }) {
  const bottom = [[-1.51, -.12, -.31], [.78, -.12, -.38], [1.61, -.12, 0], [.78, -.12, .38], [-1.51, -.12, .31]];
  const deck = bottom.map(([x, , z]) => [x * 1.12, .23, z * 1.58]);
  for (let i = 0; i < deck.length; i++) {
    const j = (i + 1) % deck.length;
    m.face([bottom[i], bottom[j], deck[j], deck[i]], roman ? "#a77a4f" : "#4c7175", .86);
  }
  m.face(deck, "#d3ae7e");
  if (roman) {
    m.box(.07, .24, 0, .075, 1.72, .07, "#866547");
    m.face([[-.75, 1.69, -.034], [.14, 1.89, -.034], [.44, .74, .13], [-.61, .71, .10]], "#eadcbb");
  } else {
    m.box(-.46, .23, 0, 1.40, .43, .75, glass);
    m.box(-.46, .66, 0, 1.59, .12, .86, cream);
  }
}

const build = { drive: car, bus, rail: railcar, train: railcar, tram: railcar, cycle, walk: robot, cart, boat,
  horse(m, style) { horse(m, 0); if (!style.bare) robot(m, style, -.10, .93, true); } };

function template(mode, hardware, architecture, parked, bare = false) {
  const hasRider = mode === "walk" || mode === "cycle" || mode === "horse" || mode === "cart";
  const roman = architecture === "roman";
  const key = bare ? mode + "/carrier" : hasRider
    ? [mode, hardware.chassis, hardware.head === 1, hardware.display, hardware.aerial % 3 === 0,
      mode === "cart" && !!parked].join("/")
    : mode === "boat" ? mode + roman : mode;
  if (!templates.has(key)) {
    const mesh = cityMesh();
    build[mode](mesh, { mode, hardware, enamel: instanceEnamel, body: instanceEnamel, roman, parked, bare });
    const radius = .22 + mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map(p => Math.hypot(...p))), 0);
    finishTintedMesh(mesh, radius);
    templates.set(key, mesh);
  }
  return templates.get(key);
}

export function trafficInstances(poses, architecture = "modern") {
  const rides = new Set(), instances = [];
  for (const pose of poses) {
    const mode = names[String(pose.mode || "").toLowerCase()];
    if (!mode || !pose.id || pose.offstage || pose.at?.length !== 3 || !pose.at.every(Number.isFinite)) continue;
    const ride = mode !== "walk" && pose.rideId;
    const heading = Number.isFinite(pose.heading) ? pose.heading : 0;
    const turn = [Math.cos(heading), Math.sin(heading)];
    if (ride) {
      // A route can host several departures. Only passengers riding here, in
      // this direction, occupy the same visible vehicle.
      const here = [mode, ride, ...pose.at.map(n => Math.round(n * 50)), ...turn.map(n => Math.round(n * 100))].join("/");
      if (rides.has(here)) continue;
      rides.add(here);
    }
    const id = ride || pose.id, hardware = robotHardware(String(pose.driver || pose.id));
    const scale = (Number.isFinite(pose.scale) && pose.scale > 0 ? pose.scale : 1) *
      (pose.child && pose.posture !== "sleeping" && (mode === "walk" || mode === "cycle") ? .77 : 1);
    const style = pose.architecture || architecture;
    let body;
    if (mode === "walk") body = { id: pose.id, hardware, posture: pose.posture === "sleeping" ? "sleeping" : "standing",
      idle: (!pose.moving && !pose.stride) || pose.stage === "waiting" || pose.footFlow === "waiting" };
    else if (saddles[mode] && !pose.parked) {
      const [x, surface] = saddles[mode];
      const at = [pose.at[0] + x * scale * turn[0], pose.at[1] + (surface - robotSeatHeight) * scale, pose.at[2] + x * scale * turn[1]];
      body = { id: pose.driver || pose.id, hardware, posture: "riding", at, carrierMesh: template(mode, hardware, style, false, true) };
    }
    instances.push({ id, mode, at: pose.at, heading, scale, turn,
      ...(body && { body }), ...(pose.footFlow && { footFlow: pose.footFlow }), ...(pose.alpha !== undefined && { alpha: pose.alpha }),
      ...(pose.navigation && { navigation: pose.navigation }),
      ...(pose.service && { service: pose.service, vehicleId: pose.vehicleId, passengers: pose.passengers || [],
        stop: pose.stop, nextStop: pose.nextStop, lap: pose.lap, waiting: pose.waiting,
        layoverUntil: pose.layoverUntil, stopName: pose.stopName, nextStopName: pose.nextStopName }),
      ...(pose.driver && { driver: pose.driver, vehicleId: pose.vehicleId, parked: pose.parked,
        parkingPlace: pose.parkingPlace, waiting: pose.waiting, from: pose.from, to: pose.to }),
      step: mode === "walk" && !body.idle && Number.isFinite(pose.stride) ? Math.sin(pose.stride * 7 / scale) : 0,
      ink: materialRgb(mode === "drive" ? carColors[hardware.finish] : robotEnamel(hardware)),
      mesh: body?.posture === "sleeping" ? simpleSleepingRobot(hardware) : template(mode, hardware, style, pose.parked) });
  }
  return instances;
}
