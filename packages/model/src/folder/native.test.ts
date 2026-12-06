import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { demo } from "../project/model.ts";
import { readSource } from "./import.ts";
import { nativeWorldFiles } from "./native.ts";

test("nativeWorldFiles accepts Simfile 0.1 and 0.2 for root, board and preview worlds", async () => {
  for (const version of ["0.1", "0.2"] as const) {
    const society = demo();
    const unmapped = new Set<string>();
    const files: Record<string, string> = {
      Simfile: `simfile_version: "${version}"\nname: ward\nspawnfile: ./Spawnfile\nclock:\n  seed: ward\n  tick: 1s\n`,
      "board/Simfile": [
        `simfile_version: "${version}"`,
        "name: board",
        "spawnfile: ../Spawnfile",
        "clock:",
        "  seed: board",
        "  tick: 1s",
        "world:",
        "  id: district",
        ...(version === "0.2"
          ? ["actors:", "  ada:", "    policy: agent", "    entity: entity:ada", "    senses: [sense:board]"]
          : ["  grants:", "    ada:", "      entity: entity:ada", "      senses: [sense:board]"]),
        "",
      ].join("\n"),
      "preview/Simfile": `simfile_version: "${version}"\nname: ward\nspawnfile: '../Spawnfile' # keep comment\nclock:\n  seed: ward\n  tick: 1s\n`,
      "live-session.json": JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 10, startMinute: 420 }),
    };
    await nativeWorldFiles(society, async (rel) => files[rel], unmapped);
    assert.deepEqual([...unmapped], []);
    assert.equal(society.worldFiles?.["board/Simfile"], files["board/Simfile"]);
    assert.equal(
      society.worldFiles?.Simfile,
      `simfile_version: "${version}"\nname: ward\nspawnfile: './Spawnfile' # keep comment\nclock:\n  seed: ward\n  tick: 1s\n`,
    );
  }
});

test("nativeWorldFiles rejects unsupported Simfile versions and sidecars", async () => {
  const society = demo();
  const unmapped = new Set<string>();
  await nativeWorldFiles(
    society,
    async (rel) => (rel === "Simfile" ? 'simfile_version: "0.3"\nname: next\nclock: { seed: s, tick: 1s }\n' : undefined),
    unmapped,
  );
  assert.equal(society.worldFiles, undefined);
  assert.deepEqual([...unmapped], ["Simfile references additional source in the original folder."]);

  const badPreview = demo();
  await assert.rejects(
    nativeWorldFiles(
      badPreview,
      async (rel) => {
        if (rel === "live-session.json") return JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 5, startMinute: 0 });
        if (rel === "preview/Simfile") return 'simfile_version: "0.3"\nspawnfile: ../Spawnfile\nclock: { seed: s, tick: 1s }\n';
        return undefined;
      },
      new Set(),
    ),
    /Invalid preview world link/,
  );
});

test("readSource opens a standalone Simfile 0.2 folder", async (t: TestContext) => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-simfile02-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  await mkdir(folder, { recursive: true });
  const simfile = 'simfile_version: "0.2"\nname: canal-plaza\nclock:\n  seed: plaza\n  tick: 1s\n';
  await writeFile(path.join(folder, "Simfile"), simfile);
  const opened = await readSource(folder, () => ({}));
  assert.equal(opened.society?.name, "canal-plaza");
  assert.equal(opened.society?.worldFiles?.Simfile, simfile);
});
