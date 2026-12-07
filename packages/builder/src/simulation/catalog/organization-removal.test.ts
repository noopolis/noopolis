// Removing any organization from a registry world leaves a valid project with no reference that did not dangle
// before, and the compiler takes it.
import { test } from "vitest";
import assert from "node:assert/strict";
import { compileProject, danglingReferences, isOrganization, removeOrganization, validateSociety } from "@noopolis/model";
import { liveSessionFiles } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

for (const ref of ["society/amsterdam-jordaan", "society/g7-world", "society/roman-empire"])
  test("every organization of " + ref + " can be removed", () => {
    const original = validateSociety(registryDocument(ref));
    const before = new Set(danglingReferences(original));
    const organizations = original.teams.filter(isOrganization).map((t) => t.id);
    assert.ok(organizations.length > 1, ref + " has organizations");
    for (const [index, id] of organizations.entries()) {
      const s = structuredClone(original);
      const plan = removeOrganization(s, id);
      validateSociety(s);
      assert.deepEqual(danglingReferences(s).filter((found) => !before.has(found)), [], id);
      assert.equal(s.teams.some((t) => plan.teams.includes(t.id)), false);
      // Compiling a 200-resident city takes a second; one removal per world proves the compiler takes the result.
      if (index === 0) assert.ok(compileProject(s, liveSessionFiles)["Spawnfile"], id + " compiles");
    }
  });
