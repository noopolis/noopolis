import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import { pompeiiSociety } from "../../simulation/cities/index.ts";
import { buildWorldDirectory, filterWorldDirectory, recentWorldDirectory, recordRecentDirectory } from "./world-tools.ts";

describe("world-tools directory search", () => {
  const project: Society = {
    ...emptySociety("demo", "Amsterdam"),
    rootGroupId: "root",
    teams: [
      { id: "root", name: "Amsterdam", groupType: "Society", parentId: null, color: "blue", description: "", mode: "flat", dynamics: "" },
      { id: "home-1", name: "De Vries household", groupType: "Household", parentId: "root", color: "green", description: "", mode: "flat", dynamics: "" },
      { id: "bank-1", name: "Herengracht Guild Bank", groupType: "Bank", parentId: "root", color: "gold", description: "", mode: "flat", dynamics: "" },
    ],
    people: [
      { id: "p-1", name: "Anneke de Vries", role: "Nurse", teamIds: ["home-1"], story: "", goal: "", instructions: "", tools: [] },
      { id: "p-2", name: "Pieter Bakker", role: "Host", teamIds: ["bank-1"], story: "", goal: "", instructions: "", tools: [] },
    ],
  };

  test("lists people and non-root places with concise subtitles", () => {
    const entries = buildWorldDirectory(project);
    assert.equal(entries.length, 4);
    assert.deepEqual(
      entries.map((entry) => [entry.kind, entry.name]),
      [
        ["person", "Anneke de Vries"],
        ["person", "Pieter Bakker"],
        ["place", "De Vries household"],
        ["place", "Herengracht Guild Bank"],
      ],
    );
    assert.equal(entries[0]?.action, "follow-agent");
    assert.equal(entries[2]?.action, "visit-place");
  });

  test("filters by people, places, and search query", () => {
    const entries = buildWorldDirectory(project);
    assert.equal(filterWorldDirectory(entries, "people", "").length, 2);
    assert.equal(filterWorldDirectory(entries, "places", "").length, 2);
    const vries = filterWorldDirectory(entries, "all", "vries");
    assert.deepEqual(vries.map((entry) => entry.name), ["Anneke de Vries", "De Vries household"]);
    const nurse = filterWorldDirectory(entries, "people", "nurse");
    assert.deepEqual(nurse.map((entry) => entry.name), ["Anneke de Vries"]);
  });

  test("handles empty and populated recent history by category", () => {
    const entries = buildWorldDirectory(project);
    assert.deepEqual(recentWorldDirectory(entries, [], "all"), []);

    let recent = recordRecentDirectory("demo", "p-1", []);
    recent = recordRecentDirectory("demo", "bank-1", recent);
    recent = recordRecentDirectory("demo", "p-1", recent);
    assert.deepEqual(recent, ["p-1", "bank-1"]);

    assert.deepEqual(recentWorldDirectory(entries, recent, "all").map((entry) => entry.id), ["p-1", "bank-1"]);
    assert.deepEqual(recentWorldDirectory(entries, recent, "people").map((entry) => entry.id), ["p-1"]);
    assert.deepEqual(recentWorldDirectory(entries, recent, "places").map((entry) => entry.id), ["bank-1"]);
  });

  test("includes discoverable conjectural Sarno River Port in Pompeii Find without adding fake teams", () => {
    const pompeii = pompeiiSociety();
    const entries = buildWorldDirectory(pompeii);
    const port = entries.find((entry) => entry.id === "pompeii-sarno-port-bottaro");
    assert.ok(port, "Sarno River Port is present in Pompeii directory");
    assert.equal(port.kind, "place");
    assert.equal(port.action, "visit-place");
    assert.equal(port.team, undefined, "port is not a fake inhabited team");
    assert.equal(pompeii.teams.some((team) => team.id === port.id || /sarno|bottaro/i.test(team.name)), false, "no fake port team in pompeiiSociety");
    assert.match(port.detail, /conjectural/i);
    assert.match(port.detail, /reconstruction/i);
    assert.ok(filterWorldDirectory(entries, "places", "").some((e) => e.id === port.id), "visible in Places without typing");
    for (const q of ["port", "sarno", "bottaro", "quay", "ships", "conjectural"]) {
      assert.ok(filterWorldDirectory(entries, "all", q).some((e) => e.id === port.id), `query "${q}" finds Sarno port`);
    }
    assert.equal(buildWorldDirectory(project).some((e) => e.id === "pompeii-sarno-port-bottaro"), false, "not added to non-Pompeii cities");
  });
});
