import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { CatmullRomCurve3 } from "three/src/extras/curves/CatmullRomCurve3.js";
import { TubeGeometry } from "three/src/geometries/TubeGeometry.js";
import { Pieces } from "./flat-utensils.ts";

const steel = 0xb9cbd3, iron = 0x333632, enamel = 0xd7d8cb;

export function bent(p: Pieces, tint: number, radius: number, ...points: [number, number, number][]): void {
  const path = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  p.add(new TubeGeometry(path, 24, radius, 12), tint, 0, 0, 0);
}

export function kettle(): Pieces {
  const p = new Pieces();
  p.vessel(steel, 0, 0, [[.001, 0], [.085, 0], [.094, .003], [.1, .013], [.105, .036],
    [.105, .055], [.101, .076], [.093, .099], [.08, .119], [.063, .132], [.052, .138], [.052, .143]], 1, 1);
  p.ring(iron, 0, .006, 0, .094, .003);
  p.vessel(enamel, 0, 0, [[.055, .14], [.057, .144], [.053, .147], [.036, .153], [.008, .155]], 1, 1);
  p.cylinder(iron, 0, .166, 0, .016, .009, .028);
  p.round(iron, 0, .18, 0, .018, .008, .018);
  bent(p, iron, .011, [-.086, .105, 0], [-.097, .185, 0], [-.07, .222, 0],
    [0, .231, 0], [.07, .222, 0], [.09, .189, 0], [.083, .108, 0]);
  for (const x of [-.083, .083]) p.cylinder(steel, x, .111, 0, .014, .016, .03);
  bent(p, steel, .022, [.077, .048, .014], [.108, .074, .021], [.137, .123, .024], [.15, .137, .026]);
  p.cylinder(iron, .151, .14, .026, .019, .02, .006, 0, -.77);
  return p;
}

// A continuous pressed steel bowl. The first ring meets the rectangular opening in the counter.
export function sinkBowl(): Pieces {
  const p = new Pieces(), xyz: number[] = [], indices: number[] = [];
  const rings = [[1, .9, 0], [.96, .904, .22], [.93, .903, .31], [.89, .897, .34],
    [.872, .885, .34], [.81, .752, .37], [.77, .738, .4], [.69, .731, .45], [.12, .722, 1]] as const;
  const n = 64;
  for (const [j, [radius, y, exponent]] of rings.entries()) {
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a);
      const edge = (v: number) => exponent ? Math.sign(v) * Math.pow(Math.abs(v), exponent) : v / Math.max(Math.abs(s), Math.abs(c));
      xyz.push(edge(s) * .241 * radius, y, edge(c) * .207 * radius + .014);
      if (j === 0) continue;
      const k = j * n + i, l = j * n + (i + 1) % n;
      indices.push(k - n, l - n, l, k - n, l, k);
    }
  }
  const bowl = new BufferGeometry();
  bowl.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  bowl.setIndex(indices);
  bowl.computeVertexNormals();
  p.add(bowl, steel, 0, 0, 0);
  p.cylinder(iron, 0, .72, .014, .031, .031, .004);
  p.ring(steel, 0, .723, .014, .021, .003);
  for (let i = 0; i < 6; i++) p.cylinder(steel, 0, .722, .014, .001, .001, .038, i * Math.PI / 6, Math.PI / 2);
  return p;
}
