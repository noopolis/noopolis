import { loadPeopleFile } from "#library-people";
import { beforeAll, describe, expect, it } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { romansIn, type Figure } from "../../../shared/three/index.ts";
import { readJoints } from "../../../shared/three/library/puppet.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { colosseumSite } from "../layout/colosseum-plan.ts";
import { handAt, HANDS } from "../layout/colosseum-ships-crew.ts";
import { SHIPS, shipAt } from "../layout/colosseum-ships-course.ts";
import { HULL, SHOW } from "../layout/colosseum-ships-plan.ts";
import { crewman, SITTING } from "./colosseum-crew-poses.ts";
import { drawFleets, oarsOf } from "./colosseum-ships-figures.ts";
import { alongOar, beamAt, benchAt, PLANKS, SEAT, SITS } from "./colosseum-ships-hull.ts";

type P = readonly [number, number, number];
const map = cityMapFor("rome")!, site = colosseumSite(map, map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!);
const near = { scale: 60, w: 1, h: 1 } as SceneCamera;
let joints: Awaited<ReturnType<typeof readJoints>>;
beforeAll(async () => {
  await new Promise<void>((done) => { if (romansIn(done)) done(); });
  joints = await readJoints((await loadPeopleFile("roman-joints"))!);
});

/** Where a place of a bone is, metres of the world in the man's own frame. */
function place({ pose, wears }: Figure, bone: number, at: P): P {
  const k = bone * 8, [a, b, c, w, x, y, z] = pose!.subarray(k, k + 7) as unknown as [number, number, number, number, number, number, number];
  const u = 2 * (b * at[2] - c * at[1]), v = 2 * (c * at[0] - a * at[2]), s = 2 * (a * at[1] - b * at[0]), size = wears!.size;
  return [(at[0] + w * u + b * s - c * v + x) * size, (at[1] + w * v + c * u - a * s + y) * size, (at[2] + w * s + a * v - b * u + z) * size];
}
const WRIST = [14, 40] as const, KNUCKLE = [18, 44] as const, ANKLE = [61, 64] as const;
const crewAt = (t: number): readonly Figure[] => drawFleets(site, near, t, undefined, 0, true).crew;

describe("the crews of the ships", () => {
  it("wear the finished tunics of the house, everybody of every ship, in the colour of the fleet where they fight", () => {
    const crew = crewAt(66);
    expect(crew).toHaveLength(SHIPS.length * 18);
    for (const { wears } of crew) expect(wears!.person.id).toMatch(/^roman-(work|belted)-/);
    const arms = crew.filter(({ id }) => id.includes("fight")).map(({ id, bears }) => `${SHIPS[+id.split(".")[1]!]!.fleet}:${bears!.wears.person.id}`);
    expect(new Set(arms)).toEqual(new Set(["0:roman-arms-1", "1:roman-arms-2"]));
  });

  it("have both hands closed on the oar through the whole stroke, and the feet on the planks", () => {
    let held = 0;
    for (const hand of HANDS.filter(({ job }) => job === "row")) for (let t = SHOW.enter + 12; t < SHOW.fight - 6; t += .37) {
      const ship = SHIPS[hand.ship]!, s = shipAt(ship, t);
      if (!s) continue;
      const oar = oarsOf(ship, s, t)[hand.n]!, side = hand.n < HULL.oars ? -1 : 1, k = hand.n % HULL.oars;
      if (oar.ahead < -.6) continue;
      const loom = (d: number): P => { const p = alongOar(k, side, oar, d); return [p[2] - side * SITS.z, p[1] - SEAT + SITTING, benchAt(k) + SITS.x - p[0]]; };
      const grips = [loom(-.86), loom(-.54)].sort((a, b) => b[0] - a[0]);
      const hold = { at: [grips[0]!, grips[1]!] as const, way: [grips[0]![0] - grips[1]![0], grips[0]![1] - grips[1]![1], grips[0]![2] - grips[1]![2]] as P, thick: .032 };
      const man = crewman(hand, ship.fleet, { at: { doing: "row", aboard: { ship: ship.id, at: [0, 0, side], turn: Math.PI } }, t, floor: PLANKS - SEAT + SITTING, hold, list: 0 })!, rest = joints.get(man.wears!.person.id)!;
      for (const n of [0, 1] as const) {
        const w = place(man, WRIST[n], rest[WRIST[n]]!), f = place(man, KNUCKLE[n], rest[KNUCKLE[n]]!), g = grips[n]!, foot = place(man, ANKLE[n], rest[ANKLE[n]]!);
        expect(Math.hypot(w[0] - g[0], w[1] - g[1], w[2] - g[2]), `wrist ${hand.id} at ${t}`).toBeLessThan(.12);
        expect(Math.hypot(f[0] - g[0], f[1] - g[1], f[2] - g[2]), `knuckles ${hand.id} at ${t}`).toBeLessThan(.09);
        expect(foot[1] - (PLANKS - SEAT + SITTING), `foot ${hand.id} at ${t}`).toBeCloseTo(.087, 1);
      }
      held++;
    }
    expect(held).toBeGreaterThan(1000);
  });

  it("fight with both feet on the deck, a different face beside each other", () => {
    let fought = 0;
    for (const hand of HANDS.filter(({ job }) => job === "fight")) for (let t = SHOW.fight; t < SHOW.leave; t += .53) {
      const at = handAt(hand, t);
      if (at?.doing !== "fence" || !at.aboard) continue;
      const man = crewman(hand, SHIPS[hand.ship]!.fleet, { at, t, floor: 0, list: 0 })!, rest = joints.get(man.wears!.person.id)!, [x, , z] = at.aboard.at;
      for (const bone of ANKLE) expect(Math.abs(z + Math.sin(at.aboard.turn) * place(man, bone, rest[bone]!)[2]) + .1, `foot ${hand.id} at ${t}`).toBeLessThan(beamAt(x));
      fought++;
    }
    expect(fought).toBeGreaterThan(300);
    for (const { id } of SHIPS) expect(new Set(crewAt(66).filter((man) => man.id.startsWith(`ship.${id}.fight`)).map(({ wears }) => wears!.person.id)).size).toBe(3);
  });

  it("have whole limbs in every pose of the show, and drop what they bear before they swim", () => {
    for (let t = 1; t < SHOW.drain; t += 1.9) for (const man of crewAt(t)) {
      expect(man.pose!.every(Number.isFinite), `${man.id} at ${t}`).toBe(true);
      for (let b = 0; b < 65; b++) expect(Math.abs(Math.hypot(...man.pose!.subarray(b * 8, b * 8 + 4)) - 1), `${man.id} at ${t}`).toBeLessThan(1e-3);
    }
    const wet = crewAt(SHOW.fight + 40).filter(({ id }) => id.startsWith("ship.5.fight"));
    expect(wet.filter(({ bears }) => !bears)).toHaveLength(2);
  });

  it("stand in for one another until the bodies are in: the crowd's plain figures", () => {
    const { items, crew } = drawFleets(site, near, 66, undefined, 0, false);
    expect(crew).toHaveLength(0);
    expect(items.length).toBeGreaterThanOrEqual(SHIPS.length * 18);
  });
});
