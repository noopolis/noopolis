import { beforeAll, expect, it } from "vitest";
import { romansIn, type Figure } from "../../../shared/three/index.ts";
import { isPlayer, plays } from "./stage-actors.ts";

beforeAll(async () => { while (!romansIn(() => {})) await new Promise((ok) => setTimeout(ok, 10)); }, 60_000);
it("puts a mask on every player, and only who speaks moves his hands", () => {
  const at = (id: string, act: Figure["act"], seconds: number): Figure => { const f: Figure = { id, x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act, stride: 0, room: 0 }; plays(f, seconds); return f; };
  const way = (act: Figure["act"]): number => { let sum = 0, last: readonly number[] | undefined; for (let t = 0; t < 12; t += .2) { const hand = [...at("theatre.actor.3", act, t).pose!.slice(40 * 8 + 4, 40 * 8 + 7)]; if (last) sum += Math.hypot(...hand.map((v, i) => v - last![i]!)); last = hand; } return sum; };
  expect(isPlayer("theatre.actor.3~20")).toBe(true); expect(isPlayer("theatre.ima.3.1")).toBe(false);
  for (let i = 0; i < 7; i++) { const f = at(`theatre.actor.${i}`, "talk", 3); expect(f.bears!.wears.person.id).toBe("roman-arms-7"); expect(f.pose!.every(Number.isFinite)).toBe(true); }
  expect(way("talk")).toBeGreaterThan(way("listen") * 3);
});
