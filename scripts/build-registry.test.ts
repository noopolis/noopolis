import { test } from "vitest";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import {
  chosenSkin, entryFolder, entryRef, kindFolders, parseEntryRef, registryKinds, registrySkinCatalog, sceneKind, validateSociety,
} from "@noopolis/model";
import { readRegistryEntries } from "@noopolis/model/folder";
import { registryDocument } from "@noopolis/builder/presets";
import { registryDrift, registryJson, registryRoot } from "./build-registry.ts";

const entries = await readRegistryEntries(registryRoot);

test("registry.json lists every entry folder as its manifest says", async () => {
  assert.equal(await registryDrift(), false, "Run pnpm registry.");
  const listed = (JSON.parse(await registryJson()) as { entries: { kind: string; slug: string }[] }).entries;
  for (const kind of registryKinds)
    for (const slug of await readdir(path.join(registryRoot, kindFolders[kind])))
      assert.ok(listed.some((e) => e.kind === kind && e.slug === slug), kind + "/" + slug);
  assert.deepEqual(new Set(entries.map((e) => e.kind)), new Set(registryKinds));
});

test("the registry is one package and each folder holds only its manifest and data", async () => {
  const top = (await readdir(registryRoot)).sort();
  assert.deepEqual(top, ["AGENTS.md", "CLAUDE.md", ...Object.values(kindFolders), "package.json", "registry.json"].sort());
  for (const entry of entries) {
    const world = "world" in entry ? entry.world : undefined;
    const expected = ["entry.json", ...(world && "file" in world ? ["project.json"] : []),
      ...(entry.kind === "organization" && entry.source ? ["source"] : [])];
    assert.deepEqual((await readdir(path.join(registryRoot, entryFolder(entry)))).sort(), expected.sort(), entryRef(entry));
  }
});

test("every entry creates a valid project drawn in the skin it names and run by the behavior it names", () => {
  for (const entry of entries) {
    if (entry.kind === "behavior") continue;
    const ref = entryRef(entry);
    const project = validateSociety(registryDocument(ref));
    assert.equal(project.id, entry.kind + "-" + entry.slug, ref);
    const skin = entry.kind === "skin" ? entry.slug : parseEntryRef(entry.skin).slug;
    assert.equal(sceneKind(project), skin, ref);
    assert.equal(chosenSkin(project), skin, ref + " names its skin instead of relying on detection");
    const named = entry.kind === "skin" ? entries.find((e) => entryRef(e) === entry.preview) : entry;
    assert.equal(project.behavior, named && "behavior" in named ? named.behavior : undefined, ref);
  }
});

test("skin entries join the model's skin rules in registry order", async () => {
  const catalog = registrySkinCatalog(JSON.parse(await registryJson()));
  assert.deepEqual(catalog.all.map((skin) => skin.id), ["mind", "summit", "city", "metropolis", "roman-empire", "building", "hierarchy"]);
  assert.equal(catalog.get("roman-empire")?.vocabulary.car, "cart");
  assert.equal(catalog.get("city")?.transport.bus?.name, "Bus");
});
