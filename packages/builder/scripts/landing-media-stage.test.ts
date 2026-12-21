import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  commitStagedCaptureBatch,
  commitStagedMediaBatch,
  commitStagedShotMedia,
  parseCaptureCliArgs,
  parseCheckCliArgs,
  SHOT_MEDIA_EXTENSIONS,
  stageShotOutputDir,
} from "./landing-media-stage.ts";

const exec = promisify(execFile);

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

  const preview = parseCaptureCliArgs(["--preview", "--examples", "--shot=berlin-friedrichstrasse-dusk-rain"], defaults);
  assert.equal(preview.mode, "preview");
  assert.equal(preview.includeExamples, true);

  const scout = parseCaptureCliArgs(["--scout"], defaults);
  assert.equal(scout.mode, "preview");
  assert.equal(scout.includeExamples, false);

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
  assert.equal(parsed.includeExamples, false);
  assert.deepEqual(parsed.shotIds, ["paris-eiffel"]);
  assert.equal(parsed.mediaDir, path.resolve("/tmp/m"));
  assert.equal(parsed.scratchDir, path.resolve("/tmp/s"));

  const withExamples = parseCheckCliArgs(["--examples", "--shot=berlin-friedrichstrasse-dusk-rain"], {
    mediaDir: "/tmp/default-media",
    scratchDir: "/tmp/default-scratch",
  });
  assert.equal(withExamples.includeExamples, true);
  assert.deepEqual(withExamples.shotIds, ["berlin-friedrichstrasse-dusk-rain"]);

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

async function lockFileImmutable(filePath: string): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  try {
    await exec("chflags", ["uchg", filePath]);
    return true;
  } catch {
    return false;
  }
}

async function unlockFileImmutable(filePath: string): Promise<void> {
  if (process.platform !== "darwin") return;
  await exec("chflags", ["nouchg", filePath]).catch(() => {});
}

test("commitStagedShotMedia rolls back all four originals byte-identical when destination mp4 is locked", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "noopolis-landing-rollback-"));
  const outDir = path.join(root, "public");
  const scratchDir = path.join(root, "scratch");
  const shotId = "paris-eiffel";
  const mp4Path = path.join(outDir, `${shotId}.mp4`);
  t.onTestFinished(async () => {
    await unlockFileImmutable(mp4Path);
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(outDir, { recursive: true });
  for (const ext of SHOT_MEDIA_EXTENSIONS) {
    await writeFile(path.join(outDir, `${shotId}.${ext}`), `orig-${ext}`);
  }
  // Unrelated file in outDir must never be touched by rollback cleanup.
  await writeFile(path.join(outDir, "unrelated-keep.txt"), "keep-me");

  const locked = await lockFileImmutable(mp4Path);
  if (!locked) return;

  const staged = await stageShotOutputDir(scratchDir, shotId);
  for (const ext of SHOT_MEDIA_EXTENSIONS) {
    await writeFile(path.join(staged, `${shotId}.${ext}`), `new-${ext}`);
  }

  await assert.rejects(() => commitStagedShotMedia(staged, outDir, shotId), /EPERM/);

  for (const ext of SHOT_MEDIA_EXTENSIONS) {
    assert.equal(await readFile(path.join(outDir, `${shotId}.${ext}`), "utf8"), `orig-${ext}`);
  }
  assert.equal(await readFile(path.join(outDir, "unrelated-keep.txt"), "utf8"), "keep-me");
  assert.deepEqual(
    (await readdir(outDir)).sort(),
    ["paris-eiffel.avif", "paris-eiffel.mp4", "paris-eiffel.webm", "paris-eiffel.webp", "unrelated-keep.txt"],
  );
});

