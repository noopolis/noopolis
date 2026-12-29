// Sculpted true-scale 3D vehicles for the 2026 G20 Miami Summit at Trump National Doral, reusing the street
// engine's automotive geometry builders (carBody, headLamps, topAt, wheel) for realistic sloped hoods, raked glass
// cabins, arched wheel cutouts, cylindrical spoked wheels, side mirrors, chrome grilles, fender flags, and lights.
import { citySolids, illuminated, selfLit, type CitySolids } from "../../../shared/layout/index.ts";
import { carBody, headLamps, topAt, wheel, type CarShape, type MeshSink } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { appendFaces } from "./city-detail-parts.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";

const u = (m: number): number => m / CITY_UNIT;

const OBSIDIAN = "#111419", TINT_GLASS = "#1a2a38", CHROME = "#d4dae2", TYRE = "#191c20";
const POLICE_WHITE = "#f4f6f9", POLICE_NAVY = "#16202e", MARINE_GREEN = "#1c3c28", MARINE_WHITE = "#f4f2ec";
const HEADLIGHT = illuminated("#fff4c8", true);
const TAILLIGHT = selfLit("#e8241a");
const STROBE_RED = selfLit("#ff2020");
const STROBE_BLUE = selfLit("#1e7cff");

// Converts a local vehicle-space CitySolids (+X forward, +Y up) into world CitySolids faces.
function appendLocalVehicle(sink: BackdropSink, build: (v: MeshSink) => void, cx: number, y0: number, cz: number, yaw: number): void {
  const local: CitySolids = citySolids();
  build(local);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const world = citySolids();
  for (const { points, paint } of local.faces) {
    const wPts = points.map((p): [number, number, number] => {
      const lx = p[0] ?? 0, ly = p[1] ?? 0, lz = p[2] ?? 0;
      return [cx + c * lx - s * lz, y0 + ly, cz + s * lx + c * lz];
    });
    world.faces.push({ points: wPts, paint, owner: null });
  }
  appendFaces(sink, world.faces);
}

// Sculpted true-scale automotive shapes in scene units (1 unit = 2.4 m).
const LIMO_SHAPE: CarShape = {
  half: u(2.78), side: u(1.03), waist: u(1.02), radius: u(0.37), clearance: u(0.22), axles: [u(1.78), -u(1.76)],
  top: [
    [u(2.78), u(0.68)], [u(2.65), u(0.84)], [u(2.32), u(0.95)], [u(1.12), u(1.04)],
    [-u(1.68), u(1.04)], [-u(2.12), u(1.05)], [-u(2.68), u(0.98)], [-u(2.78), u(0.80)],
  ],
  cabin: [[u(1.12), u(1.04)], [u(0.45), u(1.58)], [-u(1.42), u(1.58)], [-u(2.12), u(1.05)]],
};

const SUV_SHAPE: CarShape = {
  half: u(2.85), side: u(1.05), waist: u(1.14), radius: u(0.42), clearance: u(0.26), axles: [u(1.78), -u(1.72)],
  top: [
    [u(2.85), u(0.76)], [u(2.72), u(0.98)], [u(2.42), u(1.10)], [u(1.18), u(1.16)],
    [-u(2.68), u(1.16)], [-u(2.85), u(1.02)],
  ],
  cabin: [[u(1.18), u(1.16)], [u(0.62), u(1.92)], [-u(2.48), u(1.90)], [-u(2.74), u(1.16)]],
};

const CRUISER_SHAPE: CarShape = {
  half: u(2.52), side: u(0.98), waist: u(0.96), radius: u(0.36), clearance: u(0.21), axles: [u(1.52), -u(1.48)],
  top: [
    [u(2.52), u(0.64)], [u(2.38), u(0.80)], [u(2.05), u(0.90)], [u(0.92), u(0.98)],
    [-u(1.38), u(0.98)], [-u(1.88), u(1.00)], [-u(2.42), u(0.94)], [-u(2.52), u(0.78)],
  ],
  cabin: [[u(0.92), u(0.98)], [u(0.24), u(1.52)], [-u(1.08), u(1.52)], [-u(1.88), u(1.00)]],
};

