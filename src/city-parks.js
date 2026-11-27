import { floatParkName } from "./city-signs.js";

// The gate, central path and bench path are also the route anchors for visitors.
export function drawCityPark(mesh, place, metropolis) {
  const { x, z } = place, side = metropolis ? place.side : -place.side;
  const width = metropolis ? 10.8 : 6.8, depth = metropolis ? 7.4 : 4.7;
  const base = .34, gate = z + side * depth / 2;
  const pathZ = z - side * depth * .08, reach = width * .31;
  place.shell = { width, depth, base, height: 1.7, first: mesh.vertices.length / 6 };
  place.entrance = [x, base, gate];
  place.stay = [x, base, pathZ];
  place.rest = [-1, -.45, .45, 1].map(offset => [x + offset * reach, base, pathZ]);
  mesh.tag(place.id);
  mesh.ground(x, z, width, depth, base - .026, "#91ab81");
  mesh.ground(x, (gate + pathZ) / 2, .78, Math.abs(gate - pathZ) + .55, base, "#d9ccaf");
  mesh.ground(x, pathZ, 2 * reach + .8, .8, base + .005, "#d9ccaf");
  const crownHeight = metropolis ? 1.5 : 1.05;
  for (const direction of [-1, 1]) {
    const bx = x + direction * reach * .73;
    mesh.box(bx, base, pathZ - side * .55, 1.24, .29, .39, "#a38361");
    mesh.box(bx, base + .26, pathZ - side * .7, 1.26, .29, .1, "#a38361");
    for (const end of [-1, 1]) {
      const tx = x + direction * width * .37, tz = z + end * depth * .32;
      mesh.box(tx, base, tz, .16, .85, .17, "#8f775c");
      mesh.crown(tx, base + .7, tz, metropolis ? .88 : .59, crownHeight, end === 1 ? "#719978" : "#638975");
    }
  }
  floatParkName(mesh, place, base + .7 + crownHeight);
  mesh.tag(null);
  place.shell.end = mesh.vertices.length / 6;
  place.anchor = [x, base + 1, z];
}
