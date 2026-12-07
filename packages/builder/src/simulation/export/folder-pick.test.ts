import assert from "node:assert/strict";
import { test } from "vitest";
import { demo, FORMAT } from "@noopolis/model";
import { openDesignFolder } from "./folder-pick.ts";

function fakeFolderFile(relativePath: string, content: string): File {
  const name = relativePath.split("/").pop() ?? relativePath;
  const file = new File([content], name, { type: "application/json" });
  Object.defineProperty(file, "webkitRelativePath", { value: relativePath });
  return file;
}

test("openDesignFolder loads noopolis.json from a chosen browser folder", async () => {
  const society = demo();
  const payload = JSON.stringify({ format: FORMAT, society });
  const opened = await openDesignFolder([
    fakeFolderFile("my-sim/README.md", "# My Sim"),
    fakeFolderFile("my-sim/noopolis.json", payload),
  ]);
  assert.equal(opened.id, society.id);
  assert.equal(opened.name, society.name);
});

test("openDesignFolder explains CLI usage when a folder has Spawnfiles without noopolis.json", async () => {
  await assert.rejects(
    () => openDesignFolder([fakeFolderFile("native-sim/Spawnfile", "agent a {}")]),
    /npx noopolis \.\/native-sim/,
  );
});

test("openDesignFolder rejects an unrelated folder", async () => {
  await assert.rejects(
    () => openDesignFolder([fakeFolderFile("empty/notes.txt", "hello")]),
    /noopolis\.json/,
  );
});
