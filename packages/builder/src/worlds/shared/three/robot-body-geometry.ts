// @ts-nocheck
// The city packs a position and a colour into six floats per vertex. A negative
// red carries the instance's enamel shade to WebGL; the software painter reads tint.
export const instanceEnamel = "#ff00ff";
export const alloy = "#bacac5";
export const graphite = "#354648";
export const joint = "#263838";

export function finishTintedMesh(mesh, radius) {
  for (const face of mesh.faces) {
    const [red, green, blue] = face.paint.rgb;
    if (red === blue && green === 0) face.tint = red;
  }
  const vertices = mesh.vertices;
  for (let i = 3; i < vertices.length; i += 6) {
    if (vertices[i] === vertices[i + 2] && vertices[i + 1] === 0) vertices[i] *= -1;
  }
  mesh.radius = radius;
  return mesh;
}

const rings = new Map();
// A superellipse gives the rounded corners on a visor, boot or helmet.
export function ringPoints(sides, exponent = 1) {
  const key = sides + "/" + exponent;
  if (!rings.has(key)) {
    const points = Array.from({ length: sides }, (_, index) => {
      const angle = 2 * Math.PI * index / sides;
      const x = Math.cos(angle), y = Math.sin(angle);
      return [Math.sign(x) * Math.abs(x) ** exponent, Math.sign(y) * Math.abs(y) ** exponent];
    });
    rings.set(key, points);
  }
  return rings.get(key);
}

function surfaceLight(a, b, c) {
  const u = b.map((value, i) => value - a[i]);
  const v = c.map((value, i) => value - a[i]);
  const x = u[1] * v[2] - u[2] * v[1];
  const y = u[2] * v[0] - u[0] * v[2];
  const z = u[0] * v[1] - u[1] * v[0];
  const length = Math.hypot(x, y, z) || 1;
  return Math.min(1.12, Math.max(.55, .81 - .27 * (x * .47 + y * .77 - z * .38) / length));
}

// Each section gives a centre in metres followed by its two radii. Y shells
// use X/Z radii, and X shells use Z/Y radii. The robot faces local +X.
export function shell(mesh, axis, sections, paint, sides = 10, exponent = .77) {
  const unit = ringPoints(sides, exponent);
  const layers = sections.map(([x, y, z, a, b]) => unit.map(([u, v]) =>
    axis === "y" ? [x + u * a, y, z + v * b] : [x, y + v * b, z + u * a]));
  for (let layer = 1; layer < layers.length; layer++) {
    const start = layers[layer - 1], end = layers[layer];
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      mesh.face([start[j], start[k], end[k], end[j]], paint, surfaceLight(start[j], start[k], end[k]));
    }
  }
  mesh.face(layers[0], paint, .70);
  mesh.face(layers.at(-1), paint, axis === "y" ? 1.04 : .97);
}

export function panel(mesh, x, y, z, width, height, paint) {
  const left = z - width / 2, right = z + width / 2;
  const top = y + height / 2, bottom = y - height / 2;
  mesh.face([[x, top, left], [x, top, right], [x, bottom, right], [x, bottom, left]], paint);
}

export function capsule(mesh, x, y, z, width, height, depth, paint, sides = 10) {
  shell(mesh, "x", [
    [x - depth, y, z, width * .81, height * .81],
    [x - depth * .56, y, z, width, height],
    [x, y, z, width * .91, height * .91],
  ], paint, sides, .7);
}
