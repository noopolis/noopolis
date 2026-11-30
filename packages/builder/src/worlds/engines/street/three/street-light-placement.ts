// @ts-nocheck
import { illuminated } from "../../../shared/three/city-mesh.ts";
import { clearanceArea, corridor, parkingObstacles, rectangle } from "../../../shared/layout/street-parking-geometry.ts";
import { lampGround, upperGround } from "../layout/street-light-surfaces.ts";

function clearance(mesh, paths, scale) {
  const blocked = parkingObstacles();
  for (const edge of paths.walk.edges)
    blocked.add(corridor(edge.from, edge.to, edge.surface === "crossing" ? 1.0 : .36));
  for (const graph of [paths.road, paths.track]) for (const edge of graph.edges)
    blocked.add(corridor(edge.from, edge.to, .67 * scale));
  for (const bay of paths.parking.values()) {
    const [, turn] = clearanceArea(bay.at, bay.heading, bay.length, bay.width, bay.enter);
    blocked.add(turn);
  }
  for (const stops of Object.values(paths.stops)) for (const stop of stops)
    blocked.add(rectangle(stop.walk[0], stop.walk[2], 1, 0, .88, .45));
  // Existing benches, trees, walls and signposts also need their own space.
  for (const { points } of mesh.faces) {
    const ys = points.map(p => p[1]);
    if (Math.min(...ys) > 1.3 || Math.max(...ys) < .37 || Math.max(...ys) - Math.min(...ys) < .12) continue;
    const xs = points.map(p => p[0]), zs = points.map(p => p[2]);
    const left = Math.min(...xs), right = Math.max(...xs), near = Math.min(...zs), far = Math.max(...zs);
    blocked.add(rectangle((left + right) / 2, (near + far) / 2, 1, 0, (right - left) / 2, (far - near) / 2));
  }
  return blocked;
}

function drawLamp(mesh, lamp, scale, nx, nz) {
  const [x, y, z] = lamp.base, roman = lamp.era === "roman";
  const box = (height, offset, w, h, d, ink) =>
    mesh.box(x + offset * scale * nx, y + height * scale, z + offset * scale * nz,
      (nx ? d : w) * scale, h * scale, (nx ? w : d) * scale, ink);
  if (roman) {
    box(0, 0, .31, .21, .31, "#a69576");
    box(.2, 0, .14, 1.29, .14, "#6a523d");
    box(1.45, 0, .17, .075, .25, "#63513d");
    box(1.52, 0, .36, .11, .36, "#856543");
    mesh.crown(x, y + 1.61 * scale, z, .15 * scale, .34 * scale, illuminated("#c38c49"));
  } else {
    box(0, 0, .25, .30, .25, "#52636a");
    box(.25, 0, .105, 2.31, .115, "#586a71");
    box(2.42, .49, .11, .12, 1.07, "#5e7078");
    box(2.40, 1.02, .32, .11, .51, "#677b81");
    box(2.30, 1.075, .34, .115, .51, illuminated("#cecab0"));
  }
}

// The pole sits on the landward verge. A crossing, signed stop or doorway can
// move it along the same frontage, but never onto a road or pedestrian path.
export function placeStreetLights(mesh, paths, city, metro) {
  const scale = metro ? 1 : .7, roman = paths.roman;
  const blocked = clearance(mesh, paths, scale), ground = lampGround(mesh);
  const lamps = paths.lamps;
  const tiles = metro ? city.blocks : city.zs.flatMap((z, row) => city.xs.map((x, col) =>
    ({ x, z, width: city.width, depth: city.depth, inhabited: !!city.blocks[row * city.xs.length + col] })));
  function place(walkX, walkZ, nx, nz, within) {
    for (const offset of [0, .85, -.85, 1.7, -1.7, 2.55, -2.55]) {
      const x = walkX + (offset * nz - .91 * nx) * scale, z = walkZ + (-offset * nx - .91 * nz) * scale;
      if (!within(x, z) || blocked.touches(rectangle(x, z, 1, 0, .20 * scale, .20 * scale))) continue;
      if (lamps.some(l => Math.hypot(x - l.base[0], z - l.base[2]) < 5.1 * scale)) continue;
      const radius = (roman ? 2.65 : 3.85) * scale;
      const reach = (roman ? .41 : 1.075) * scale, beamX = x + reach * nx, beamZ = z + reach * nz;
      const surfaces = ground(beamX, beamZ, radius + reach);
      const support = upperGround(surfaces, x, z);
      if (!support) continue;
      const y = support.y + x * support.dx + z * support.dz, base = [x, y, z];
      const lamp = {
        id: "lamp/" + lamps.length, era: roman ? "roman" : "modern", base,
        emission: [roman ? x : beamX, y + (roman ? 1.78 : 2.35) * scale, roman ? z : beamZ], ground: y, radius,
        center: [beamX, y, beamZ], falloff: 2, surfaces
      };
      lamps.push(lamp);
      drawLamp(mesh, lamp, scale, nx, nz);
      return true;
    }
  }
  for (const tile of tiles) for (const side of [-1, 1]) {
    const outer = tile.z + side * (tile.depth / 2 - (metro ? .47 : .36));
    for (const end of [-1, 1]) {
      const insideStreet = !metro && tile.inhabited && end === side;
      const walk = insideStreet ? tile.z + side * 1.08 : outer;
      place(tile.x + end * (tile.width / 2 - 3.4 * scale), walk, 0, insideStreet ? -side : side,
        x => Math.abs(x - tile.x) <= tile.width / 2 - 1.6);
    }
  }
  // A one-block settlement can have a single crossing at its regional gate.
  const crossing = paths.walk.edges.find(e => e.surface === "crossing" && [e.from, e.to].some(p =>
    paths.gate && Math.hypot(p[0] - paths.gate[0], p[2] - paths.gate[2]) < .01));
  if (!crossing || lamps.some(l => Math.hypot(l.center[0] - crossing.from[0], l.center[2] - crossing.from[2]) < l.radius)) return;
  for (const [bank, other] of [[crossing.from, crossing.to], [crossing.to, crossing.from]]) {
    const dx = other[0] - bank[0], dz = other[2] - bank[2];
    const nx = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0, nz = nx ? 0 : Math.sign(dz);
    for (const e of paths.walk.nodeAt(bank)?.out.values() || []) {
      if (e.surface !== "sidewalk" || e.length < 1.6 * scale) continue;
      const factor = Math.min(.75, 1.85 * scale / e.length);
      if (place(bank[0] + factor * (e.to[0] - bank[0]), bank[2] + factor * (e.to[2] - bank[2]), nx, nz, () => true)) return;
    }
  }
}
