import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { drawColosseumCavea, WINDOW } from "./colosseum-cavea.ts";
import { drawColosseumOutside } from "./colosseum-outside.ts";
import { drawColosseumPaved, drawColosseumPlain } from "./colosseum-plain.ts";
import { BAYS, colosseumSite, HIGH_WALL } from "./colosseum-plan.ts";

type P = readonly [number, number, number];
interface Face { readonly at: readonly P[]; readonly n: P; readonly far: number; readonly low: P; readonly high: P; readonly rgb: readonly number[]; readonly name: string }
/** Nearer than this a face breaks up before the other one at the far side of the house; smaller ones and like colours do not show. */
const NEAR = .08, SMALL = .1, ALIKE = .1;

const map = cityMapFor("rome"), site = colosseumSite(map, map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!), [cx, , cz] = site.put(0, 0, 0);
const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function facesOf(...draws: readonly (typeof drawColosseumCavea)[]): readonly Face[] {
  const m = citySolids();
  for (const draw of draws) draw(m, site);
  return m.faces.flatMap(({ points, paint }): Face[] => {
    const at = points.map(([x = 0, y = 0, z = 0]): P => { const [u, h, v] = site.along(x - cx, y - site.y0, z - cz); return [u * M, h * M, v * M]; }), sum = [0, 0, 0];
    at.forEach((a, i) => { const b = at[(i + 1) % at.length]!; for (let k = 0; k < 3; k++) { const p = (k + 1) % 3, q = (k + 2) % 3; sum[k]! += (a[p]! - b[p]!) * (a[q]! + b[q]!); } });
    const long = Math.hypot(...sum);
    if (long < 1e-4) return [];
    const n = sum.map((v) => v / long) as [number, number, number], span = (pick: typeof Math.min): P => [0, 1, 2].map((k) => pick(...at.map((p) => p[k]!))) as [number, number, number];
    return [{ at, n, far: dot(n, at[0]!), low: span(Math.min), high: span(Math.max), rgb: paint.rgb, name: `${paint.finish ?? "plain"} ${paint.css.slice(3)}` }];
  });
}
const within = (x: number, y: number, at: readonly (readonly [number, number])[]): boolean => at.reduce((odd, [ax, ay], i) => { const [bx, by] = at[(i + at.length - 1) % at.length]!; return ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !odd : odd; }, false);

/** Faces of another colour that lie over a larger one and nearer to it than `NEAR`. */
function crumbs(faces: readonly Face[]): string[] {
  const CELL = 4, cells = new Map<string, number[]>(), found = new Map<string, number>(), size = ({ low, high }: Face): number => Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  faces.forEach((f, i) => { const [a, b, c, d] = [f.low[0], f.high[0], f.low[2], f.high[2]].map((v) => Math.floor(v / CELL)) as [number, number, number, number]; for (let x = a; x <= b; x++) for (let z = c; z <= d; z++) { const key = `${x},${z}`, cell = cells.get(key); if (cell) cell.push(i); else cells.set(key, [i]); } });
  const seen = new Set<number>();
  for (const cell of cells.values()) for (const i of cell) for (const j of cell) {
    const s = faces[i]!, t = faces[j]!;
    if (i === j || size(s) > size(t) || size(s) === size(t) && i > j || Math.abs(dot(s.n, t.n)) < .995 || s.low[1] > t.high[1] + NEAR || t.low[1] > s.high[1] + NEAR) continue;
    if (Math.max(...s.rgb.map((v, k) => Math.abs(v - t.rgb[k]!))) < ALIKE) continue;
    const away = s.at.map((p) => dot(t.n, p) - t.far);
    // Two bodies that stand on each other touch in a face nobody sees.
    if (Math.min(...away.map(Math.abs)) > NEAR || Math.abs(t.n[1]) > .9 && Math.max(...away.map(Math.abs)) < .001) continue;
    if (seen.has(i * 65536 + j)) continue;
    seen.add(i * 65536 + j);
    const level = Math.hypot(t.n[0], t.n[2]), x: P = level > .1 ? [-t.n[2] / level, 0, t.n[0] / level] : [1, 0, 0], y: P = [t.n[1] * x[2] - t.n[2] * x[1], t.n[2] * x[0] - t.n[0] * x[2], t.n[0] * x[1] - t.n[1] * x[0]];
    const flat = ({ at }: Face) => at.map((p) => [dot(p, x), dot(p, y)] as const), a = flat(s), b = flat(t), [x0, x1, y0, y1] = [Math.min(...a.map((p) => p[0])), Math.max(...a.map((p) => p[0])), Math.min(...a.map((p) => p[1])), Math.max(...a.map((p) => p[1]))];
    if (Math.min(x1 - x0, y1 - y0) < SMALL) continue;
    let over = 0;
    for (let k = .5; k < 8; k++) for (let l = .5; l < 8; l++) {
      const px = x0 + (x1 - x0) * k / 8, py = y0 + (y1 - y0) * l / 8;
      if (!within(px, py, a) || !within(px, py, b)) continue;
      const on: P = [0, 1, 2].map((c) => x[c]! * px + y[c]! * py + t.n[c]! * t.far) as [number, number, number];
      if (Math.abs(dot(s.n, on) - s.far) < NEAR) over++;
    }
    if (over / 64 * (x1 - x0) * (y1 - y0) > .02) { const key = `${s.name} over ${t.name} at ${s.low[1].toFixed(1)} m`; found.set(key, (found.get(key) ?? 0) + 1); }
  }
  return [...found].map(([key, count]) => `${count} of ${key}`);
}

describe("faces that lie on each other", () => {
  it.each([["the house with plain columns and doors", [drawColosseumCavea, drawColosseumPlain]], ["the house with its slabs", [drawColosseumCavea, drawColosseumPaved]], ["the outside", [drawColosseumOutside]]] as const)("keep clear of one another or are let in: %s", (_, draws) => {
    expect(crumbs(facesOf(...draws))).toEqual([]);
  });
  it("finds a window hung before the wall instead of let into it", () => {
    const wall = facesOf((m) => { m.face([site.put(-3, 0, 25), site.put(3, 0, 25), site.put(3, 0, 31), site.put(-3, 0, 31)], "#cbc3b5"); m.face([site.put(-.6, .07, 27), site.put(.6, .07, 27), site.put(.6, .07, 29), site.put(-.6, .07, 29)], "#2b241d"); });
    expect(crumbs(wall)).toHaveLength(1);
  });
  it("lets a window with its frame into every bay of the high wall that has no door", () => {
    const m = citySolids();
    drawColosseumCavea(m, site);
    const dark = m.faces.filter(({ points, paint }) => paint.css === "rgb(43,36,29)" && points.every(([, y = 0]) => { const h = (y - site.y0) * M; return h > HIGH_WALL.from + 1 && h < HIGH_WALL.top; }));
    expect(dark).toHaveLength(BAYS - 16);
    for (const { points } of dark) expect(Math.max(...points.map(([, y = 0]) => y)) - Math.min(...points.map(([, y = 0]) => y))).toBeCloseTo((WINDOW.high - WINDOW.low) / M, 5);
  });
});
