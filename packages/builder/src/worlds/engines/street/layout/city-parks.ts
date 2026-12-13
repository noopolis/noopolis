import { fitFixture, type CitySolids } from "../../../shared/layout/index.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

// Keep the gravel walk through the park open. Short branches end in standing
// places on the grass. Trees and the two benches bound the usable lawn.
function parkPaths(place: StreetBuilding, stay: Point3, width: number, depth: number, side: number, reach: number,
  treeRadius: number, scale: number): void {
  const [cx, base, cz] = stay, pace = .88 * scale, half = .30 * scale;
  const beds = [-1, 1].flatMap(a => [-1, 1].map((b): Point2 => [place.x + a * width * .37, place.z + b * depth * .32]));
  const clear = (x: number, z: number) => Math.abs(x - cx) < width / 2 - half && Math.abs(z - place.z) < depth / 2 - half &&
    beds.every(([tx, tz]) => Math.hypot(x - tx, z - tz) > treeRadius + half) &&
    [-1, 1].every(dir => Math.abs(x - cx - dir * reach * .73) > .63 + half ||
      Math.abs(z - cz + side * .6) > .26 + half);
  const point = (x: number, z: number): Point3 => [x, Math.abs(z - cz) < .4 && Math.abs(x - cx) <= reach + .4 ? base + .005 : base - .026, z];
  const edges: [Point3, Point3][] = [], tips: Point3[] = [];
  for (const row of [0, 3, -3]) {
    const z = cz + row * pace, center = row ? point(cx, z) : stay;
    if (!clear(cx, z)) continue;
    if (row) edges.push([stay, center]);
    for (const dir of [-1, 1]) {
      let previous = center;
      for (let i = 1; ; i++) {
        const x = cx + dir * i * pace;
        if (!clear(x, z) || !clear((x + previous[0]) / 2, z)) break;
        const junction = point(x, z);
        edges.push([previous, junction]);
        previous = junction;
        for (const dz of [side, -side]) {
          const far = z + dz * pace;
          if (!clear(x, far) || !clear(x, (z + far) / 2)) continue;
          const tip = point(x, far);
          edges.push([junction, tip]);
          tips.push(tip);
        }
      }
    }
  }
  place.parkPaths = edges;
  place.rest = tips;
}

// The gate, central path and bench path are also the route anchors for visitors.
export function layOutPark(place: StreetBuilding, metropolis: boolean): void {
  const { x, z } = place, side = metropolis ? place.side : -place.side;
  if (metropolis || !place.shell?.width) {
    place.shell = { width: metropolis ? 10.8 : 6.8, depth: metropolis ? 7.4 : 4.7,
      base: .34, height: 1.7, first: 0, end: 0 };
    place.entrance = [x, .34, z + side * place.shell.depth / 2];
  }
  const { width, depth, base } = place.shell;
  place.stay = [x, base, z - side * depth * .08];
  parkPaths(place, place.stay, width, depth, side, width * .31, metropolis ? .88 : .59, metropolis ? 1 : .7);
}

export function drawCityPark(mesh: CitySolids, place: StreetBuilding, metropolis: boolean, dressing?: StreetDressing): void {
  if (!place.stay) layOutPark(place, metropolis);
  const { x, z, shell: { width, depth, base } } = place;
  const side = metropolis ? place.side : -place.side;
  const gate = place.entrance[2], pathZ = place.stay![2], reach = width * .31;
  place.shell.first = mesh.vertexCount;
  mesh.tag(place.id);
  mesh.ground(x, z, width, depth, base - .026, "#91ab81");
  mesh.ground(x, (gate + pathZ) / 2, .78, Math.abs(gate - pathZ) + .55, base, "#d9ccaf");
  mesh.ground(x, pathZ, 2 * reach + .8, .8, base + .005, "#d9ccaf");
  place.parkBenches = [];
  const crownHeight = metropolis ? 1.5 : 1.05;
  for (const direction of [-1, 1]) {
    const bx = x + direction * reach * .73;
    place.parkBenches.push({ x: bx, y: base, z: pathZ - side * .51, heading: side * Math.PI / 2 });
    const city = dressing?.furnitureCity;
    if (!city || !fitFixture(mesh, `${city}-bench`, bx, base, pathZ - side * .55, 1.24, .537, .39, side * Math.PI / 2)) {
      mesh.box(bx, base, pathZ - side * .55, 1.24, .29, .39, "#a38361");
      mesh.box(bx, base + .26, pathZ - side * .7, 1.26, .29, .1, "#a38361");
    }
    for (const end of [-1, 1]) {
      const tx = x + direction * width * .37, tz = z + end * depth * .32;
      mesh.box(tx, base, tz, .16, .85, .17, "#8f775c");
      mesh.crown(tx, base + .7, tz, metropolis ? .88 : .59, crownHeight, end === 1 ? "#719978" : "#638975");
    }
  }
  dressing?.parkName(mesh, place, base + .7 + crownHeight);
  mesh.tag(null);
  place.shell.end = mesh.vertexCount;
  place.anchor = [x, base + 1, z];
}
