import { test } from "vitest";
import assert from "node:assert/strict";
import { registryDrift } from "./build-registry.ts";
import { registryEntries, registryFiles } from "./registry-packages.ts";

test("the checked-in registry matches the builder Library", async () => {
  assert.deepEqual(await registryDrift(), []);
});

test("generation is reproducible and every package is publishable", () => {
  const files = registryFiles();
  assert.deepEqual([...registryFiles()], [...files]);
  const entries = registryEntries();
  assert.deepEqual(new Set(entries.map((e) => e.kind)), new Set(["society", "organization", "team", "skin"]));
  for (const e of entries) {
    const pkg = JSON.parse(files.get(e.dir + "/package.json") ?? "null") as { name: string; version: string; files: string[]; private?: boolean };
    assert.match(pkg.name, /^@noopolis\/(society|org|team|skin)-[a-z0-9-]+$/);
    assert.equal(pkg.version, "0.1.0");
    assert.deepEqual(pkg.files, ["noopolis.json"]);
    assert.equal(pkg.private, undefined);
  }
  for (const name of ["@noopolis/society-canal-ward", "@noopolis/org-local-newsroom", "@noopolis/skin-roman-empire"])
    assert.ok(entries.some((e) => e.package === name), name);
});
