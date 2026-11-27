import { cityMesh, illuminated } from "./city-mesh.js";
import { robotEnamel, robotHardware } from "./robot-design.js";

// Local +X is the direction of travel. Every dimension is in the city's model metres.
const glass = "#385b64", tyres = "#34413f", chrome = "#b9cbc0", cream = "#f3e4be";
const carColors = ["#e5805e", "#79a899", "#d2a45b", "#80a6b4", "#bc7c80", "#72988b", "#d6b884", "#8694ad", "#9db8ad"];
const names = { walk: "walk", drive: "drive", car: "drive", bicycle: "cycle", cycle: "cycle",
  bus: "bus", rail: "rail", train: "rail", tram: "rail", horse: "horse", mount: "horse", cart: "cart", boat: "boat" };
const templates = new Map();
const tintMaterial = "#ff00ff", inks = new Map();

function unitRgb(hex) {
  if (!inks.has(hex)) {
    const bits = parseInt(hex.slice(1), 16);
    inks.set(hex, [bits >> 16, (bits >> 8) & 255, bits & 255].map(n => n / 255));
  }
  return inks.get(hex);
}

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

function transit(m, { mode }) {
  const tram = mode === "rail", length = tram ? 5.25 : 4.18, width = tram ? 1.19 : 1.12;
  const half = length / 2, body = tram ? "#c16b52" : "#518f91";
  m.box(0, .13, 0, length - .16, .3, width - .12, tyres);
  m.box(0, .28, 0, length, .44, width, body);
  m.box(0, .69, 0, length - .07, .53, width - .035, glass);
  m.box(0, 1.19, 0, length + .04, .13, width + .04, cream);
  for (const side of [-1, 1]) {
    const z = side * width / 2;
    m.box(0, .58, z, length, .09, .025, cream);
    for (let x = -half + .14; x < half - .1; x += tram ? .73 : .68)
      m.box(x, .67, z, .065, .52, .033, cream);
    for (const axle of [-1, 1]) wheel(m, axle * half * .65, .216, side * (width / 2 - .055), .214, .13);
    m.box(half + .023, .43, side * .38, .045, .085, .18, illuminated("#fff0b0"));
  }
  m.box(half + .002, 1.02, 0, .042, .12, width * .58, illuminated("#eabe73"));
  if (tram) {
    profile(m, [[-.46, 1.31], [-.12, 1.6], [.26, 1.57], [-.12, 1.49]], .065, "#475a55");
    m.box(-.08, 1.58, 0, .3, .047, .72, chrome);
  } else m.box(-.59, 1.31, 0, .9, .1, .75, "#adc2b8");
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
  robot(m, style, -.1, .48, true);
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
  if (!style.parked) robot(m, style, -.36, .60, true);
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

const build = { drive: car, bus: transit, rail: transit, cycle, walk: robot, cart, boat,
  horse(m, style) { horse(m, 0); robot(m, style, -.10, .93, true); } };

function template(mode, hardware, architecture, parked) {
  const hasRider = mode === "walk" || mode === "cycle" || mode === "horse" || mode === "cart";
  const roman = architecture === "roman";
  const key = hasRider
    ? [mode, hardware.chassis, hardware.head === 1, hardware.display, hardware.aerial % 3 === 0,
      mode === "cart" && !!parked].join("/")
    : mode === "boat" ? mode + roman : mode;
  if (!templates.has(key)) {
    const mesh = cityMesh();
    build[mode](mesh, { mode, hardware, enamel: tintMaterial, body: tintMaterial, roman, parked });
    // City materials already include face shading. Store the enamel's shading in
    // the local mesh so every finish can share one draw call and one vertex buffer.
    for (const face of mesh.faces) {
      const [r, g, b] = face.paint.rgb;
      if (r === b && g === 0) face.tint = r;
    }
    for (let i = 0; i < mesh.vertices.length; i += 6) {
      if (mesh.vertices[i + 3] === mesh.vertices[i + 5] && mesh.vertices[i + 4] === 0)
        mesh.vertices[i + 3] *= -1;
    }
    mesh.radius = .22 + mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map(p => Math.hypot(...p))), 0);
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
      (pose.child && (mode === "walk" || mode === "cycle") ? .77 : 1);
    instances.push({ id, mode, at: pose.at, heading, scale, turn,
      ...(pose.navigation && { navigation: pose.navigation }),
      ...(pose.service && { service: pose.service, vehicleId: pose.vehicleId, passengers: pose.passengers || [],
        stop: pose.stop, nextStop: pose.nextStop, lap: pose.lap, waiting: pose.waiting }),
      ...(pose.driver && { driver: pose.driver, vehicleId: pose.vehicleId, parked: pose.parked,
        parkingPlace: pose.parkingPlace, waiting: pose.waiting, from: pose.from, to: pose.to }),
      step: mode === "walk" && Number.isFinite(pose.stride) ? Math.sin(pose.stride * 7 / scale) : 0,
      ink: unitRgb(mode === "drive" ? carColors[hardware.finish] : robotEnamel(hardware)),
      mesh: template(mode, hardware, pose.architecture || architecture, pose.parked) });
  }
  return instances;
}