const VAN_SHAPE: CarShape = {
  half: u(2.95), side: u(1.04), waist: u(1.16), radius: u(0.38), clearance: u(0.25), axles: [u(1.85), -u(1.72)],
  top: [
    [u(2.95), u(0.74)], [u(2.80), u(0.96)], [u(2.38), u(1.12)], [u(1.58), u(1.18)],
    [-u(2.82), u(1.18)], [-u(2.95), u(1.06)],
  ],
  cabin: [[u(1.58), u(1.18)], [u(0.92), u(2.34)], [-u(2.74), u(2.34)], [-u(2.90), u(1.18)]],
};

function addRearLamps(v: MeshSink, shape: CarShape): void {
  const y = topAt(shape, -shape.half) - u(0.14);
  for (const side of [-1, 1]) v.box(-shape.half - u(0.01), y, side * shape.side * 0.68, u(0.06), u(0.14), u(0.32), TAILLIGHT);
}

/** Armored black Presidential Limousine ("The Beast", 5.56 m) with US/Presidential fender flags and chrome grille. */
export function drawPresidentialLimo(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    carBody(v, LIMO_SHAPE, OBSIDIAN);
    headLamps(v, LIMO_SHAPE, HEADLIGHT);
    addRearLamps(v, LIMO_SHAPE);
    // Chrome presidential grille, side window chrome beltline & US/Presidential fender flags.
    v.box(LIMO_SHAPE.half + u(0.01), u(0.62), 0, u(0.05), u(0.28), u(1.05), CHROME);
    v.box(0, u(1.01), 0, u(4.6), u(0.04), LIMO_SHAPE.side * 2.02, CHROME);
    for (const side of [-1, 1]) {
      v.box(u(1.98), u(0.96), side * u(0.96), u(0.03), u(0.36), u(0.03), CHROME);
      v.box(u(1.88), u(1.14), side * u(0.96), u(0.26), u(0.16), u(0.03), side > 0 ? "#b22234" : "#1c3468");
    }
  }, cx, y0, cz, yaw);
}

/** Secret Service Black Armored SUV (Suburban/Escalade, 5.7 m) with comms antennas and red/blue grille strobes. */
export function drawSecretServiceSuv(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number, strobes = true): void {
  appendLocalVehicle(sink, (v) => {
    carBody(v, SUV_SHAPE, OBSIDIAN);
    headLamps(v, SUV_SHAPE, HEADLIGHT);
    addRearLamps(v, SUV_SHAPE);
    v.box(SUV_SHAPE.half + u(0.01), u(0.72), 0, u(0.05), u(0.36), u(1.12), CHROME);
    v.box(-u(1.5), u(1.92), 0, u(0.03), u(0.68), u(0.03), "#202428");
    for (const side of [-1, 1]) v.box(-u(0.4), u(0.28), side * u(1.04), u(3.2), u(0.08), u(0.16), "#2c3138");
    if (strobes) {
      v.box(SUV_SHAPE.half + u(0.02), u(0.84), u(0.26), u(0.04), u(0.1), u(0.18), STROBE_RED);
      v.box(SUV_SHAPE.half + u(0.02), u(0.84), -u(0.26), u(0.04), u(0.1), u(0.18), STROBE_BLUE);
    }
  }, cx, y0, cz, yaw);
}

