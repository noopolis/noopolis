import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadOrganizations, organizationExamples } from "./marketplace.js";
import { designFiles } from "../src/io.js";
import { readSource } from "../server/import.js";
import { captureTemplate } from "../src/templates.js";
import { blankProject, projectFromTemplate } from "../src/projects.js";
import { FORMAT, teamFields } from "../src/model.js";
import { focusSkin, sceneKind } from "../src/scene-kind.js";
import { parse } from "yaml";
import { libraryGroups } from "../src/library-items.js";

const designDocument = (society) => JSON.stringify({ format: FORMAT, society });

async function checkout(t) {
  const base = await mkdtemp(path.join(os.tmpdir(), "noopolis-market-test-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const directory = path.join(base, "marketplace", "organizations");
  await mkdir(directory, { recursive: true });
  return { base, directory };
}
test("folder-only contributions compile in stable order, from native Spawnfile and editor exports", async (t) => {
  const { base, directory } = await checkout(t);
  const folder = path.join(directory, "radio");
  await mkdir(folder);
  await writeFile(
    path.join(folder, "Spawnfile"),
    'spawnfile_version: "0.1"\nkind: team\nname: radio\nmode: hierarchical\nlead: coil\nmembers:\n  - id: coil\n    runtime: openclaw\n    workspace:\n      docs:\n        system: ./COIL.md\n',
  );
  await writeFile(path.join(folder, "COIL.md"), "Check the signal log.");
  const small = blankProject("Evening desk", "organization", "summit");
  small.teams.push({
    ...teamFields("home", "Home", small.rootGroupId),
    groupType: "Household",
    sceneRenderer: "city",
  });
  small.people.push({
    id: "prism",
    name: "Prism",
    teamIds: ["home"],
    role: "Observer",
    story: "",
    goal: "",
    instructions: "Keep a field log.",
    tools: [],
  });
  const other = path.join(directory, "evening-desk");
  await mkdir(other);
  await writeFile(path.join(other, "noopolis.json"), designDocument(small));
  const compiled = await loadOrganizations(base);
  assert.deepEqual(
    compiled.map((e) => e.slug),
    ["evening-desk", "radio"],
  );
  assert.deepEqual(await loadOrganizations(base), compiled);
  const [, radio] = compiled.map((e) => e.design);
  assert.equal(radio.projectType, "organization");
  assert.equal(radio.teams[0].leadId, radio.people[0].id);
  assert.equal(radio.people[0].instructions, "Check the signal log.");
  const project = projectFromTemplate(captureTemplate(compiled[0].design, compiled[0].design.teams[0]));
  const output = path.join(base, "export");
  await mkdir(output);
  for (const [name, contents] of Object.entries(designFiles(project))) {
    const file = path.join(output, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, contents);
    if (name.endsWith("Spawnfile")) {
      const manifest = parse(contents);
      assert.ok(!("groupType" in manifest) && !("sceneRenderer" in manifest));
    }
  }
  const reopened = (await readSource(output)).society;
  assert.equal(sceneKind(reopened), "summit");
  assert.equal(focusSkin(reopened, "home"), "city");
  assert.equal(reopened.teams.find((t) => t.id === "home").groupType, "Household");
});
test("bad entries fail the build with their folder name", async (t) => {
  const { base, directory } = await checkout(t);
  const entry = path.join(directory, "broken");
  await mkdir(entry);
  await assert.rejects(loadOrganizations(base), /organizations\/broken.*Spawnfile/);
  await writeFile(path.join(entry, "noopolis.json"), designDocument(blankProject("Town", "society")));
  await assert.rejects(loadOrganizations(base), /organizations\/broken.*organization project/);
  await rm(entry, { recursive: true });
  await symlink(base, path.join(directory, "borrowed"));
  await assert.rejects(loadOrganizations(base), /organizations\/borrowed/);
});

test("Organizations lists the compiled submissions and My projects keeps browser copies separate", () => {
  const own = blankProject("Private desk", "organization");
  const data = { societies: [own], favourites: [], libraries: [], savedAgents: [] };
  const groups = libraryGroups(data, "official");
  assert.deepEqual(
    groups.organizations.map((p) => p.marketplaceSlug),
    organizationExamples.map((p) => p.slug),
  );
  assert.deepEqual(libraryGroups(data, "personal").organizations, []);
  assert.equal(data.societies[0].name, "Private desk");
});