test("commitStagedMediaBatch rolls back all shots on failure, guards concurrent writers and rejects overlapping paths", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "noopolis-landing-batch-"));
  const outDir = path.join(root, "public");
  const scratchDir = path.join(root, "scratch");
  const lockedMp4 = path.join(outDir, "paris-eiffel.mp4");
  t.onTestFinished(async () => {
    await unlockFileImmutable(lockedMp4);
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(outDir, { recursive: true });
  for (const shotId of ["amsterdam-canals", "paris-eiffel"]) {
    for (const ext of SHOT_MEDIA_EXTENSIONS) {
      await writeFile(path.join(outDir, `${shotId}.${ext}`), `orig-${shotId}-${ext}`);
    }
  }

  const stageA = await stageShotOutputDir(scratchDir, "amsterdam-canals");
  const stageB = await stageShotOutputDir(scratchDir, "paris-eiffel");
  const stageC = await stageShotOutputDir(scratchDir, "rome-forum");
  for (const [dir, shotId] of [[stageA, "amsterdam-canals"], [stageB, "paris-eiffel"], [stageC, "rome-forum"]] as const) {
    for (const ext of SHOT_MEDIA_EXTENSIONS) {
      await writeFile(path.join(dir, `${shotId}.${ext}`), `new-${shotId}-${ext}`);
    }
  }

  // Reject overlapping paths, unsafe IDs and duplicate IDs.
  await assert.rejects(() => commitStagedMediaBatch([{ stagingDir: outDir, shotId: "paris-eiffel" }], outDir), /overlap/);
  await assert.rejects(() => commitStagedMediaBatch([{ stagingDir: root, shotId: "paris-eiffel" }], outDir), /overlap/);
  await assert.rejects(() => commitStagedMediaBatch([{ stagingDir: stageA, shotId: "../escape" }], outDir), /Unsafe shot ID/);
  await assert.rejects(
    () => commitStagedMediaBatch([{ stagingDir: stageA, shotId: "amsterdam-canals" }, { stagingDir: stageA, shotId: "amsterdam-canals" }], outDir),
    /Duplicate shot ID/,
  );

  // Concurrent writer lock blocks promotion cleanly.
  const lockPath = path.join(outDir, ".landing-media-commit.lock");
  await writeFile(lockPath, "held\n");
  await assert.rejects(
    () => commitStagedMediaBatch([{ stagingDir: stageA, shotId: "amsterdam-canals" }], outDir),
    /already in progress/,
  );
  await rm(lockPath, { force: true });

  // Multi-shot rollback when shot 2's MP4 is locked: shot 1 (existing) rolls back and shot 3 (new) is not left behind.
  const locked = await lockFileImmutable(lockedMp4);
  if (locked) {
    await assert.rejects(
      () => commitStagedMediaBatch([
        { stagingDir: stageA, shotId: "amsterdam-canals" },
        { stagingDir: stageC, shotId: "rome-forum" },
        { stagingDir: stageB, shotId: "paris-eiffel" },
      ], outDir),
      /EPERM/,
    );
    for (const shotId of ["amsterdam-canals", "paris-eiffel"]) {
      for (const ext of SHOT_MEDIA_EXTENSIONS) {
        assert.equal(await readFile(path.join(outDir, `${shotId}.${ext}`), "utf8"), `orig-${shotId}-${ext}`);
      }
    }
    assert.equal((await readdir(outDir)).some((name) => name.startsWith("rome-forum")), false);
    await unlockFileImmutable(lockedMp4);
  }

  // Once unlocked, full batch commits atomically.
  await commitStagedMediaBatch([
    { stagingDir: stageA, shotId: "amsterdam-canals" },
    { stagingDir: stageB, shotId: "paris-eiffel" },
  ], outDir);
  assert.equal(await readFile(path.join(outDir, "amsterdam-canals.mp4"), "utf8"), "new-amsterdam-canals-mp4");
  assert.equal(await readFile(path.join(outDir, "paris-eiffel.mp4"), "utf8"), "new-paris-eiffel-mp4");
});

