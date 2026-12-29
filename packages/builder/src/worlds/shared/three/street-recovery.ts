// Roadside equipment in metres. Only the two lamp states, the warning triangle and the
// skates are meshes. The carrier, platform and car travel on the same road frame.
import { CITY_UNIT } from "@noopolis/model";
import type { CarBody, Point } from "../layout/index.ts";
import { cityMesh, selfLit, type CityMesh } from "./city-mesh.ts";
import { chrome, glass, profile, wheel } from "./vehicle-parts.ts";
import type { TrafficItem } from "./scene-input.ts";

const frame = "#28333c", steel = "#58626a", deck = "#868e92", paint = "#f0eee3";
const stripe = "#de4a19", yellow = "#ffb128", tyre = "#25292d";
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

function truck(amber: boolean) {
  return model("truck/" + amber, m => {
    m.radius = 5.3;
    m.box(-.05, .39, 0, 8.6, .31, 1.57, frame);
    for (const z of [-.56, .56]) m.box(-1.25, .65, z, 6.37, .16, .15, steel);
    // Flatbed with two rows of tie downs, side reflectors and a headboard.
    m.box(-1.25, .8, 0, 6.48, .16, 2.26, deck);
    m.box(1.95, .96, 0, .12, .94, 2.25, frame);
    for (const z of [-.81, -.59, .59, .81]) m.box(-1.25, .961, z, 6.45, .012, .08, steel);
    for (let i = 0; i < 7; i++) m.box(1.92, 1.9, (i - 3) * .34, .08, .51, .06, steel);
    m.box(1.92, 2.41, 0, .08, .09, 2.16, stripe);
    // Short, forward cab. Its windscreen recedes behind the leading edge of the roof.
    profile(m, [[2.08,.64],[4.4,.64],[4.4,1.56],[4.13,2.52],[3.91,2.64],[2.12,2.64]], 2.16, paint, [steel, paint, glass]);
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
      m.face([[2.62,1.6,wall],[4.29,1.6,wall],[4.08,2.48,wall],[2.62,2.48,wall]], glass);
      m.box(3.86, 1.57, wall, .06, .94, .025, frame);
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
function part(item: TrafficItem, mesh: CityMesh, along = 0, y = 0): TrafficItem {
  const x = item.at[0]! + item.turn[0]! * along * unit, z = item.at[2]! + item.turn[1]! * along * unit;
  return { mesh, at: [x, item.at[1]! + y * unit, z], turn: item.turn, scale: unit, step: 0, ink: item.ink };
}

export function recoveryParts(item: TrafficItem): TrafficItem[] {
  const gear = item.tow!;
  if (gear.kind === "triangle") return [part(item, triangle())];
  const result = [part(item, truck(gear.amber))];
  if (gear.reach > 0) {
    const skates = model("skates", m => {
      m.radius = 3;
      for (const side of [-1, 1]) m.box(0, -.065, side * .82, 4.65, .067, .41, yellow);
    });
    result.push(part(item, skates, -1.25 - gear.reach, Math.max(.07, gear.height)));
  }
  return result;
}

// Both front and rear indicators are visible at every level of detail, even outside the close cabin.
export function hazards(item: TrafficItem, body: CarBody) {
  const lamps = model("hazards/" + body.nose, m => {
    m.radius = body.nose + .3;
    const van = body.nose > 2.4;
    for (const side of [-1,1]) for (const x of [body.nose, body.tail])
      m.box(x * .95, van ? .86 : .595, side * (body.half - .094), .14, .093, .213, selfLit("#ffad05"));
  });
  return part(item, lamps);
}
