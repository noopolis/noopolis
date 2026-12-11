import type { FaceExpression } from "../../core/index.ts";
import type { Triple } from "../layout/index.ts";
import type { GlbMesh } from "./body-glb.ts";
import { hair, skin, trim, type MeshSink } from "./look-kit.ts";
import type { Person } from "./look-person-traits.ts";
import { surfaceLight } from "./robot-body-geometry.ts";

type Profile = { y: number; line: Triple[] };
const faces = new WeakMap<GlbMesh, Profile[]>();

function sample(rows: Profile[], y: number, z: number): number {
  const high = rows.findIndex((r) => r.y >= y), a = rows[high - 1]!, b = rows[high]!;
  const at = ({ line }: Profile): number => {
    const k = line.findIndex((p) => p[2] >= z);
    const left = line[k - 1]!, right = line[k]!;
    return left[0] + (right[0] - left[0]) * (z - left[2]) / (right[2] - left[2]);
  };
  return at(a) + (at(b) - at(a)) * (y - a.y) / (b.y - a.y);
}

function profile(source: GlbMesh): Profile[] {
  const known = faces.get(source);
  if (known) return known;
  const lines = new Map<number, Triple[]>(), p = source.positions;
  for (let k = 0; k < p.length; k += 3) {
    const x = p[k]!, y = p[k + 1]!, z = p[k + 2]!;
    if (x < .028 || y < .845 || y > .97) continue;
    if (!lines.has(y)) lines.set(y, []);
    lines.get(y)!.push([x, y, z]);
  }
  const rows = [...lines].map(([y, line]) => ({ y, line: line.sort((a, b) => a[2] - b[2]) })).sort((a, b) => a.y - b.y);
  faces.set(source, rows);
  return rows;
}

type Band = (u: number) => [number, number, number];
const dark = "#382524", sclera = "#f3e7d8";
const arch = (u: number): number => Math.max(0, 1 - u * u);

export function drawPortrait(m: MeshSink, source: GlbMesh, person: Person, expression: FaceExpression, shut: boolean,
  fit: (point: Triple, jaw: number) => Triple): void {
  const rows = profile(source), smiling = expression === "smiling", worried = expression === "worried";
  const woman = person.presents === "woman" && person.age !== "child", talking = expression === "talking";
  const patch = (z: number, w: number, paint: string, light: number, band: Band, depth: number, bulge = 0, steps = 14,
    move: "fixed" | "lip" | "inside" | "teeth" = "fixed"): void => {
    const n = bulge ? 4 : 1;
    let last: Triple[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = 2 * i / steps - 1, [lo, hi, lift] = band(t), lateral = z + t * w;
      const column = Array.from({ length: n + 1 }, (_, j): Triple => {
        const y = lo + (hi - lo) * j / n;
        const weight = move === "lip" ? 1 : move === "inside" ? 1 - j / n : move === "teeth" ? .26 * (1 - j / n) : 0;
        return fit([sample(rows, y, lateral) + depth + lift + bulge * arch(t) * Math.sin(Math.PI * j / n), y, lateral],
          weight * arch(t) ** .68);
      });
      if (i) for (let j = 0; j < n; j++) {
        const a = last[j]!, b = column[j]!, c = column[j + 1]!, d = last[j + 1]!;
        m.face([a, b, c, d], paint, surfaceLight(a, b, d) * light);
      }
      last = column;
    }
  };
  for (const side of [-1, 1]) {
    const center = side * .029, width = person.eyes === "dot" ? .0128 : .0148;
    const openness = { dot: .006, wide: .0075, almond: .0059, round: .007, narrow: .0048 }[person.eyes] * (smiling ? .74 : 1);
    const rim = (t: number): [number, number, number] => {
      const y = .92 + side * t * .0014 - (shut ? .002 * arch(t) : 0);
      return [y - (shut ? 0 : openness * .62 * arch(t) ** .82), y + (shut ? 0 : openness * .86 * arch(t) ** .82), .0015 * arch(t)];
    };
    if (!shut) {
      patch(center, width, sclera, 1, rim, .0014, .0007);
      const disk = (offset: number, rise: number, radius: number, color: string, forward: number): void =>
        patch(center + offset, radius, color, 1, (t) => {
          const [low, high, lift] = rim((offset + radius * t) / width), v = Math.sqrt(arch(t)) * radius;
          const clip = (y: number): number => Math.min(high, Math.max(low, y));
          return [clip(.9205 + rise - v), clip(.9205 + rise + v), lift];
        }, forward, .0004);
      disk(0, 0, .006, dark, .0023);
      disk(0, 0, .0053, trim, .00275);
      disk(0, 0, .00275, "#211917", .00325);
      disk(-.0017, .0017, .0011, "#fff6e5", .0039);
    }
    const lash = woman ? .00165 : .00115;
    patch(center, width, skin, .92, (t) => {
      const [, top, lift] = rim(t);
      return [top, top + .006 * arch(t), lift];
    }, .001, .0014);
    patch(center, width, dark, 1, (t) => {
      const [, top, lift] = rim(t);
      return [top - lash * arch(t) * .45, top + lash * arch(t), lift];
    }, .0035);
    patch(center, width, skin, .86, (t) => {
      const [bottom, , lift] = rim(t);
      return [bottom - .0023 * arch(t), bottom, lift];
    }, .0016, .0005);
    const thick = person.brows === "thick" ? .006 : person.brows === "thin" ? .003 : .0046;
    patch(side * .031, .019, hair, .88, (t) => {
      const u = side * t, y = .934 + (smiling ? .001 : 0) + (worried ? .003 * (1 - u) : 0)
        + (person.brows === "straight" ? .001 : .0045) * arch(u - .2) - .001 * u;
      return [y, y + thick * (.78 - .38 * u) * arch(u) ** .42, 0];
    }, .0011, .0008);
    patch(side * .007, .0032, "#5b3830", .77, (t) => [.8865 - .0008 * arch(t), .8865 + .0007 * arch(t), 0], .001, 0, 8);
  }
  const width = (person.mouth === "small" ? .016 : person.mouth === "grin" ? .022 : .0195) * (smiling ? 1.14 : 1);
  const height = person.mouth === "full" ? .0055 : .004;
  const line = (t: number): number => .869 + (smiling ? .0055 : worried ? -.002 : .0013) * t * t;
  const opening = (t: number): number => arch(t) * (smiling ? .0018 : .0006);
  const lips = woman ? "#a35e59" : skin;
  patch(0, width, lips, woman ? 1 : .79, (t) => [line(t), line(t) + height * arch(t) * (.78 + .3 * Math.sin(4 * t) ** 2), 0], .0009, .0024);
  patch(0, width, lips, woman ? 1.12 : .91, (t) => [line(t) - opening(t) - height * arch(t), line(t) - opening(t), 0], .0016, .0028, 18, "lip");
  patch(0, width, "#482121", 1, (t) => [line(t) - opening(t), line(t) + .00045 * arch(t), 0], .0022, 0, 18, "inside");
  if (talking || smiling) patch(0, width * .74, sclera, .8, (t) =>
    [line(t * .74) - (talking ? .0001 : .0015) * arch(t), line(t * .74), 0], .0025, 0, 16, talking ? "teeth" : "fixed");
}
