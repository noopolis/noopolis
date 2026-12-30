// Roadside equipment in metres. Only the two lamp states, the warning triangle and the
// skates are meshes. The carrier, platform and car travel on the same road frame.
import { CITY_UNIT } from "@noopolis/model";
import { MODEL_PER_METRE, robotEnamel, robotHardware, type Point } from "../layout/index.ts";
import { lookModel, lookWhole, restingSize } from "./body-look-models.ts";
import { cityMesh, materialRgb, selfLit, type CityMesh } from "./city-mesh.ts";
import { seatedRobotMesh } from "./robot-stand-in.ts";
import { vehicleSeatWorld } from "./vehicle-interiors.ts";
import { chrome, wheel } from "./vehicle-parts.ts";
import type { BodyTraffic, SeatedRider } from "./body-parts.ts";
import type { FleetState } from "./traffic-models.ts";
import type { TrafficItem } from "./scene-input.ts";

const frame = "#28333c", steel = "#58626a", deck = "#868e92", paint = "#f0eee3";
const stripe = "#de4a19", yellow = "#ffb128", tyre = "#25292d", cabDash = "#31373d", cabSeat = "#3c434a", cabBack = "#2f353b", cabGlass = "#9ac0d4";
const models = new Map<string, CityMesh>();
function model(id: string, draw: (mesh: CityMesh) => void) {
  let mesh = models.get(id);
  if (!mesh) {
    mesh = cityMesh();
    draw(mesh);
    models.set(id, mesh);
  }
  return mesh;
}

function pillar(m: CityMesh, x0: number, y0: number, x1: number, y1: number, z: number, dx: number, dz: number, color: string): void {
  const z0 = z - dz / 2, z1 = z + dz / 2;
  for (const s of [z0, z1]) m.face([[x0 - dx, y0, s], [x0, y0, s], [x1, y1, s], [x1 - dx, y1, s]], color);
  m.face([[x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0]], color);
  m.face([[x0 - dx, y0, z1], [x0 - dx, y0, z0], [x1 - dx, y1, z0], [x1 - dx, y1, z1]], color);
}

function truck(amber: boolean, right: boolean) {
  return model(`truck/${amber}/${right}`, m => {
    m.radius = 5.3;
    m.box(-.05, .39, 0, 8.6, .31, 1.57, frame);
    for (const z of [-.56, .56]) m.box(-1.25, .65, z, 6.37, .16, .15, steel);
    // Flatbed with two rows of tie downs, side reflectors and a headboard.
    m.box(-1.25, .8, 0, 6.48, .16, 2.26, deck);
    m.box(1.95, .96, 0, .12, .94, 2.25, frame);
    for (const z of [-.81, -.59, .59, .81]) m.box(-1.25, .961, z, 6.45, .012, .08, steel);
    for (let i = 0; i < 7; i++) m.box(1.92, 1.9, (i - 3) * .34, .08, .51, .06, steel);
    m.box(1.92, 2.41, 0, .08, .09, 2.16, stripe);
    // Open forward cab with interior floor, seats, dash, steering wheel and window pillars.
    m.box(3.24, .64, 0, 2.32, .40, 2.16, paint);
    m.box(3.24, 1.04, 0, 2.24, .08, 2.06, frame);
    m.box(4.21, 1.04, 0, .38, .54, 2.16, paint);
    m.box(2.15, .64, 0, .14, 2.00, 2.16, paint);
    m.box(4.06, 1.12, 0, .34, .44, 1.96, cabDash);
    m.box(3.72, 1.48, right ? .48 : -.48, .10, .34, .34, tyre);
    m.box(3.10, 2.54, 0, 2.04, .10, 2.16, paint);
    m.box(3.08, 2.64, 0, 2.05, .07, 2.18, paint);
    m.box(4.428, 1.27, 0, .06, .16, 2.17, stripe);
    m.box(4.32, .36, 0, .34, .35, 2.23, frame);
    m.box(4.42, .78, 0, .08, .45, 1.27, tyre);
    for (let n = 0; n < 4; n++) m.box(4.465, .82 + n * .104, 0, .01, .025, 1.2, chrome);
    m.box(4.494, .43, 0, .013, .14, .53, paint);
    m.box(-4.42, .46, 0, .15, .29, 2.23, frame);
    m.box(-4.496, .50, 0, .008, .14, .53, paint);
    m.box(2.64, 2.71, 0, .37, .095, 1.75, frame);
    for (const side of [-1, 1]) {
      const wall = side * 1.085;
      m.box(3.24, 1.04, side * 1.03, 2.28, .54, .10, paint);
      m.box(2.38, 1.56, side * 1.03, .36, 1.02, .10, paint);
      pillar(m, 4.38, 1.56, 4.12, 2.58, side * 1.03, .11, .10, paint);
      m.box(3.16, 1.12, side * .48, .44, .18, .46, cabSeat);
      m.box(2.94, 1.22, side * .48, .12, .68, .44, cabBack);
      m.box(2.53, 1.07, wall, .015, 1.46, .025, steel);
      m.box(2.75, 1.44, wall, .23, .052, .04, frame);
      m.box(4.03, 1.98, side * 1.15, .11, .38, .11, frame);
      m.box(3.08, 1.19, wall, 2.14, .17, .025, stripe);
      m.box(4.439, .81, side * .84, .04, .23, .35, selfLit("#f9f6da"));
      m.box(-4.498, .52, side * .89, .01, .16, .29, selfLit("#cc2715"));
      m.box(-1.1, .32, side * .91, 1.6, .42, .39, steel);
      m.box(-1.1, .33, side * 1.109, 1.54, .38, .01, chrome);
      for (const x of [-3.45, -2.43, 3.27]) {
        m.box(x, .59, side * .98, 1, .16, .36, tyre);
        wheel(m, x, .39, side * 1.01, .39, .31);
      }
      for (let i = 0; i < 16; i++) {
        const x = -4.27 + .4 * i;
        m.box(x, .82, side * 1.133, .35, .105, .02, i % 2 ? paint : stripe);
        m.box(x, .94, side * 1.084, .12, .065, .065, frame);
      }
      m.box(2.64, 2.805, side * .46, .34, .16, .84, amber ? selfLit("#ffbd18") : "#994608");
    }
  });
}

