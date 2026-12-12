import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { blueprintRules } from "../world/blueprints.ts";
import { V1_LAYOUT_WORLDS, expandSociety, sameJson } from "./design-defaults.ts";
import { designJsonSchema } from "./design-input.ts";
import { readDesign, readDesignDocument, readSociety, writeDesign } from "./design-io.ts";
import { FORMAT } from "./model-schema.ts";
import { validateSociety } from "./validation.ts";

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

test("the frozen layout worlds still name what the blueprints name today", () => {
  for (const rule of blueprintRules) expect(V1_LAYOUT_WORLDS[rule.layout], rule.id).toEqual({ skin: rule.skin, ...(rule.behavior ? { behavior: rule.behavior } : {}) });
});

test("the published JSON Schema matches the input definitions", () => {
  const published = JSON.parse(readFileSync(new URL("../../../../schemas/noopolis.design.v1.schema.json", import.meta.url), "utf8")) as unknown;
  expect(published).toEqual(designJsonSchema());
});
