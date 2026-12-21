import type { FaceExpression } from "../../core/index.ts";
import type { Triple } from "../layout/index.ts";
import type { GlbMesh } from "./body-glb.ts";
import { hair, skin, trim, type MeshSink } from "./look-kit.ts";
import type { Person } from "./look-person-traits.ts";
import { surfaceLight } from "./robot-body-geometry.ts";
import { tube, type TubePoint } from "./look-tube.ts";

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
const dark = "#382524", sclera = "#d5c8bb";
const arch = (u: number): number => Math.max(0, 1 - u * u);

/** Frames in the same skull space as the eyes, with one continuous path from each rim to its ear. */
export function portraitGlasses(m: MeshSink, kind: Exclude<Person["glasses"], "none">): void {
  const paint = "#3a2a27", round = kind === "round", sun = kind === "sun";
  const w = round ? .017 : .0205, h = round ? .0158 : .014, radius = sun ? .0023 : .00145;
  const curve = (x: number): number => Math.sign(x) * Math.abs(x) ** (round ? 1 : .53);
  const path = (points: TubePoint[]): void => tube(m, points, paint, 6);
  for (const side of [-1, 1]) {
    const rim = Array.from({ length: 25 }, (_, k): TubePoint => {
      const a = k * Math.PI / 12, u = curve(Math.cos(a)), v = curve(Math.sin(a));
      return [.099 - .006 * u, .92 + h * v + .0013 * u, side * (.029 + w * u), radius * (1 + .21 * v)];
    });
    path(rim);
    if (sun) m.face(rim.slice(0, -1).map(([x, y, z]) => [x, y, z]), "#201f25");
    const [x, y, z] = rim[1]!;
    path([[x, y, z, .0019], [.092, y, side * .056, .0022], [.087, y, side * .061, .0019],
      [.071, y, side * .069, .0017], [.034, .929, side * .075, .0016],
      [.002, .931, side * .076, .0018], [-.009, .928, side * .075, .002], [-.016, .916, side * .074, .0018]]);
    const [bx, by, bz] = rim[11]!;
    path([[bx, by, bz, .0015], [.106, .926, side * .006, .00135], [.107, .927, 0, .00135]]);
  }
}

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
        const corner = 1 - .26 * (t - 1 / steps) ** 2;
        const shade = paint === sclera ? corner * (1 - .21 * (j / n) ** 2) : 1;
        m.face([a, b, c, d], paint, surfaceLight(a, b, d) * light * shade);
      }
      last = column;
    }
  };
  for (const side of [-1, 1]) {
    const aged = person.age === "elder", young = person.age === "child";
    const center = side * .029, width = person.eyes === "dot" ? .0134 : .0152;
    const openness = { dot: .0057, wide: .0067, almond: .0055, round: .0063, narrow: .0046 }[person.eyes]
      * (smiling ? 1 : 1.32) * (aged ? .82 : young ? 1.07 : 1);
    const rim = (t: number): [number, number, number] => {
      const y = .92 + side * t * .0014 - (shut ? .002 * arch(t) : 0);
      const top = openness * .82 * arch(t) ** .8 * (1 - .25 * side * t);
      return [y - (shut ? 0 : openness * .58 * arch(t) ** .82), y + (shut ? 0 : top), .0015 * arch(t)];
    };
    if (!shut) {
      patch(center, width, sclera, 1, rim, .0014, .0007);
      const disk = (offset: number, rise: number, radius: number, color: string, forward: number): void =>
        patch(center + offset, radius, color, 1, (t) => {
          const [low, high, lift] = rim((offset + radius * t) / width), v = Math.sqrt(arch(t)) * radius;
          const clip = (y: number): number => Math.min(high, Math.max(low, y));
          return [clip(.9205 + rise - v), clip(.9205 + rise + v), lift];
        }, forward, .0004);
      disk(0, 0, .00685, dark, .0023);
      disk(0, 0, .00605, trim, .00275);
      disk(0, 0, .00395, "#1c1418", .00325);
      disk(-.0022, .002, .00148, "#fffcf6", .0039);
      disk(.0032, -.002, .00072, "#ebdbc5", .0039);
    }
    if (person.diner) patch(center + side * width, .009, "#160e17", 1, t => {
      const u = (1 + side * t) / 2, base = .921 + .006 * u * u;
      return [base, base + .0042 * (1 - u), .001];
    }, .0038);
    const lash = person.diner ? .0031 : woman ? .00165 : .001;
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
    patch(center, width, skin, .67, t => {
      const [, top, lift] = rim(t), y = top + .005 * arch(t);
      return [y, y + .00075 * arch(t), lift];
    }, .0021);
    for (let i = 0; i < 13; i++) {
      const t = side * (i / 10 - .3), [, top, lift] = rim(t);
      const a = center + width * t, length = (woman ? .00365 : .0018) * (.8 + .2 * Math.cos(i * 4));
      const at = (z: number, y: number, d: number): Triple => fit([sample(rows, y, z) + lift + d, y, z], 0);
      m.face([at(a - .00033, top, .00335), at(a + .00033, top, .00335),
        at(a + side * length * (.4 + i * .04), top + length * (shut ? -.6 : 1), .0045)], dark);
    }
    if (aged) {
      for (let i = 0; i < 2; i++) patch(center, width * 1.16, skin, .82 + .06 * i, t => {
        const [bottom] = rim(t), y = bottom - .003 - (.0035 + i * .003) * arch(t);
        return [y, y + .0008 * arch(t), 0];
      }, .0009, .00025);
      for (let i = 0; i < 3; i++) patch(side * .048, .0067, skin, .79, t => {
        const y = .92 + (i - 1.5) * .002 * (1.45 + side * t);
        return [y, y + .00085 * arch(t), 0];
      }, .00095);
      patch(side * .021, .007, skin, .85, t => {
        const y = .88 - side * .013 * t - .0025 * t * t;
        return [y, y + .0021 * arch(t), 0];
      }, .0008, .00025);
    }
    const thick = person.brows === "thick" ? .0067 : person.brows === "thin" ? .0045 : .0053;
    patch(side * .031, .020, hair, .88, (t) => {
      const u = side * t, y = .933 + (smiling ? .001 : 0) + (worried ? .003 * (1 - u) : 0)
        + (person.brows === "straight" ? .001 : .0045) * arch(u - .2) - .001 * u;
      return [y, y + thick * (.78 - .38 * u) * arch(u) ** .42, 0];
    }, .0011, .0008);
    patch(side * .007, .0032, "#502d27", .77, t => [.8865 - .00094 * arch(t), .8865 + .0007 * arch(t) + side * t * .00048, 0], .001, 0, 10);
  }
  const width = (person.mouth === "small" ? .0195 : person.mouth === "grin" ? .023 : .021) * (smiling ? 1.14 : 1);
  const height = person.mouth === "full" ? .0061 : woman ? .0053 : .0041;
  const line = (t: number): number => .87 + (smiling ? .006 : worried ? -.002 : .0037) * t * t + .0005 * t;
  const opening = (t: number): number => arch(t) * (smiling ? .0018 : .0006);
  const lips = person.diner ? "#bd1633" : skin;
  patch(0, width, lips, woman ? 1 : .79, (t) => [line(t), line(t) + height * arch(t) * (.78 + .3 * Math.sin(4 * t) ** 2), 0], .0009, .0024);
  patch(0, width, lips, woman ? 1.12 : .91, (t) => [line(t) - opening(t) - height * arch(t), line(t) - opening(t), 0], .0016, .0028, 18, "lip");
  patch(0, width, "#482121", 1, (t) => [line(t) - opening(t), line(t) + .00045 * arch(t), 0], .0022, 0, 18, "inside");
  if (talking || smiling) patch(0, width * .74, sclera, .8, (t) =>
    [line(t * .74) - (talking ? .0001 : .0015) * arch(t), line(t * .74), 0], .0025, 0, 16, talking ? "teeth" : "fixed");
}
