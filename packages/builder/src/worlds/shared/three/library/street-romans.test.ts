import { beforeAll, describe, expect, it, vi } from "vitest";
import type { OutfitId } from "@noopolis/model";
import type { LiveLooks } from "../../../core/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import { ROMANS, TINTS, headsFor, looksFor, romanOf } from "./romans.ts";
import { clipOf } from "./figure.ts";
import type { Library } from "./frame.ts";
import { loadedPeople, requestLibrary } from "./gate.ts";
import { loadPeopleFile } from "./files-node.ts";
import { BONES, readPeople } from "./pack.ts";
import { somebodyNear, splitFigures } from "./split.ts";

let romans: Library;
beforeAll(async () => {
  requestLibrary(true);
  while (!loadedPeople(true)) await new Promise((ok) => setTimeout(ok, 10));
  romans = loadedPeople(true)!;
}, 60_000);
const looksOf = (outfit: OutfitId): LiveLooks => Object.assign(() => "person" as const, { periodOutfit: () => outfit }) as unknown as LiveLooks;
const item = (id: string, child = false, more: Partial<RobotBody> = {}): BodyTraffic => ({ at: [0, 0, 0], turn: [1, 0], scale: 1, body: { id, posture: "standing", idle: false, stride: 2, look: { look: "person", child, scale: 1 }, ...more } }) as unknown as BodyTraffic;
const split = (outfit: OutfitId, ...items: BodyTraffic[]): ReturnType<typeof splitFigures> => splitFigures(items, .42, looksOf(outfit), undefined, 0, romans.dress);

