import { beforeAll, describe, expect, it } from "vitest";
import type { OutfitId } from "@noopolis/model";
import type { LiveLooks } from "../../../core/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import { clipOf } from "./figure.ts";
import type { Library } from "./frame.ts";
import { loadedPeople, requestLibrary } from "./gate.ts";
import { splitFigures } from "./split.ts";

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
  it("dress people by their outfit, the same person all day, women as women", () => {
    const { figures, rest } = split("toga", item("crowd.1"), item("crowd.2"), item("marcus"));
    expect(rest).toHaveLength(0);
    for (const { wears } of figures) expect(wears!.person.id).toMatch(/^roman-toga-/);
    expect(split("toga", item("crowd.1")).figures[0]!.wears).toBe(figures[0]!.wears);
    for (const outfit of ["tunica-femina", "stola-palla"] as const) for (let i = 0; i < 40; i++) expect(romans.dress!("crowd." + i, outfit)!.person.id).toMatch(/^roman-(dress|palla)-/);
    expect(new Set(Array.from({ length: 200 }, (_, i) => romans.dress!("crowd." + i, "tunica-poor")!.person.id)).size).toBeGreaterThan(6);
  });
  it("leave children, players and gladiators their figure", () => {
    expect(split("tunica-poor", item("crowd.1", true)).figures).toHaveLength(0);
    for (const outfit of ["histrio", "gladiator-thraex", "gladiator-retiarius"] as const)
      expect(split(outfit, item("crowd.1")).rest, outfit).toHaveLength(1);
    expect(split("tunica-puer", item("crowd.1")).figures, "grown up").toHaveLength(1);
  });
  it("show a motion of their own for all they do there", () => {
    for (const outfit of ["tunica-poor", "toga", "tunica-femina", "stola-palla", "tunica-opifex", "worker-cloak"] as const) for (let i = 0; i < 20; i++) {
      const one = romans.dress!("crowd." + i, outfit)!, { clips } = one.person;
      for (const [act, clip] of [["walk", "walk"], ["stand", "stand"], ["talk", "stand"], ["phone", "stand"], ["sit", "sit"], ["type", "sit"]] as const) expect(clipOf(one, act), one.person.id + " " + act).toBe(clips[clip]);
    }
  });
});
