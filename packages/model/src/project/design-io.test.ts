import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { knownLayout } from "../world/layouts.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import { V1_DEFAULTS, V1_LAYOUT_WORLDS, expandSociety, sameJson } from "./design-defaults.ts";
import { readDesign, readDesignDocument, readSociety, writeDesign } from "./design-io.ts";
import { FORMAT } from "./model-schema.ts";
import { validateSociety } from "./validation.ts";
import { designInputSchema } from "./design-input.ts";
import { landmarkKind, mapSymbols } from "../canvas/group-scope.ts";

const evening = {
  format: FORMAT,
  society: {
    id: "evening", worldLayout: "buenos-aires-almagro",
    liveSession: { date: "2020-03-25", startMinute: 1258, simSecondsPerTick: 60, ticks: 12 },
    teams: [{ id: "home-mara-julian", groupType: "Household", homeDay: { moments: [{ at: "21:00", minutes: 5, act: "applaud" }] } }],
    people: [{ id: "mara" }, { id: "julian" }, { id: "ines" }],
  },
};

const registryRoot = new URL("../../../registry/", import.meta.url);
const registryDesigns = (): [string, unknown][] => readdirSync(registryRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((kind) => readdirSync(new URL(kind.name + "/", registryRoot), { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((entry) => {
      try {
        return [[kind.name + "/" + entry.name, JSON.parse(readFileSync(new URL(`${kind.name}/${entry.name}/project.json`, registryRoot), "utf8"))] as [string, unknown]];
      } catch { return []; }
    }));

describe("readDesign", () => {
  test("fills the frozen v1 defaults into the compact applause design", () => {
    const { society, defaults } = readDesignDocument(JSON.stringify(evening));
    expect(society.name).toBe("Evening");
    expect(society.sceneRenderer).toBe("city");
    expect(society.behavior).toBe("behavior/modern-city");
    expect(society.worldFocus).toEqual({ place: "home-mara-julian" });
    expect(society.teams[0]).toMatchObject({ name: "Home Mara Julian", parentId: null, color: "blue", mode: "swarm",
      description: "", dynamics: "" });
    expect(society.people.map((p) => [p.name, p.role, p.teamIds])).toEqual([
      ["Mara", "Resident", ["home-mara-julian"]], ["Julian", "Resident", ["home-mara-julian"]], ["Ines", "Resident", ["home-mara-julian"]]]);
    expect(society.people[0]).toMatchObject({ story: "", goal: "", instructions: "", tools: [] });
    expect(society.people[0]?.mind).toBeUndefined();
    expect(defaults.map((d) => d.pointer)).toContain("/society/people/2/teamIds");
  });

  test("keeps explicit values, extensions and explicit empty arrays", () => {
    const doc = structuredClone(evening);
    Object.assign(doc.society.teams[0]!, { color: "gold", custom: { kept: true } });
    Object.assign(doc.society.people[0]!, { teamIds: [], role: "Teacher" });
    const society = readDesign(doc);
    expect(society.teams[0]).toMatchObject({ color: "gold", custom: { kept: true } });
    expect(society.people[0]).toMatchObject({ teamIds: [], role: "Teacher" });
  });

  test("infers memberships only for one household", () => {
    const doc = structuredClone(evening);
    doc.society.teams.push({ id: "home-b", groupType: "Household", homeDay: { moments: [] } });
    const { society } = expandSociety(doc.society);
    expect((society as { people: { teamIds?: unknown }[] }).people[0]?.teamIds).toBeUndefined();
    expect(() => readDesign(doc)).toThrow();
  });

  test("rejects another format and invalid JSON", () => {
    expect(() => readDesign({ format: "other", society: evening.society })).toThrow(/format/);
    expect(() => readDesign("{")).toThrow(/valid JSON/);
  });
});

describe("writeDesign", () => {
  test("writes the applause design back as compact as it was authored", () => {
    const written = JSON.parse(writeDesign(readDesign(evening))) as typeof evening;
    expect(written).toEqual(evening);
  });

  test("round-trips every registry design: reading the written document gives the same society", () => {
    const designs = registryDesigns();
    expect(designs.length).toBeGreaterThan(10);
    for (const [name, doc] of designs) {
      const society = readDesign(doc), again = readDesign(writeDesign(society));
      expect(sameJson(again, society), name).toBe(true);
    }
  });

  test("leaves expanded designs readable as they were: a full design reads to itself", () => {
    for (const [name, doc] of registryDesigns()) {
      const society = (doc as { society: unknown }).society;
      expect(sameJson(readSociety(society), validateSociety(structuredClone(society))), name).toBe(true);
    }
  });
});

// The v1 table is frozen: a blueprint may change later, the defaults of saved compact designs never do. Each entry must
// still name a layout and a skin the editor knows.
test("the frozen layout worlds name known layouts and skins", () => {
  for (const [layout, world] of Object.entries(V1_LAYOUT_WORLDS)) {
    expect(knownLayout(layout), layout).toBe(true);
    expect(rendererRegistry.get(world.skin), world.skin).toBeDefined();
  }
});

test("a household needs no map symbol: the defaults add none, the map draws a house, and the input refuses an unknown one", () => {
  const society = readDesign(JSON.stringify(evening));
  const home = society.teams.find((t) => t.id === "home-mara-julian");
  expect(home?.mapSymbol).toBeUndefined();
  expect(home && landmarkKind(society, home)).toBe("house");
  expect(Object.values(V1_DEFAULTS.team)).not.toContain("home");
  const withSymbol = (mapSymbol: string) => ({ ...evening, society: { ...evening.society, teams: [{ ...evening.society.teams[0], mapSymbol }] } });
  expect(designInputSchema.safeParse(withSymbol("home")).success).toBe(false);
  for (const symbol of Object.keys(mapSymbols)) expect(designInputSchema.safeParse(withSymbol(symbol)).success).toBe(true);
});
