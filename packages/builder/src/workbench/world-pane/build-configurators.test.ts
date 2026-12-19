import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import { buildCategories, countBuild } from "./build-configurators.ts";

const team = (id: string, groupType: string, buildingUse?: string): Society["teams"][number] => ({
  id, name: id, groupType, parentId: "root", color: "blue", description: "", mode: "flat", dynamics: "",
  ...(buildingUse ? { buildingUse } : {}),
});

describe("V33 Build configurators", () => {
  const project: Society = {
    ...emptySociety("demo", "Amsterdam"),
    rootGroupId: "root",
    teams: [
      { ...team("root", "Society"), parentId: null },
      team("home-1", "Household"),
      team("home-2", "Household"),
      team("office-1", "Organization", "office"),
      team("cafe-1", "Organization", "cafe"),
      team("hall-1", "Organization", "city-hall"),
    ],
    people: [{ id: "p-1", name: "Anneke de Vries", role: "Nurse", teamIds: ["home-1"], story: "", goal: "", instructions: "", tools: [] }],
  };

  test("counts homes, workplaces, shops and civic places apart, skipping the root", () => {
    assert.deepEqual(countBuild(project), { people: 1, homes: 2, offices: 1, shops: 1, civic: 1, rules: 0 });
  });

  test("lists six categories with live summaries in the V33 order", () => {
    const categories = buildCategories(project, { houses: true, transit: true });
    assert.deepEqual(categories.map((c) => c.id), ["office", "home", "shop", "person", "government", "systems"]);
    assert.deepEqual(categories.map((c) => c.summary), ["1 workplace", "2 homes", "1 shop", "1 resident", "1 hall", "Transit and services"]);
    assert.deepEqual(categories.map((c) => c.hint), ["Sites & teams", "Living space", "Storefront", "New resident", "Add features", "City services"]);
  });

  test("Home, Shop and Person start their V33 step flows; street worlds open systems in the world builder", () => {
    const street = Object.fromEntries(buildCategories(project, { houses: true, transit: true }).map((c) => [c.id, c]));
    assert.deepEqual([street["home"]?.action, street["home"]?.actionId, street["home"]?.target], ["new-team", project.id, "build/home"]);
    assert.deepEqual([street["shop"]?.action, street["shop"]?.actionId, street["shop"]?.target], ["new-team", project.id, "build/shop"]);
    assert.deepEqual([street["person"]?.action, street["person"]?.actionId], ["new-person", project.id]);
    assert.deepEqual([street["systems"]?.action, street["systems"]?.tab], ["world-mode", "transit"]);
    assert.equal(street["government"]?.action, "government");
    const office = Object.fromEntries(buildCategories(project, { houses: false, transit: false }).map((c) => [c.id, c]));
    assert.deepEqual([office["systems"]?.action, office["systems"]?.tab], ["shelf", "simulation"]);
  });

  test("an empty world says it has no government yet", () => {
    const empty = { ...emptySociety("e", "Empty") };
    const government = buildCategories(empty, { houses: false, transit: false }).find((c) => c.id === "government");
    assert.equal(government?.summary, "No government yet");
  });
});