/** Miami-Dade / Secret Service black-and-white Police Interceptor Cruiser with push bumper and red/blue lightbar. */
export function drawPoliceCruiser(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    carBody(v, CRUISER_SHAPE, POLICE_NAVY);
    headLamps(v, CRUISER_SHAPE, HEADLIGHT);
    addRearLamps(v, CRUISER_SHAPE);
    v.box(-u(0.06), u(0.32), 0, u(2.05), u(0.66), CRUISER_SHAPE.side * 2.02, POLICE_WHITE);
    v.box(-u(0.4), u(1.50), 0, u(1.38), u(0.06), CRUISER_SHAPE.side * 1.56, POLICE_WHITE);
    v.box(CRUISER_SHAPE.half + u(0.06), u(0.36), 0, u(0.14), u(0.46), u(1.06), "#1d2126");
    v.box(-u(0.35), u(1.56), 0, u(0.24), u(0.12), u(1.22), "#262b31");
    v.box(-u(0.35), u(1.57), u(0.34), u(0.22), u(0.14), u(0.5), STROBE_RED);
    v.box(-u(0.35), u(1.57), -u(0.34), u(0.22), u(0.14), u(0.5), STROBE_BLUE);
  }, cx, y0, cz, yaw);
}

/** Police Escort Motorcycle with spoked wheels, white fairing, windscreen, saddlebags, strobe mast, and officer. */
export function drawPoliceMotorcycle(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    wheel(v, u(0.76), u(0.32), 0, u(0.32), u(0.16));
    wheel(v, -u(0.76), u(0.32), 0, u(0.32), u(0.16));
    v.box(0, u(0.46), 0, u(1.55), u(0.42), u(0.36), POLICE_WHITE);
    v.box(u(0.52), u(0.84), 0, u(0.38), u(0.42), u(0.54), POLICE_WHITE);
    v.box(u(0.56), u(1.24), 0, u(0.1), u(0.28), u(0.46), TINT_GLASS);
    v.box(u(0.74), u(0.92), 0, u(0.06), u(0.16), u(0.18), HEADLIGHT);
    for (const side of [-1, 1]) v.box(-u(0.52), u(0.46), side * u(0.28), u(0.52), u(0.34), u(0.22), POLICE_WHITE);
    v.box(-u(0.78), u(0.84), u(0.24), u(0.04), u(0.88), u(0.04), CHROME);
    v.box(-u(0.78), u(1.70), u(0.24), u(0.12), u(0.15), u(0.12), STROBE_BLUE);
    v.box(-u(0.08), u(0.88), 0, u(0.36), u(0.62), u(0.42), POLICE_NAVY);
    v.box(-u(0.05), u(1.50), 0, u(0.24), u(0.26), u(0.24), POLICE_WHITE);
  }, cx, y0, cz, yaw);
}

/** Black VIP Delegation Sprinter Van (5.9 m) with sloped bonnet, tinted panoramic cabin, and gold trim. */
export function drawVipVan(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    carBody(v, VAN_SHAPE, OBSIDIAN);
    headLamps(v, VAN_SHAPE, HEADLIGHT);
    addRearLamps(v, VAN_SHAPE);
    v.box(0, u(0.96), 0, u(5.4), u(0.06), VAN_SHAPE.side * 2.02, "#c8a850");
  }, cx, y0, cz, yaw);
}

/** Summit Delegation Charter Coach Bus (12.0 m) on NW 87th Avenue. */
export function drawCharterBus(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    const len = u(12.0), wid = u(2.55), r = u(0.48);
    v.box(0, u(0.38), 0, len, u(1.15), wid, "#1c283a");
    v.box(0, u(1.53), 0, len, u(1.95), wid, "#f4f1ea");
    v.box(0, u(1.76), 0, len * 0.94, u(1.22), wid * 1.01, TINT_GLASS);
    v.box(0, u(3.48), 0, u(3.6), u(0.26), u(1.6), "#d6d2c8");
    for (const side of [-1, 1]) {
      for (const x of [u(3.8), -u(3.1), -u(4.4)]) wheel(v, x, r, side * (wid * 0.46), r, u(0.28));
    }
  }, cx, y0, cz, yaw);
}

