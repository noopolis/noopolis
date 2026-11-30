import type { Point3 } from "./street-path-types.ts";

export interface BridgeMesh {
  face(points: Point3[], color: string): void;
  faces: { pavement?: boolean }[];
}

// Steep bank approaches become steps. Level decks and shallow ramps keep
// their original shape. Simulation and drawing use the same endpoints.
export function steppedBridge(a: Point3, b: Point3): boolean {
  const rise = Math.abs(b[1] - a[1]), run = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return run > .01 && rise >= .14 && rise / run > .16;
}

export function paintBridgeSteps(mesh: BridgeMesh, from: Point3, to: Point3, width: number): void {
  const [a, b] = from[1] < to[1] ? [from, to] : [to, from];
  const dx = b[0] - a[0], dz = b[2] - a[2], rise = b[1] - a[1];
  const half = width / (2 * Math.hypot(dx, dz)), count = Math.ceil(rise / .16);
  const corner = (t: number, level: number, side: number): Point3 => [
    a[0] + t * dx + side * dz * half,
    a[1] + level * rise / count + .008,
    a[2] + t * dz - side * dx * half,
  ];
  for (let i = 0; i <= count; i++) {
    const start = Math.max(0, (i - .5) / count), end = Math.min(1, (i + .5) / count);
    mesh.face([corner(start, i, -1), corner(start, i, 1), corner(end, i, 1), corner(end, i, -1)], "#d4bd96");
    const top = mesh.faces.at(-1);
    if (top) top.pavement = true;
    if (i < count) mesh.face([corner(end, i, -1), corner(end, i, 1),
      corner(end, i + 1, 1), corner(end, i + 1, -1)], "#ab9679");
  }
}
