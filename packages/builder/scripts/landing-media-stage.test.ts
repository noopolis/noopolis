import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "vitest";
import {
  commitStagedShotMedia,
  parseCaptureCliArgs,
  parseCheckCliArgs,
  SHOT_MEDIA_EXTENSIONS,
  stageShotOutputDir,
} from "./landing-media-stage.ts";

const defaults = {
  outDir: "/tmp/out",
  scratchDir: "/tmp/scratch",
  port: 55961,
};

test("parseCaptureCliArgs supports list, validate, dry-run, preview, check and repeatable shots", () => {
  const list = parseCaptureCliArgs(["--list", "--json", "--shot=paris-eiffel,rome-forum"], defaults);
  assert.equal(list.mode, "list");
  assert.equal(list.json, true);
  assert.deepEqual(list.shotIds, ["paris-eiffel", "rome-forum"]);

  const dry = parseCaptureCliArgs(["--dry-run", "--check", "--shot", "amsterdam-canals", "--shot=tokyo-marunouchi"], defaults);
  assert.equal(dry.mode, "dry-run");
  assert.equal(dry.check, true);
  assert.deepEqual(dry.shotIds, ["amsterdam-canals", "tokyo-marunouchi"]);

  const preview = parseCaptureCliArgs(["--preview", "--shot=paris-eiffel"], defaults);
  assert.equal(preview.mode, "preview");

  const scout = parseCaptureCliArgs(["--scout"], defaults);
  assert.equal(scout.mode, "preview");

  assert.throws(() => parseCaptureCliArgs(["--shot="], defaults), /Empty --shot/);
  assert.throws(() => parseCaptureCliArgs(["--port=80"], defaults), /port above 1023/);
  assert.throws(() => parseCaptureCliArgs(["--unknown-flag"], defaults), /Unknown option/);
});

test("parseCheckCliArgs parses media, scratch and shot filters and rejects unknown flags", () => {
  const parsed = parseCheckCliArgs(["--shot=paris-eiffel", "--media=/tmp/m", "--scratch=/tmp/s"], {
    mediaDir: "/tmp/default-media",
    scratchDir: "/tmp/default-scratch",
  });
  assert.equal(parsed.help, false);
  assert.deepEqual(parsed.shotIds, ["paris-eiffel"]);
  assert.equal(parsed.mediaDir, path.resolve("/tmp/m"));
  assert.equal(parsed.scratchDir, path.resolve("/tmp/s"));

  assert.throws(
    () => parseCheckCliArgs(["--bogus"], { mediaDir: "/tmp/m", scratchDir: "/tmp/s" }),
    /Unknown option/,
  );
});

test("commitStagedShotMedia keeps existing production footage untouched when staging is incomplete", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "noopolis-landing-stage-"));
  t.onTestFinished(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const outDir = path.join(root, "public");
  const scratchDir = path.join(root, "scratch");
  const shotId = "paris-eiffel";
  const stagingDir = await stageShotOutputDir(scratchDir, shotId);

  // Seed existing production footage.
  await writeFile(path.join(stagingDir, `${shotId}.avif`), "new-avif");
  await writeFile(path.join(stagingDir, `${shotId}.webp`), "new-webp");
  await writeFile(path.join(stagingDir, `${shotId}.webm`), "new-webm");
  await writeFile(path.join(stagingDir, `${shotId}.mp4`), "new-mp4");
  await commitStagedShotMedia(stagingDir, outDir, shotId);

  // Overwrite production files with known sentinel content.
  for (const ext of SHOT_MEDIA_EXTENSIONS) {
    await writeFile(path.join(outDir, `${shotId}.${ext}`), `prod-${ext}`);
  }

  // Incomplete staging (missing mp4) must fail and leave every production file untouched.
  const brokenStage = await stageShotOutputDir(scratchDir, shotId);
  await writeFile(path.join(brokenStage, `${shotId}.avif`), "broken-avif");
  await writeFile(path.join(brokenStage, `${shotId}.webp`), "broken-webp");
  await writeFile(path.join(brokenStage, `${shotId}.webm`), "broken-webm");

  await assert.rejects(
    () => commitStagedShotMedia(brokenStage, outDir, shotId),
    /Staged media file is missing or empty: paris-eiffel\.mp4/,
  );

  for (const ext of SHOT_MEDIA_EXTENSIONS) {
    const body = await readFile(path.join(outDir, `${shotId}.${ext}`), "utf8");
    assert.equal(body, `prod-${ext}`);
  }
  assert.equal((await readdir(outDir)).length, SHOT_MEDIA_EXTENSIONS.length);

  // Complete staging atomically replaces all four files and leaves no temp files behind.
  await writeFile(path.join(brokenStage, `${shotId}.mp4`), "fresh-mp4");
  await commitStagedShotMedia(brokenStage, outDir, shotId);

  assert.equal(await readFile(path.join(outDir, `${shotId}.avif`), "utf8"), "broken-avif");
  assert.equal(await readFile(path.join(outDir, `${shotId}.mp4`), "utf8"), "fresh-mp4");
  assert.equal((await readdir(outDir)).length, SHOT_MEDIA_EXTENSIONS.length);
});