/** Trump National Doral Resort Electric Golf Cart (2.4 m) with canopy roof, seats, spoked wheels, and golf bags. */
export function drawGolfCart(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    const wid = u(1.2), r = u(0.23);
    v.box(0, u(0.22), 0, u(2.4), u(0.55), wid, "#f7f5f0");
    v.box(-u(0.15), u(0.77), 0, u(0.65), u(0.45), wid * 0.88, "#d4c3a4");
    for (const [dx, dz] of [[u(0.75), wid * 0.42], [u(0.75), -wid * 0.42], [-u(0.85), wid * 0.42], [-u(0.85), -wid * 0.42]] as const) {
      v.box(dx, u(0.75), dz, u(0.05), u(1.05), u(0.05), "#2c3138");
    }
    v.box(0, u(1.78), 0, u(2.05), u(0.08), wid * 0.96, "#f5f2ea");
    v.box(-u(0.95), u(0.72), 0, u(0.32), u(0.82), u(0.68), "#22344d");
    for (const side of [-1, 1]) {
      for (const x of [u(0.82), -u(0.82)]) wheel(v, x, r, side * (wid * 0.46), r, u(0.16));
    }
  }, cx, y0, cz, yaw);
}

/** Miami-Dade Fire Rescue Ambulance (6.4 m) staged near the G20 perimeter. */
export function drawRescueAmbulance(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    const wid = u(2.25), r = u(0.4);
    v.box(-u(0.95), u(0.35), 0, u(4.2), u(2.25), wid, "#f6f5f2");
    v.box(-u(0.95), u(1.15), 0, u(4.22), u(0.36), wid * 1.01, "#c82424");
    v.box(u(2.05), u(0.35), 0, u(2.0), u(1.75), wid * 0.92, "#f6f5f2");
    v.box(u(2.05), u(1.15), 0, u(1.4), u(0.62), wid * 0.94, TINT_GLASS);
    v.box(u(2.05), u(2.12), 0, u(0.24), u(0.16), u(1.3), STROBE_RED);
    for (const side of [-1, 1]) {
      for (const x of [u(2.1), -u(1.7)]) wheel(v, x, r, side * (wid * 0.46), r, u(0.26));
    }
  }, cx, y0, cz, yaw);
}

/** VIP Marine One Helicopter (VH-3D / VH-92, dark Marine green with white top) on the Blue Monster LZ. */
export function drawMarineOneHelicopter(sink: BackdropSink, cx: number, y0: number, cz: number, yaw: number): void {
  appendLocalVehicle(sink, (v) => {
    for (const side of [-1, 1]) wheel(v, u(1.2), u(0.35), side * u(1.5), u(0.35), u(0.24));
    v.box(u(5.0), 0, 0, u(0.55), u(0.55), u(0.35), TYRE);
    v.box(0, u(0.7), 0, u(9.2), u(1.45), u(2.55), MARINE_GREEN);
    v.box(0, u(2.15), 0, u(8.2), u(1.15), u(2.25), MARINE_WHITE);
    v.box(u(5.2), u(0.95), 0, u(2.0), u(1.55), u(2.1), MARINE_GREEN);
    v.box(u(5.2), u(1.75), 0, u(1.4), u(0.82), u(2.15), TINT_GLASS);
    v.box(-u(7.6), u(1.85), 0, u(6.6), u(0.95), u(0.92), MARINE_GREEN);
    v.box(-u(10.6), u(2.1), 0, u(1.3), u(2.4), u(0.28), MARINE_GREEN);
    v.box(u(0.8), u(3.3), 0, u(0.55), u(1.1), u(0.55), "#262a2e");
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      v.box(u(0.8) + Math.cos(a) * u(4.2), u(4.32), Math.sin(a) * u(4.2), u(8.2), u(0.08), u(0.42), "#1f2328", a);
    }
    v.box(-u(10.8), u(4.1), u(0.3), u(0.18), u(2.4), u(0.08), "#1f2328");
  }, cx, y0, cz, yaw);
}