test("commitStagedCaptureBatch rolls back all 8 media files and preserves prior trace when media-report.json is locked", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "noopolis-landing-capture-batch-"));
  const outDir = path.join(root, "public");
  const scratchDir = path.join(root, "scratch");
  const runDir = path.join(scratchDir, "pending", "run-test");
  const reportPath = path.join(scratchDir, "media-report.json");
  t.onTestFinished(async () => {
    await unlockFileImmutable(reportPath);
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(outDir, { recursive: true });
  await mkdir(runDir, { recursive: true });
  for (const shotId of ["amsterdam-canals", "paris-eiffel"]) {
    for (const ext of SHOT_MEDIA_EXTENSIONS) {
      await writeFile(path.join(outDir, `${shotId}.${ext}`), `orig-${shotId}-${ext}`);
    }
  }
  await writeFile(path.join(scratchDir, "amsterdam-canals-traffic.jsonl"), "{\"orig\":true}\n");
  await writeFile(reportPath, "{\"orig\":true}\n");

  const stageA = await stageShotOutputDir(runDir, "amsterdam-canals");
  const stageB = await stageShotOutputDir(runDir, "paris-eiffel");
  for (const [dir, shotId] of [[stageA, "amsterdam-canals"], [stageB, "paris-eiffel"]] as const) {
    for (const ext of SHOT_MEDIA_EXTENSIONS) {
      await writeFile(path.join(dir, `${shotId}.${ext}`), `new-${shotId}-${ext}`);
    }
  }
  const stagedTrace = path.join(runDir, "amsterdam-canals-traffic.jsonl");
  const stagedReport = path.join(runDir, "media-report.json");
  await writeFile(stagedTrace, "{\"new\":true}\n");
  await writeFile(stagedReport, "{\"new\":true}\n");

  const locked = await lockFileImmutable(reportPath);
  if (locked) {
    await assert.rejects(
      () => commitStagedCaptureBatch(
        [{ stagingDir: stageA, shotId: "amsterdam-canals" }, { stagingDir: stageB, shotId: "paris-eiffel" }],
        outDir,
        [
          { srcPath: stagedTrace, destName: "amsterdam-canals-traffic.jsonl" },
          { srcPath: stagedReport, destName: "media-report.json" },
        ],
        scratchDir,
      ),
      /EPERM/,
    );
    // All 8 media files plus prior trace and report stay byte-identical.
    for (const shotId of ["amsterdam-canals", "paris-eiffel"]) {
      for (const ext of SHOT_MEDIA_EXTENSIONS) {
        assert.equal(await readFile(path.join(outDir, `${shotId}.${ext}`), "utf8"), `orig-${shotId}-${ext}`);
      }
    }
    assert.equal(await readFile(path.join(scratchDir, "amsterdam-canals-traffic.jsonl"), "utf8"), "{\"orig\":true}\n");
    assert.equal(await readFile(reportPath, "utf8"), "{\"orig\":true}\n");
    assert.equal((await readdir(outDir)).length, 8);
    await unlockFileImmutable(reportPath);
  }

  // Once unlocked, all 8 media files plus trace and report promote together.
  await commitStagedCaptureBatch(
    [{ stagingDir: stageA, shotId: "amsterdam-canals" }, { stagingDir: stageB, shotId: "paris-eiffel" }],
    outDir,
    [
      { srcPath: stagedTrace, destName: "amsterdam-canals-traffic.jsonl" },
      { srcPath: stagedReport, destName: "media-report.json" },
    ],
    scratchDir,
  );
  assert.equal(await readFile(path.join(outDir, "amsterdam-canals.mp4"), "utf8"), "new-amsterdam-canals-mp4");
  assert.equal(await readFile(path.join(outDir, "paris-eiffel.mp4"), "utf8"), "new-paris-eiffel-mp4");
  assert.equal(await readFile(path.join(scratchDir, "amsterdam-canals-traffic.jsonl"), "utf8"), "{\"new\":true}\n");
  assert.equal(await readFile(reportPath, "utf8"), "{\"new\":true}\n");
});
