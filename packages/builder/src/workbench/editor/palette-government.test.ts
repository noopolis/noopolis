import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { blankProject } from "../../simulation/catalog/index.ts";
import { paletteSections, paletteTabs } from "./palette-sections.ts";

// What a search finds, the way the Add panel matches it: every entry whose words hold the typed text.
function found(query: string): string[] {
  const project = blankProject("New city");
  return paletteSections({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] }, project, project.id).flatMap(([, items]) => items)
    .filter((item) => item.match.includes(query)).map((item) => item.name);
}

test("searching rule, law, mayor, council, curfew or town hall finds Government and rules in the Add panel", () => {
  for (const query of ["rule", "law", "government", "mayor", "council", "curfew", "town hall", "closing"])
    assert.ok(found(query).some((name) => ["Government and rules", "Mayor and council", "Quiet hours", "Closing time"].includes(name)), query);
  assert.ok(paletteTabs.some((tab) => tab.name === "Rules" && tab.sections.includes("Government and rules")));
});
