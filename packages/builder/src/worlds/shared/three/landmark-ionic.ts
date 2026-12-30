// One capital in forward, left, up metres. Only the eggs and the two scrolls change at close range.
import { Box3, BufferAttribute, BufferGeometry, Float16BufferAttribute, Float32BufferAttribute, Matrix3, Vector3, type Matrix4 } from "three";

export interface CapitalPlace { offset: readonly [number, number, number]; seed: number; visible: boolean }
export interface SharedCapitals { geometry: BufferGeometry; places: CapitalPlace[] }

export function sharedIonicCapital(
  orient: Matrix4, finish: number, skyAt: (y: number) => number, baseY: number,
): { geometry: BufferGeometry; bounds: Box3 } {
  const template = ionicCarving();
  const srcPos = template.getAttribute("position"), srcNorm = template.getAttribute("normal"), srcIdx = template.index!;
  const n = srcPos.count, rotation = new Matrix3().getNormalMatrix(orient);
  const pos = new Float32Array(n * 3), norm = new Int8Array(n * 3);
  const tan = new Uint16Array(n * 4), uv = new Uint16Array(n * 2), tint = new Uint8Array(n * 4);
  const v = new Vector3(), nm = new Vector3(), bounds = new Box3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(srcPos, i).applyMatrix4(orient);
    v.toArray(pos, i * 3);
    bounds.expandByPoint(v);
    nm.fromBufferAttribute(srcNorm, i).applyNormalMatrix(rotation).normalize();
    norm[i * 3] = Math.max(-127, Math.min(127, Math.round(nm.x * 127)));
    norm[i * 3 + 1] = Math.max(-127, Math.min(127, Math.round(nm.y * 127)));
    norm[i * 3 + 2] = Math.max(-127, Math.min(127, Math.round(nm.z * 127)));
    tint[i * 4] = finish;
    tint[i * 4 + 1] = Math.round(skyAt(v.y + baseY) * 255);
    tint[i * 4 + 3] = 255;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new BufferAttribute(norm, 3, true));
  geometry.setAttribute("tangent", new Float16BufferAttribute(tan, 4));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2, true));
  geometry.setAttribute("color", new BufferAttribute(tint, 4, true));
  geometry.setIndex(new BufferAttribute(Uint16Array.from(srcIdx.array as ArrayLike<number>), 1));
  template.dispose();
  return { geometry, bounds };
}

export function ionicCarving() {
  const vertices: number[] = [], indices: number[] = [];
  const tau = Math.PI * 2;
  function surface(sides: number, rows: number, point: (angle: number, row: number) => void, reverse = false) {
    const start = vertices.length / 3;
    for (let row = 0; row <= rows; row++) {
      for (let i = 0; i < sides; i++) {
        point((reverse ? -1 : 1) * tau * i / sides, row);
        if (!row) continue;
        const a = start + (row - 1) * sides + i, b = a + (i + 1 === sides ? 1 - sides : 1);
        indices.push(a, b, b + sides, a, b + sides, a + sides);
      }
    }
  }

  for (let i = 0; i < 20; i++) {
    const angle = tau * i / 20, c = Math.cos(angle), s = Math.sin(angle);
    surface(12, 8, (a, row) => {
      const t = Math.PI * (row / 8 - .5), y = Math.sin(t);
      const width = Math.cos(t) * (1 + .21 * y);
      const r = .56 + .09 * width * Math.cos(a), side = .075 * width * Math.sin(a);
      vertices.push(r * c - side * s, r * s + side * c, .194 + .109 * y);
    });
  }

  const profile = [
    [-.649, 0], [-.649, .257], [-.645, .271], [-.628, .277],
    [.628, .277], [.645, .271], [.649, .257], [.649, 0],
  ] as const;
  for (const sign of [-1, 1]) {
    const centre = .7392 * sign;
    surface(40, profile.length - 1, (a, row) => {
      const [x, r] = profile[row]!;
      vertices.push(x, centre + r * Math.cos(a), .3168 + r * Math.sin(a));
    });
    // The ridge curls inwards on both faces. Its inner half is let into the drum.
    for (const face of [-1, 1]) {
      surface(8, 72, (a, row) => {
        const t = row / 72, turn = Math.PI * (.5 - 3.5 * t);
        const bead = .026 * (1 - .30 * t);
        const r = .231 - .207 * t + bead * Math.cos(a);
        vertices.push(face * (.648 + bead * Math.sin(a)),
          centre + sign * r * Math.cos(turn), .3168 + r * Math.sin(turn));
      }, sign !== face);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}
