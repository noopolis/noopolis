import { beforeAll, expect, it } from "vitest";
import { puppetOf, romansIn, type Figure } from "../../../shared/three/index.ts";
import { isPlayer, plays, SOLE } from "./stage-actors.ts";

beforeAll(async () => { while (!romansIn(() => {})) await new Promise((ok) => setTimeout(ok, 10)); }, 60_000);
it("puts a mask on every player, and only who speaks moves his hands", () => {
  const at = (id: string, act: Figure["act"], seconds: number): Figure => { const f: Figure = { id, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act, stride: 0, room: 0 }; plays(f, seconds); return f; };
  const way = (act: Figure["act"]): number => { let sum = 0, last: readonly number[] | undefined; for (let t = 0; t < 12; t += .2) { const hand = [...at("theatre.actor.3", act, t).pose!.slice(40 * 8 + 4, 40 * 8 + 7)]; if (last) sum += Math.hypot(...hand.map((v, i) => v - last![i]!)); last = hand; } return sum; };
  expect(isPlayer("theatre.actor.3~20")).toBe(true); expect(isPlayer("theatre.ima.3.1")).toBe(false);
  for (let i = 0; i < 7; i++) { const f = at(`theatre.actor.${i}`, "talk", 3); expect(f.bears!.wears.person.id).toBe("roman-arms-7"); expect(f.pose!.every(Number.isFinite)).toBe(true); }
  expect(way("talk")).toBeGreaterThan(way("listen") * 3);
});
it("dresses masters in a mantle and slaves in a short tunic, all on wooden soles", () => {
  const worn = new Set<string>();
  for (let i = 0; i < 12; i++) {
    const f: Figure = { id: `theatre.actor.${i}`, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act: "listen", stride: 0, room: 0 }; plays(f, 2);
    const body = puppetOf(f.wears!.person)!, low = body.take("stand", 2 + 0).ankle("left")[1]; body.pose.set(f.pose!);
    worn.add(f.wears!.person.id.split("-")[1]!); expect(body.ankle("left")[1] - low, f.id).toBeCloseTo(SOLE, 1);
    // The middle of the underside of a sole, as made under the feet of the short tunics, stands on the boards near the ankle.
    for (const [foot, side] of [[61, 1], [64, -1]] as const) {
      const [x, y, z, w, ...to] = [...f.bears!.pose.slice(foot * 8, foot * 8 + 7)] as [number, number, number, number, number, number, number], p = [.203 * side, -SOLE, .147], u = [y * p[2]! - z * p[1]!, z * p[0]! - x * p[2]!, x * p[1]! - y * p[0]!], at = [y * u[2]! - z * u[1]!, z * u[0]! - x * u[2]!, x * u[1]! - y * u[0]!].map((v, k) => p[k]! + 2 * (w * u[k]! + v) + to[k]!), ankle = body.ankle(side > 0 ? "left" : "right");
      expect(Math.abs(at[1]!), `${f.id} ${f.wears!.person.id}: the sole is on the boards`).toBeLessThan(.02);
      expect(Math.hypot(at[0]! - ankle[0], at[2]! - ankle[2]), "and under the foot").toBeLessThan(.17);
    }
  }
  expect([...worn].sort()).toEqual(["belted", "toga"]);
});
