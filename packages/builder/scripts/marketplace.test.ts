import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadOrganizations, organizationExamples } from "./marketplace.js";
import { designFiles } from "../src/export/index.js";
import { readSource } from "../src/folder/index.js";
import { captureTemplate, blankProject, projectFromTemplate } from "../src/presets/index.js";
import { FORMAT, teamFields, focusSkin, sceneKind } from "../src/core/index.js";
import { parse } from "yaml";
import { libraryGroups } from "../src/library/index.js";
import type { TestContext } from "vitest";

// The builder model is plain JS; these are the fields the tests read and write.
interface Team { id: string; parentId?: string | null; groupType?: string; leadId?: string | null; [field: string]: unknown }
interface Person { id: string; instructions?: string; [field: string]: unknown }
interface Society { name: string; projectType?: string; rootGroupId: string; teams: Team[]; people: Person[] }
interface Example { slug: string; design: Society }
const loaded = async (base: string): Promise<Example[]> => loadOrganizations(base);
// Typed views of the plain JS builder functions these tests call.
const view = <T>(value: unknown): T => value as T;
const blank = view<(name: string, kind: string, skin?: string) => Society>(blankProject);
const team = view<(id: string, name: string, parentId?: string | null) => Team>(teamFields);
const capture = view<(society: Society, node?: Team) => unknown>(captureTemplate);

const designDocument = (society: Society) => JSON.stringify({ format: FORMAT, society });

async function checkout(t: TestContext) {
  const base = await mkdtemp(path.join(os.tmpdir(), "noopolis-market-test-"));
  t.onTestFinished(() => rm(base, { recursive: true, force: true }));
  return { base, entry: async (slug: string) => {
    const folder = path.join(base, "org-" + slug, "source");
    await mkdir(folder, { recursive: true });
    return folder;
  } };
}
test("folder-only contributions compile in stable order, from native Spawnfile and editor exports", async (t) => {
  const { base, entry } = await checkout(t);
  const folder = await entry("radio");
  await writeFile(
    path.join(folder, "Spawnfile"),
    'spawnfile_version: "0.1"\nkind: team\nname: radio\nmode: hierarchical\nlead: coil\nmembers:\n  - id: coil\n    runtime: openclaw\n    workspace:\n      docs:\n        system: ./COIL.md\n',
  );
  await writeFile(path.join(folder, "COIL.md"), "Check the signal log.");
  const small = blank("Evening desk", "organization", "summit");
  small.teams.push({
    ...team("home", "Home", small.rootGroupId),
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
  const other = await entry("evening-desk");
  await writeFile(path.join(other, "noopolis.json"), designDocument(small));
  const compiled = await loaded(base);
  assert.deepEqual(
    compiled.map((e) => e.slug),
    ["evening-desk", "radio"],
  );
  assert.deepEqual(await loaded(base), compiled);
  const [first, radio] = compiled.map((e) => e.design);
  assert.ok(first && radio);
  assert.equal(radio.projectType, "organization");
  assert.equal(radio.teams[0]?.leadId, radio.people[0]?.id);
  assert.equal(radio.people[0]?.instructions, "Check the signal log.");
  const project = projectFromTemplate(capture(first, first.teams[0]));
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
  assert.equal((reopened.teams as Team[]).find((t) => t.id === "home")?.groupType, "Household");
});
test("bad entries fail the build with their folder name", async (t) => {
  const { base, entry } = await checkout(t);
  const broken = await entry("broken");
  await assert.rejects(loadOrganizations(base), /registry\/org-broken.*Spawnfile/);
  await writeFile(path.join(broken, "noopolis.json"), designDocument(blank("Town", "society")));
  await assert.rejects(loadOrganizations(base), /registry\/org-broken.*organization project/);
  await rm(path.dirname(broken), { recursive: true });
  await symlink(base, path.join(base, "org-borrowed"));
  await assert.rejects(loadOrganizations(base), /registry\/org-borrowed/);
});

test("Organizations lists the compiled submissions and My projects keeps browser copies separate", () => {
  const own = blank("Private desk", "organization");
  const data = { societies: [own], favourites: [], libraries: [], savedAgents: [] };
  const groups = libraryGroups(data, "official");
  assert.deepEqual(
    (groups.organizations as { marketplaceSlug?: string }[]).map((p) => p.marketplaceSlug),
    (organizationExamples as Example[]).map((p) => p.slug),
  );
  assert.deepEqual(libraryGroups(data, "personal").organizations, []);
  assert.equal(data.societies[0]?.name, "Private desk");
});