describe("the streets of the Romans", () => {
  it("ask for their file only when somebody is tall enough to be seen", () => {
    const from = (away: number, x = 500): Parameters<typeof somebodyNear>[1] => ({ w: 1000, h: 800, scale: 1, project: () => ({ x, y: 400 }), perspective: { eye: [0, away, 0], focal: 900 } }) as never, unit = .42, walker = [item("crowd.1")];
    const old = { unit, romans: true }, px = (away: number): number => 1.75 * unit * 900 / away;
    expect(px(80)).toBeGreaterThan(8); expect(somebodyNear(walker, from(80), old)).toBe(true);
    expect(px(90)).toBeLessThan(8); expect(somebodyNear(walker, from(90), old), "from high over the city").toBe(false);
    expect(somebodyNear(walker, from(80, 1200), old), "outside the picture").toBe(false); expect(somebodyNear([], from(1), old)).toBe(false);
    expect(somebodyNear(walker, from(80), { unit }), "a new city asks by the way on the ground").toBe(true);
  });
  it("reuses the heads for a body across outfits and keeps children separate", () => {
    const group = headsFor("belted"), child = headsFor("boy");
    const scan = vi.spyOn(romans.data.persons, "filter");
    try {
      expect(headsFor("poor")).toEqual(group);
      expect(headsFor("boy")).toEqual(child);
      expect(romanOf("boy", 0, 0, [0, 0, 0, 0]).person.kind).toContain("c");
      expect(romanOf("poor", 0, 0, [0, 0, 0, 0]).person.kind).not.toContain("c");
      expect(scan).not.toHaveBeenCalled();
    } finally { scan.mockRestore(); }
  });
  it("give nobody the two heads whose hair is one smooth cap", () => {
    const seen = new Set(Array.from({ length: 400 }, (_, i) => romanOf("citizen", i % headsFor("citizen").count, i % TINTS, [.1, .2, .3, .4]).person.id));
    expect(seen.size).toBe(8); for (const id of ["roman-toga-2", "roman-toga-5", "roman-toga-8", "roman-toga-11"]) expect(seen).not.toContain(id);
  });
  it("know how much lower than their seat a stone step is", () => {
    const on = (step?: number): BodyTraffic => item("crowd.1", false, { posture: "seated", rest: { kind: "chair", step } } as never), low = (step?: number): number | undefined => split("tunica-poor", on(step)).figures[0]!.low;
    const unit = split("tunica-poor", on()).figures[0]!.unit;
    expect(low(.31 * unit)).toBeCloseTo(.1); expect(low(.46 * unit)).toBe(0); expect(low()).toBeUndefined();
    expect(splitFigures([on(.31 * unit)], .42, looksOf("tunica-poor")).figures[0]?.low, "a modern city stays as it is").toBeUndefined();
  });
  it("dress people by their outfit, the same person all day, women as women", () => {
    const { figures, rest } = split("toga", item("crowd.1"), item("crowd.2"), item("marcus"));
    expect(rest).toHaveLength(0);
    for (const { wears } of figures) expect(wears!.person.id).toMatch(/^roman-toga-/);
    expect(split("toga", item("crowd.1")).figures[0]!.wears).toBe(figures[0]!.wears);
    for (const outfit of ["tunica-femina", "stola-palla"] as const) for (let i = 0; i < 40; i++) expect(romans.dress!("crowd." + i, outfit)!.person.id).toMatch(/^roman-(dress|palla)-/);
    expect(new Set(Array.from({ length: 200 }, (_, i) => romans.dress!("crowd." + i, "tunica-poor")!.person.id)).size).toBeGreaterThan(6);
  });
  it("leave gladiators their figure", () => {
    for (const outfit of ["gladiator-thraex", "gladiator-retiarius"] as const)
      expect(split(outfit, item("crowd.1")).rest, outfit).toHaveLength(1);
    expect(split("tunica-puer", item("crowd.1")).figures, "grown up").toHaveLength(1);
  });
  it("dress Athens as Greeks: no toga, no stripe, women in the peplos, whatever they are called", () => {
    for (const outfit of [undefined, "chiton", "exomis", "himation", "archon-himation", "dikastes-cloak", "peplos"] as const) for (let i = 0; i < 60; i++) for (const presents of ["woman", "man"] as const) {
      const { person } = romans.dress!("crowd." + i, outfit, presents)!;
      expect(person.id, `${outfit} ${presents}`).toMatch(presents === "woman" ? /^roman-(dress|palla)-/ : /^roman-(belted|work)-/);
      for (const look of looksFor("crowd." + i, outfit, presents)!) expect([...(ROMANS[look] as { lower?: readonly string[] }).lower ?? []]).not.toContain("purple");
    }
    expect(split("scythian-archer", item("crowd.1")).figures, "the archers of the city").toHaveLength(0);
  });
  it("leave the toga to the officials and few others in a theatre", () => {
    const togas = (seat: string): number => Array.from({ length: 200 }, (_, i) => romans.dress!(`theatre.${seat}.${i}`, "toga")!).filter(({ person }) => person.id.startsWith("roman-toga-")).length;
    expect(togas("orchestra.1")).toBe(200); expect(togas("ima.1")).toBeGreaterThan(25); expect(togas("ima.1")).toBeLessThan(80);
  });
  it("make children of the young ones: small, with a large head, always dressed, and never in the place of a grown person", () => {
    const tall = (c: NonNullable<ReturnType<NonNullable<Library["dress"]>>>): number => { const [first, count] = c.person.levels[0], [low, reach] = romans.data.span; let top = 0; for (let k = first; k < first + count; k++) top = Math.max(top, (romans.data.shape[k * 8]! >>> 16) / 65535 * reach + low); return top * c.size; };
    for (let i = 0; i < 40; i++) {
      const [child] = split("tunica-puer", item("crowd." + i, true)).figures, own = child!.wears!;
      expect(own.person.id).toMatch(/^roman-(belted|dress)-\d-child$/); expect(tall(own)).toBeGreaterThan(1.1); expect(tall(own)).toBeLessThan(1.45);
      expect(romans.dress!("crowd." + i, "tunica-poor")!.person.kind).not.toContain("c"); expect(romans.dress!("crowd." + i, "tunica-femina")!.person.kind).not.toContain("c");
    }
  });
  it("dress a priest of Isis in linen, not in a toga", () => {
    for (let i = 0; i < 40; i++) expect(romans.dress!("crowd." + i, "sacerdos-linen")!.person.id).toMatch(/^roman-belted-/);
  });
  it("show a motion of their own for all they do there", () => {
    for (const outfit of ["tunica-poor", "toga", "tunica-femina", "stola-palla", "tunica-opifex", "worker-cloak"] as const) for (let i = 0; i < 20; i++) {
      const one = romans.dress!("crowd." + i, outfit)!, { clips } = one.person;
      for (const [act, clip] of [["walk", "walk"], ["stand", "stand"], ["talk", "stand"], ["phone", "stand"], ["sit", "sit"], ["type", "sit"]] as const) expect(clipOf(one, act), one.person.id + " " + act).toBe(clips[clip]);
    }
  });
  it("let the arms hang while they stand and walk: spread arms pull a toga apart", async () => {
    const { persons, shape, motion, span: [low, reach] } = await readPeople((await loadPeopleFile("romans"))!);
    for (const { id, clips, levels: [[first, count]] } of persons) for (const clip of ["stand", "walk"]) {
      const [from, frames] = clips[clip]!; let wide = 0;
      for (let f = from; f < from + frames; f += 3) for (let c = first; c < first + count; c += 5) {
        const k = c * 8, half = (n: number): number => low + (shape[k + (n >> 1)]! >>> (n & 1) * 16 & 65535) / 65535 * reach, x = half(0), y = half(1), z = half(2);
        let across = 0;
        for (let n = 0; n < 4; n++) {
          const by = (shape[k + 4]! >>> n * 8 & 255) / 255; if (!by) continue;
          const at = (f * BONES + (shape[k + 3]! >>> n * 8 & 255)) * 8, [qx, qy, qz, qw, move] = [0, 1, 2, 3, 4].map((i) => motion[at + i]! / 32767) as [number, number, number, number, number];
          across += by * (x * (1 - 2 * (qy * qy + qz * qz)) + y * 2 * (qx * qy - qz * qw) + z * 2 * (qx * qz + qy * qw) + move * 4);
        }
        wide = Math.max(wide, Math.abs(across));
      }
      expect(wide, `${id} ${clip}`).toBeLessThan(.46);
    }
  });
});
