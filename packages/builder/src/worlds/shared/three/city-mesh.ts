// @ts-nocheck
// All city and interior models use metres, with Y up. Owner IDs refer to the design.
const colors = new Map();
const lamps = new Map();
// A luminaire keeps its normal glass colour by day, and emits light after dusk.
export function illuminated(hex, on = true) {
  if (!on) return hex;
  if (!lamps.has(hex)) lamps.set(hex, { hex, emissive: true });
  return lamps.get(hex);
}
// Seat lookup runs the same furnishing layout as the cutaway. A closed floor
// needs only its anchors, so none of its furniture polygons are allocated.
const skip = () => {};
export const anchorsOnly = Object.freeze({
  faces: Object.freeze([]), box: skip, ground: skip, crown: skip, oval: skip, face: skip, tag: skip, figure: skip,
});
function pigment(material, light) {
  const hex = material.hex || material, emissive = !!material.emissive;
  const key = hex + "/" + light + (emissive ? "/lamp" : "");
  if (!colors.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * light)));
    colors.set(key, { css: "rgb(" + rgb.join(",") + ")", rgb: rgb.map((v) => v / 255), emissive });
  }
  return colors.get(key);
}

export function materialRgb(hex) {
  return pigment(hex, 1).rgb;
}

// Furniture can be compressed to fit a city shell. Bodies keep their proportions
// and the floor's vertical scale, facing their station in its projected position.
export function projectRobotBodies(bodies, project, sx = 1, sy = 1, sz = 1) {
  return bodies.map(body => ({
    ...body, at: project(body.at), scale: body.scale * sy,
    heading: sx === sz ? body.heading : Math.atan2(sz * Math.sin(body.heading), sx * Math.cos(body.heading)),
  }));
}

export function appendFloorMesh(target, source, project) {
  for (const face of source.faces) target.surface(face.points.map(project), face.paint, face.owner, face.figure);
  target.robotBodies.push(...projectRobotBodies(source.robotBodies, project));
}

export function cityMesh() {
  const faces = [],
    vertices = [],
    owners = new Map(),
    figures = new Map();
  let owner = null,
    body = null;
  function face(points, color, light = 1) {
    surface(points, pigment(color, light), owner, body);
  }
  // A figure is the standing or seated body of one agent. Its triangles can be left out of a draw.
  function surface(points, paint, id, figure) {
    const polygon = { points, paint, owner: id };
    faces.push(polygon);
    if (figure) {
      polygon.figure = figure;
      const start = vertices.length / 6,
        spans = figures.get(figure) || [],
        last = spans.at(-1);
      const end = start + (points.length - 2) * 3;
      if (last?.[1] === start) last[1] = end;
      else spans.push([start, end]);
      figures.set(figure, spans);
    }
    if (id) {
      if (!owners.has(id))
        owners.set(id, {
          faces: [],
          min: [Infinity, Infinity, Infinity],
          max: [-Infinity, -Infinity, -Infinity],
        });
      const item = owners.get(id);
      item.faces.push(polygon);
      for (const p of points)
        for (let j = 0; j < 3; j++) {
          item.min[j] = Math.min(item.min[j], p[j]);
          item.max[j] = Math.max(item.max[j], p[j]);
        }
    }
    const [r, g, b] = paint.rgb;
    // A negative blue carries the lamp flag in the existing six-float vertex.
    const blue = paint.emissive ? -1 - b : b;
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [points[0], points[i], points[i + 1]]) vertices.push(...p, r, g, blue);
  }
  function ground(x, z, w, d, y, color) {
    face(
      [
        [x - w / 2, y, z - d / 2],
        [x + w / 2, y, z - d / 2],
        [x + w / 2, y, z + d / 2],
        [x - w / 2, y, z + d / 2],
      ],
      color,
    );
  }
  function box(x, y, z, w, h, d, color, yaw = 0) {
    const x0 = x - w / 2,
      x1 = x + w / 2,
      z0 = z - d / 2,
      z1 = z + d / 2;
    const base = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
    if (yaw) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const point of base) {
        const dx = point[0] - x, dz = point[2] - z;
        point[0] = x + c * dx - s * dz;
        point[2] = z + s * dx + c * dz;
      }
    }
    const top = base.map(([px, , pz]) => [px, y + h, pz]);
    face(top, color);
    face([base[3], base[2], top[2], top[3]], color, 0.85);
    face([base[0], base[1], top[1], top[0]], color, 0.68);
    face([base[0], base[3], top[3], top[0]], color, 0.73);
    face([base[1], base[2], top[2], top[1]], color, 0.9);
  }
  function roof(x, y, z, w, h, d, color, wall, hip = 0) {
    const a = [x - w / 2, y, z - d / 2],
      b = [x + w / 2, y, z - d / 2],
      c = [x + w / 2, y, z + d / 2],
      e = [x - w / 2, y, z + d / 2];
    const l = [x - w / 2 + hip, y + h, z],
      r = [x + w / 2 - hip, y + h, z];
    face([a, b, r, l], color, 0.73);
    face([e, c, r, l], color);
    face([a, e, l], hip ? color : wall, 0.79);
    face([b, c, r], hip ? color : wall, 0.9);
  }
  function oval(x, y, z, rx, rz, color, sides = 10) {
    face(
      Array.from({ length: sides }, (_, i) => [
        x + rx * Math.cos((i * 2 * Math.PI) / sides),
        y,
        z + rz * Math.sin((i * 2 * Math.PI) / sides),
      ]),
      color,
    );
  }
  function crown(x, y, z, r, h, color) {
    const steps = 7;
    const ring = (height, radius, twist) =>
      Array.from({ length: steps }, (_, i) => {
        const a = (i * 2 * Math.PI) / steps + twist;
        return [x + Math.cos(a) * radius, y + height, z + Math.sin(a) * radius * 0.87];
      });
    const base = ring(0, 0.58 * r, 0),
      middle = ring(0.44 * h, r, 0.23),
      top = ring(0.83 * h, 0.66 * r, 0.09);
    for (let i = 0; i < steps; i++) {
      const next = (i + 1) % steps,
        light = 0.82 + 0.13 * Math.cos((i * 2 * Math.PI) / steps - 0.8);
      face([base[i], base[next], middle[next], middle[i]], color, light * 0.86);
      face([middle[i], middle[next], top[next], top[i]], color, light);
      face([top[i], top[next], [x, y + h, z]], color, light + 0.13);
    }
  }
  return {
    faces,
    vertices,
    owners,
    figures,
    robotBodies: [],
    face,
    surface,
    ground,
    box,
    roof,
    oval,
    crown,
    tag(id) {
      owner = id;
    },
    figure(id) {
      body = id || null;
    },
  };
}

// Vertex ranges of a mesh section that remain after the hidden figures are removed.
export function visibleSpans(figures, hidden, first, end) {
  const cuts = [];
  for (const id of hidden || []) for (const span of figures?.get(id) || []) cuts.push(span);
  cuts.sort((a, b) => a[0] - b[0]);
  const spans = [];
  let at = first;
  for (const [from, to] of cuts) {
    if (to <= at || from >= end) continue;
    if (from > at) spans.push([at, from]);
    at = Math.max(at, to);
  }
  if (at < end) spans.push([at, end]);
  return spans;
}
