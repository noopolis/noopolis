import { cityMesh, illuminated } from "./city-mesh.js";
import { streetFaceDepth, streetOccludes } from "./street-vehicle-picking.js";

// The same cross section defines the selectable pavement and the painted rails.
// All coordinates come from the placed road, including its grade on a bridge.
export function roadShape(road) {
  const spans = [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let length = 0;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i];
    const dx = b[0] - a[0], dz = b[2] - a[2], size = Math.hypot(dx, dz);
    if (!size) continue;
    const at = (t, across = 0, rise = 0) => [
      a[0] + dx * t - dz * across / size,
      a[1] + (b[1] - a[1]) * t + rise,
      a[2] + dz * t + dx * across / size,
    ];
    const width = road.halfWidth;
    const points = [
      at(0, -width, .04), at(1, -width, .04), at(1, width, .04), at(0, width, .04),
    ];
    spans.push({ at, size, start: length, points });
    for (const p of points) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
    length += size;
  }
  lo[1] -= .1; hi[1] += 1.15;
  const center = lo.map((v, i) => (v + hi[i]) / 2);
  const extent = lo.map((v, i) => (hi[i] - v) / 2);
  return { id: road.id, label: road.label, halfWidth: road.halfWidth, lanes: road.lanes ?? 2, spans, length, center, extent };
}

// Two feet, a striped rail and two amber reflectors. The top edge keeps the
// closure visible from Street plan and either end of the street.
function barricade(mesh, road, distance, direction) {
  const span = road.spans.find(s => s.start + s.size >= distance);
  if (!span) return;
  const t = (distance - span.start) / span.size;
  const width = road.halfWidth, shared = road.lanes === 1;
  const half = shared ? Math.min(.9, width * .52) : width * .37;
  const unit = Math.min(1.15, half / .8);
  // A driver already inside the closure can leave in the opposite lane.
  // Shared single tracks carry a sign along the shoulder and stay clear down the middle.
  const offset = direction * (shared ? width - .16 * unit : width * .54);
  const point = shared
    ? (side, y, along) => span.at(t + side / span.size, offset + along * .43, y)
    : (side, y, along) => span.at(t + along / span.size, offset + side, y);
  function beam(l, r, y, h, d, color) {
    const z = d / 2, top = y + h;
    mesh.face([point(l, top, -z), point(r, top, -z), point(r, top, z), point(l, top, z)], color);
    for (const side of [-z, z])
      mesh.face([point(l, y, side), point(r, y, side), point(r, top, side), point(l, top, side)], color, .91);
    for (const end of [l, r])
      mesh.face([point(end, y, -z), point(end, y, z), point(end, top, z), point(end, top, -z)], color, .77);
  }
  for (const side of [-half * .75, half * .75]) {
    beam(side - unit * .12, side + unit * .12, 0, .11 * unit, .57 * unit, "#343e40");
    beam(side - unit * .05, side + unit * .05, .09 * unit, .63 * unit, .12 * unit, "#a9b2a9");
    beam(side - unit * .085, side + unit * .085, .78 * unit, .13 * unit, .14 * unit, illuminated("#ffc15e"));
  }
  const bottom = .46 * unit, top = .8 * unit, depth = .19 * unit;
  beam(-half, half, bottom, top - bottom, depth, "#efad62");
  const stripes = Math.max(2, Math.round(half / (unit * .42)));
  const pitch = 2 * half / stripes, slant = Math.min(pitch * .25, .17 * unit);
  for (let i = 0; i < stripes; i++) {
    const a = -half + i * pitch + pitch * .08, b = a + pitch * .38;
    for (const z of [-depth / 2 - .003, depth / 2 + .003])
      mesh.face([point(a, bottom, z), point(b, bottom, z), point(b + slant, top, z), point(a + slant, top, z)], "#fff3d4");
    mesh.face([point(a + slant, top + .003, -depth / 2), point(b + slant, top + .003, -depth / 2),
      point(b + slant, top + .003, depth / 2), point(a + slant, top + .003, depth / 2)], "#fff3d4");
  }
}

export function roadFurniture(roads, selected, closed) {
  if (!selected && !closed.size) return null;
  const mesh = cityMesh();
  for (const road of roads) {
    if (road !== selected && !closed.has(road.id)) continue;
    mesh.tag(road.id);
    if (road === selected) {
      const color = closed.has(road.id) ? "#ffbd78" : "#a3dfc5";
      for (const span of road.spans) for (const side of [-1, 1]) {
        const edge = side * road.halfWidth * .84, inset = side * road.halfWidth * .12;
        mesh.face([span.at(0, edge, .046), span.at(1, edge, .046),
          span.at(1, edge - inset, .046), span.at(0, edge - inset, .046)], color);
      }
    }
    if (!closed.has(road.id) || !road.length) continue;
    const inset = Math.min(road.length * .22, road.halfWidth + .7);
    barricade(mesh, road, inset, 1);
    barricade(mesh, road, road.length - inset, -1);
  }
  return mesh.faces.length ? mesh : null;
}

export function roadAt(roads, furniture, scene, camera, x, y, overlay) {
  let hit, depth = -Infinity;
  const reach = (axis, e) => Math.abs(axis[0]) * e[0] + Math.abs(axis[1]) * e[1] + Math.abs(axis[2]) * e[2];
  for (const road of roads) {
    const p = camera.project(road.center);
    if (Math.abs(x - p.x) > camera.scale * reach(camera.right, road.extent) ||
        Math.abs(y - p.y) > camera.scale * reach(camera.down, road.extent)) continue;
    for (const face of road.spans) {
      const z = streetFaceDepth(face, camera, x, y);
      if (z > depth) { depth = z; hit = road; }
    }
    for (const face of furniture?.owners.get(road.id)?.faces || []) {
      const z = streetFaceDepth(face, camera, x, y);
      if (z > depth) { depth = z; hit = road; }
    }
  }
  // Paint and paving seams are on the road. A roof, wall or raised deck hides it.
  if (!hit || streetOccludes(scene, camera, x, y, depth + .045, overlay)) return null;
  return hit;
}
