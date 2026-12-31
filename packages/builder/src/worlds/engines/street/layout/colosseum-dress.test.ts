// Who wears what where in the Colosseum, how full the benches are, and that no two people near each other share a face.
import { describe, expect, it } from "vitest";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { colosseumSeating } from "./colosseum-crowd.ts";
import { APART, facesOf, KNIGHTS, type Dress } from "./colosseum-dress.ts";
import { DOES, keepsSeat, moodOf } from "./colosseum-mood.ts";

const map = cityMapFor("rome"), b = map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!, seats = colosseumSeating(map, b);
const share = (of: typeof seats, ...dresses: Dress[]): number => of.filter(({ dress }) => dresses.includes(dress)).length / of.length;
const rank = (id: string): typeof seats => seats.filter((s) => s.rank === id), togas = ["senator", "knight", "citizen"] as const, women = ["matron", "dyed", "dress"] as const;

describe("the seats of the Colosseum", () => {
  it("follow the rule of the time: togas in front, plain tunics higher up, women and the poor at the top", () => {
    expect(share(rank("podium"), "senator", "knight")).toBe(1); expect(share(rank("podium"), "senator")).toBeGreaterThan(.7);
    expect(share(rank("first").filter(({ row }) => row < KNIGHTS), ...togas)).toBeGreaterThan(.88);
    expect(share(rank("first").filter(({ row }) => row >= KNIGHTS), "citizen")).toBeGreaterThan(.8);
    expect(share(rank("second"), "citizen")).toBeGreaterThan(.5); expect(share(rank("third"), ...togas)).toBeLessThan(.16);
    expect(share(rank("wood"), ...women)).toBeGreaterThan(.78); expect(share(seats.filter(({ rank: id }) => id !== "wood"), ...women)).toBe(0);
  });
  it("are full on a day of the games, with some gaps", () => {
    expect(seats.length).toBeGreaterThan(22_000); expect(seats.length).toBeLessThan(29_000);
    const pairs = seats.filter((s, i) => { const next = seats[i + 1]; return next?.rank === s.rank && next.row === s.row && next.bay === s.bay; });
    const wide = pairs.map((s) => { const next = seats[seats.indexOf(s) + 1]!; return Math.hypot(next.at[0] - s.at[0], next.at[2] - s.at[2]) * M; }).filter((_, i) => i % 7 === 0);
    expect(wide.filter((d) => d < .75).length / wide.length).toBeGreaterThan(.75); expect(wide.filter((d) => d > 1).length / wide.length).toBeGreaterThan(.05);
    expect(Math.min(...wide)).toBeGreaterThan(.58);
  });
});

it("nobody has the face of somebody within five metres, and the same head sits as far off as it can", () => {
  const group = (dress: Dress) => togas.includes(dress as "citizen") ? { group: "toga", count: 12 } : dress === "matron" || dress === "dyed" ? { group: "palla", count: 5 } : dress === "dress" ? { group: "dress", count: 5 }
    : dress === "elder" ? { group: "elder", count: 4 } : dress === "worker" ? { group: "work", count: 3 } : { group: "belted", count: 4 };
  const faces = facesOf(seats, group, 12, M), key = (i: number): string => `${group(seats[i]!.dress).group}.${faces[i]!.head}`;
  const cells = new Map<string, number[]>(), at = (n: number): number => Math.floor(n * M / APART);
  seats.forEach(({ at: [x, y, z] }, i) => { const k = `${at(x)}.${at(y)}.${at(z)}`; cells.set(k, [...cells.get(k) ?? [], i]); });
  let twins = 0; const heads: number[] = [];
  for (let i = 0; i < seats.length; i += 3) {
    const [x, y, z] = seats[i]!.at;
    let near = Infinity;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let d = -1; d <= 1; d++) for (const j of cells.get(`${at(x) + a}.${at(y) + c}.${at(z) + d}`) ?? []) {
      if (j === i || key(i) !== key(j)) continue;
      const p = seats[j]!.at, far = Math.hypot(p[0] - x, p[1] - y, p[2] - z) * M;
      if (far >= APART) continue;
      near = Math.min(near, far);
      if (faces[j]!.tint === faces[i]!.tint) twins++;
    }
    if (group(seats[i]!.dress).group === "toga") heads.push(near);
  }
  expect(twins).toBe(0);
  heads.sort((p, q) => p - q);
  expect(heads[0]).toBeGreaterThan(.9); // never the neighbour, nor who sits in front or behind
  expect(heads[Math.floor(heads.length / 20)]).toBeGreaterThan(1.3);
});

describe("the mood of the house", () => {
  it("lets nobody stand up into the head of the row in front", () => {
    const stands = (id: string): number[] => [...new Set(rank(id).filter((s) => !keepsSeat(s)).map(({ row }) => row))].sort((p, q) => p - q);
    expect(stands("podium")).toEqual([]); expect(stands("box")).toEqual([]); expect(stands("wood")).toEqual([0]);
    expect(stands("first")).toHaveLength(20); expect(stands("third")).toHaveLength(7);
  });
  const count = (mood: ReturnType<typeof moodOf>, calm = false): number[] => { const n = DOES.map(() => 0); for (let i = 0; i < 6000; i++) n[mood(i, calm)]!++; return n.map((v) => v / 6000); };
  it("is calm during a bout, loud at its end, and on its feet when the ships fight", () => {
    const bout = count(moodOf(600, 50, undefined)), end = count(moodOf(613, 50, undefined)), wild = count(moodOf(600, 50, { level: 1, beat: 3 }));
    expect(bout[0]).toBeGreaterThan(.6); expect(bout[4]! + bout[5]!).toBeLessThan(.08); expect(bout[1]).toBeGreaterThan(.1);
    expect(end[2]).toBeGreaterThan(.25); expect(wild[4]! + wild[5]!).toBeGreaterThan(.33); expect(wild[0]).toBeLessThan(.15);
  });
  it("lets those of rank keep their seat, and nobody change more than now and then", () => {
    const wild = moodOf(600, 50, { level: 1, beat: 3 });
    expect(count(wild, true)[4]! + count(wild, true)[5]!).toBe(0);
    const now = moodOf(600, 50, undefined), next = moodOf(600, 51, undefined);
    let changed = 0;
    for (let i = 0; i < 6000; i++) if (now(i, false) !== next(i, false)) changed++;
    expect(changed / 6000).toBeLessThan(.1);
  });
});
