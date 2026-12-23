// Every cutaway inside of Rome, every district: no piece of furniture stands in another, in a wall or in a water basin.
// The plans place everything through the scene kit, so the test listens to the kit and measures the footprints in plan metres.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { footprintFloor } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { cityMapScene } from "./city-map-scene.ts";
import type { Scene } from "./rome-caelian-plan-scene.ts";

interface Thing { kind: string; u: number; v: number; w: number; d: number; low: number; high: number; turn: number }
const recorded = vi.hoisted(() => ({ scenes: [] as Thing[][] }));

vi.mock("./rome-caelian-plan-scene.ts", async (original) => {
  const kit = await original<typeof import("./rome-caelian-plan-scene.ts")>();
  return {
    ...kit,
    openScene(...args: Parameters<typeof kit.openScene>): Scene {
      const s = kit.openScene(...args), things: Thing[] = [];
      recorded.scenes.push(things);
      let depth = 0;
      // A counter sets its own jars: only what the plan itself places counts.
      const put = (kind: string, u: number, v: number, w: number, d: number, low: number, high: number, turn = 0): void => { if (!depth) things.push({ kind, u, v, w, d, low, high, turn }); };
      const placed = <A extends unknown[]>(draw: (...a: A) => void, note: (...a: A) => void) => (...a: A): void => { note(...a); depth++; draw(...a); depth--; };
      return {
        ...s,
        altar: placed(s.altar, (u, v, w = 1.2, d = 0.9, h = 1.05, base = 0) => put("altar", u, v, w, d, base, base + h)),
        brazier: placed(s.brazier, (u, v, k = 1, base = 0) => put("brazier", u, v, 0.36 * k, 0.36 * k, base, base + 0.73 * k)),
        bench: placed(s.bench, (u, v, long, wide = 0.5, h = 0.45, turn = 0, base = 0) => put("bench", u, v, long, wide, base, base + h, turn)),
        bunk: placed(s.bunk, (u, v, turn = 0) => put("bunk", u, v, 2, 0.85, 0, 1.8, turn)),
        rack: placed(s.rack, (u, v, long, turn = 0) => put("rack", u, v, long, 0.1, 0.1, 2.2, turn)),
        jar: placed(s.jar, (u, v, r = 0.3, h = 1) => put("jar", u, v, r * 1.7, r * 1.7, 0, h)),
        stack: placed(s.stack, (u, v, w, d, h, _color, _courses, turn = 0) => put("stack", u, v, w, d, 0, h, turn)),
        counter: placed(s.counter, (u, v, long, turn = 0) => put("counter", u, v, long, 0.7, 0, 1, turn)),
        statue: placed(s.statue, (u, v, o) => put("statue", u, v, o.heightM * 0.4, o.heightM * 0.4, o.baseM ?? 0, (o.baseM ?? 0) + (o.pedestalH ?? 0) + o.heightM, ((o.yawDeg ?? 0) * Math.PI) / 180)),
        throne: placed(s.throne, (u, v, h, yaw, o = {}) => put("throne", u, v, h * 0.45, h * 0.45, o.baseM ?? 0, (o.baseM ?? 0) + h, (yaw * Math.PI) / 180)),
        column: placed(s.column, (...a) => put("column", a[0], a[1], a[3] * 1.8, a[3] * 1.8, a[2], a[2] + a[4])),
        stub: placed(s.stub, (...a) => put("column", a[0], a[1], a[3] * 1.8, a[3] * 1.8, a[2], a[2] + a[4])),
        wall: placed(s.wall, (u0, v0, u1, v1, thick, h, _color, base = 0) => put("wall", (u0 + u1) / 2, (v0 + v1) / 2, Math.hypot(u1 - u0, v1 - v0), thick, base, base + h, Math.atan2(v1 - v0, u1 - u0))),
        box: placed(s.box, (u, v, base, w, d, h, _color, turn = 0) => put("box", u, v, w, d, base, base + h, turn)),
        pool: placed(s.pool, (u0, u1, v0, v1, _coping, _water, rim = 0.5) => put("pool", (u0 + u1) / 2, (v0 + v1) / 2, Math.abs(u1 - u0), Math.abs(v1 - v0), 0, rim)),
      };
    },
  };
});

const corners = (t: Thing): [number, number][] => ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([a, b]) => {
  const x = (a * t.w) / 2, y = (b * t.d) / 2;
  return [t.u + x * Math.cos(t.turn) - y * Math.sin(t.turn), t.v + x * Math.sin(t.turn) + y * Math.cos(t.turn)];
});
/** How deep two turned rectangles reach into each other, in metres. */
function depthOf(a: Thing, b: Thing): number {
  const ca = corners(a), cb = corners(b);
  return Math.min(...[a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2].map((t) => {
    const on = (list: [number, number][]): number[] => list.map(([x, y]) => x * Math.cos(t) + y * Math.sin(t)), pa = on(ca), pb = on(cb);
    return Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
  }));
}
/** Masonry meets masonry, and a fountain has its statues in the water. */
const built = (t: Thing): boolean => t.kind === "wall" || t.kind === "box" || t.kind === "pool";
const allowed = (a: Thing, b: Thing): boolean => (built(a) && built(b)) || (a.kind === "statue" && b.kind === "pool") || (a.kind === "pool" && b.kind === "statue");

test("no furniture of a Roman inside stands in another piece, in a wall or in a water basin", () => {
  const scene = cityMapScene(romeSociety(), false, false), hits: string[] = [];
  let things = 0;
  for (const [place, building] of scene.buildings) {
    const b = building as Parameters<typeof footprintFloor>[0];
    if (!b.frame) continue;
    recorded.scenes.length = 0;
    footprintFloor(b, 0);
    for (const list of recorded.scenes) {
      const solid = list.filter((t) => t.kind !== "box" || t.high - t.low > 0.25);
      things += solid.length;
      solid.forEach((a, i) => solid.slice(i + 1).forEach((c) => {
        if (allowed(a, c) || Math.min(a.high, c.high) - Math.max(a.low, c.low) < 0.12 || depthOf(a, c) < 0.08) return;
        hits.push(`${place}: ${a.kind} ${a.u.toFixed(1)}, ${a.v.toFixed(1)} in ${c.kind} ${c.u.toFixed(1)}, ${c.v.toFixed(1)}`);
      }));
    }
  }
  assert.ok(things > 3000, `${things} things measured`);
  assert.deepEqual([...new Set(hits)], []);
});
