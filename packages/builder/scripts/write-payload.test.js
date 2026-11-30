import assert from "node:assert/strict";
import { mkdtemp, open, readFile, readdir, rm, stat, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { pathToFileURL } from "node:url";
import { writePayload } from "./write-payload.js";

test("a rebuild leaves unchanged files alone and existing readers see a complete previous payload", async t => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-build-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const file = pathToFileURL(path.join(folder, "engine.json"));
  const old = JSON.stringify({ release: 1 }), next = JSON.stringify({ release: 2 });
  await writePayload(file, old);
  await utimes(file, 100, 100);
  await writePayload(file, old);
  assert.equal((await stat(file)).mtimeMs, 100000);
  const reader = await open(file, "r");
  try {
    await Promise.all([writePayload(file, next), writePayload(file, next)]);
    assert.equal(await reader.readFile("utf8"), old);
    assert.equal(await readFile(file, "utf8"), next);
    assert.deepEqual(await readdir(folder), ["engine.json"]);
  } finally {
    await reader.close();
  }
});