function truckGlass() {
  return model("truck/glass", m => {
    m.radius = 5.3;
    // Translucent front windscreen and side windows drawn over the seated cab occupants.
    m.face([[4.36, 1.58, -.99], [4.36, 1.58, .99], [4.11, 2.55, .99], [4.11, 2.55, -.99]], cabGlass);
    for (const side of [-1, 1]) {
      const z = side * 1.04;
      m.face([[2.58, 1.58, z], [4.26, 1.58, z], [4.05, 2.54, z], [2.58, 2.54, z]], cabGlass);
    }
  });
}

function triangle() {
  return model("triangle", m => {
    m.radius = .8;
    for (const z of [-.17,.17]) m.box(0, .008, z, .45, .035, .04, frame);
    m.box(0, .04, 0, .05, .06, .54, frame);
    for (const side of [-1, 1]) {
      const ring = (r: number): Point[] => [0,1,2].map(n => [side * .018, .27 + r * Math.cos(n * 2.0944), r * Math.sin(n * 2.0944)]);
      for (let j = 0; j < 3; j++) {
        const n = (j + 1) % 3, outer = ring(.33), inner = ring(.195);
        m.face([outer[j]!, outer[n]!, inner[n]!, inner[j]!], selfLit("#ee2614"));
      }
    }
  });
}

const unit = 1 / CITY_UNIT;
type RecoveryItem = TrafficItem & { id?: string; heading?: number; fleet?: FleetState };

function cabRiders(item: RecoveryItem, right: boolean, passenger?: string, sweeping?: boolean): SeatedRider[] {
  const turn: readonly [number, number] = [item.turn[0] ?? 1, item.turn[1] ?? 0];
  const heading = item.heading ?? Math.atan2(turn[1], turn[0]);
  const looks = item.fleet?.looks, size = 1 / MODEL_PER_METRE;
  const driverId = (item.id ?? "response/tow") + "/driver";
  const seats: [string, number][] = sweeping ? [] : [[driverId, right ? .48 : -.48]];
  if (passenger) seats.push([passenger, right ? -.48 : .48]);
  return seats.map(([id, z]): SeatedRider => {
    const hardware = robotHardware(id), look = lookModel(looks?.(id) ?? "person", id, "seated", false, undefined, looks?.profile?.(id));
    return {
      id, hardware, posture: "seated", idle: true, heading,
      at: vehicleSeatWorld(item.at, turn, unit, { x: 3.18, y: 1.38, z, scale: size, posture: "seated" }),
      scale: look ? restingSize(look, unit * size) : unit * size,
      ink: look?.ink ?? materialRgb(robotEnamel(hardware)),
      fallbackMesh: look ? lookWhole(look) : seatedRobotMesh(hardware),
      ...(look && { look }),
    };
  });
}

function part(item: RecoveryItem, mesh: CityMesh, along = 0, y = 0, extra?: Partial<BodyTraffic>): TrafficItem {
  const x = item.at[0]! + item.turn[0]! * along * unit, z = item.at[2]! + item.turn[1]! * along * unit;
  return { mesh, at: [x, item.at[1]! + y * unit, z], turn: item.turn, scale: unit, step: 0, ink: item.ink, ...extra } as TrafficItem;
}

export function recoveryParts(item: RecoveryItem): TrafficItem[] {
  const gear = item.tow!;
  if (gear.kind === "triangle") return [part(item, triangle())];
  const right = !!gear.right;
  const result = [part(item, truck(gear.amber, right), 0, 0, {
    canopy: { mesh: truckGlass(), alpha: .30 },
    riders: cabRiders(item, right, gear.passenger, gear.sweeping),
  })];
  if (gear.reach > 0) {
    const skates = model("skates", m => {
      m.radius = 3;
      for (const side of [-1, 1]) m.box(0, -.065, side * .82, 4.65, .067, .41, yellow);
    });
    result.push(part(item, skates, -1.25 - gear.reach, Math.max(.07, gear.height)));
  }
  return result;
}
