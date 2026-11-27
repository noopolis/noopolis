import { placeStreetLights } from "./street-light-placement.js";

function strip(mesh, from, to, width, lift, color) {
  const dx = to[0] - from[0],
    dz = to[2] - from[2],
    length = Math.hypot(dx, dz);
  if (length < 0.001) return;
  const ox = ((dz / length) * width) / 2,
    oz = ((-dx / length) * width) / 2;
  mesh.face(
    [
      [from[0] - ox, from[1] + lift, from[2] - oz],
      [from[0] + ox, from[1] + lift, from[2] + oz],
      [to[0] + ox, to[1] + lift, to[2] + oz],
      [to[0] - ox, to[1] + lift, to[2] - oz],
    ],
    color,
  );
  mesh.faces.at(-1).pavement = true;
}
const between = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Paint the very edges that the routing graph permits pedestrians and trains to use.
export function paintStreetPaths(mesh, paths, city, metro) {
  mesh.tag(null);
  for (const edge of paths.walk.edges) {
    const { from, to, surface, length } = edge;
    if (surface === "boarding" || surface === "parking-access") continue;
    if (surface === "crossing") {
      if (length < 0.6) continue;
      const at = (t) => {
        const p = between(from, to, t);
        p[1] = paths.roadHeight(p[0], p[2]) + 0.013;
        return p;
      };
      const stripes = Math.max(2, Math.round(length / 0.62));
      for (let i = 0; i < stripes; i++)
        strip(
          mesh,
          at((i + 0.2) / stripes),
          at((i + 0.58) / stripes),
          1.05,
          0,
          paths.roman ? "#cbb48c" : "#e1dcc7",
        );
      continue;
    }
    const bridge = surface === "bridge" || surface === "pier";
    strip(mesh, from, to, bridge ? 0.72 : 0.68, 0.008, bridge ? "#d4bd96" : paths.roman ? "#d9c39c" : "#d2ceb7");
  }
  for (const { at, heading, length, width } of paths.parking.values()) {
    const dx = Math.cos(heading), dz = Math.sin(heading);
    const mark = (along, side) => [at[0] + dx * along - dz * side, at[1] + .012, at[2] + dz * along + dx * side];
    for (const sign of [-1, 1]) {
      const end = sign * length / 2;
      strip(mesh, mark(end, width * .38), mark(end, width / 2), .055, .002, paths.roman ? "#a99a7e" : "#cbc5ae");
      strip(mesh, mark(end, width / 2), mark(end - sign * length * .12, width / 2),
        .055, .002, paths.roman ? "#a99a7e" : "#cbc5ae");
    }
  }
  for (const { from, to } of paths.track.edges) {
    for (const dz of [-0.32, 0.32]) {
      const moved = (p) => [p[0], p[1], p[2] + dz];
      strip(mesh, moved(from), moved(to), 0.075, 0.004, "#515e60");
    }
  }
  if (!paths.roman)
    for (const kind of ["bus", "rail"])
      for (const stop of paths.stops[kind]) {
        const [x, y, z] = stop.walk;
        const side = Math.sign(z - stop.ride[2]) || 1;
        mesh.ground(x, z, kind === "bus" ? 1.25 : 2.08, 0.39, y + 0.022, kind === "bus" ? "#aea998" : "#c5bb9f");
        mesh.box(x + 0.52, y + 0.015, z + side * 0.22, 0.06, 0.78, 0.06, "#6b7471");
        mesh.box(x + 0.52, y + 0.67, z + side * 0.22, 0.29, 0.21, 0.06, kind === "bus" ? "#557c80" : "#8e7159");
      }
  if (city) placeStreetLights(mesh, paths, city, metro);
}
