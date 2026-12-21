import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  assertFreshBuilderBuild,
  defaultBuilderSourceRoots,
  resolveBuilderDist,
} from "./builder-freshness.ts";

const exec = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const captureScript = path.join(here, "capture-landing-media.ts");

async function runCapture(
  args: readonly string[],
  env: Record<string, string | undefined>,
): Promise<{ exit: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await exec(
      process.execPath,
      ["--conditions=noopolis-source", captureScript, ...args],
      { env: { ...process.env, ...env } },
    );
    return { exit: 0, stdout, stderr };
  } catch (error) {
    const err = error as { code?: number; stdout?: string; stderr?: string };
    return { exit: typeof err.code === "number" ? err.code : 1, stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
  }
}

test("assertFreshBuilderBuild catches missing dist and stale runtime assets while ignoring scripts and tests", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "noopolis-freshness-"));
  t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));

  const packagesDir = path.join(root, "packages");
  const builderRoot = path.join(packagesDir, "builder");
  const distDir = path.join(builderRoot, "dist");
  const modelsDir = path.join(builderRoot, "src/worlds/shared/three/bodies");
  const mapsDir = path.join(packagesDir, "registry/cities/paris");
  const scriptsDir = path.join(builderRoot, "scripts");
  mkdirSync(modelsDir, { recursive: true });
  mkdirSync(mapsDir, { recursive: true });
  mkdirSync(scriptsDir, { recursive: true });
  mkdirSync(distDir, { recursive: true });

  const roots = defaultBuilderSourceRoots(builderRoot);
  assert.throws(() => assertFreshBuilderBuild(distDir, roots, { repoRoot: root }), /Build the builder first/);

  const indexHtml = path.join(distDir, "index.html");
  const modelFile = path.join(modelsDir, "robot.glb");
  const textureFile = path.join(modelsDir, "paintings.ktx2");
  const mapFile = path.join(mapsDir, "map.json");
  const reelScript = path.join(scriptsDir, "landing-reel-order.ts");
  const unitTest = path.join(modelsDir, "robot.test.ts");
  writeFileSync(indexHtml, "<script src=\"./assets/index-aaa.js\"></script>\n");
  writeFileSync(modelFile, "glb");
  writeFileSync(textureFile, "ktx2");
  writeFileSync(mapFile, "{}");
  writeFileSync(reelScript, "export const order = [];\n");
  writeFileSync(unitTest, "export {};\n");

  const tOld = new Date(Date.now() - 60_000);
  const tBuild = new Date(Date.now() - 30_000);
  const tNew = new Date(Date.now() - 5_000);
  for (const file of [modelFile, textureFile, mapFile, reelScript, unitTest]) utimesSync(file, tOld, tOld);
  utimesSync(indexHtml, tBuild, tBuild);

  // Fresh build passes.
  assert.doesNotThrow(() => assertFreshBuilderBuild(distDir, roots, { repoRoot: root }));

  // Editing capture/reel scripts or tests does not force a renderer rebuild.
  utimesSync(reelScript, tNew, tNew);
  utimesSync(unitTest, tNew, tNew);
  assert.doesNotThrow(() => assertFreshBuilderBuild(distDir, roots, { repoRoot: root }));

  // Stale model (.glb), texture (.ktx2), or city map (.json) fails with relative path and rebuild hint.
  for (const [label, file] of [
    ["packages/builder/src/worlds/shared/three/bodies/robot.glb", modelFile],
    ["packages/builder/src/worlds/shared/three/bodies/paintings.ktx2", textureFile],
    ["packages/registry/cities/paris/map.json", mapFile],
  ] as const) {
    utimesSync(file, tNew, tNew);
    assert.throws(
      () => assertFreshBuilderBuild(distDir, roots, { repoRoot: root }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /Builder dist is stale/);
        assert.ok(err.message.includes(label), `expected ${label} in ${err.message}`);
        assert.ok(!err.message.includes(root), `must not leak host path ${root}`);
        assert.match(err.message, /pnpm --filter '@noopolis\/builder\.\.\.' build/);
        return true;
      },
    );
    utimesSync(file, tOld, tOld);
  }
});

test("resolveBuilderDist respects isolated NOOPOLIS_DIST and NOOPOLIS_BUILDER_DIST overrides", () => {
  const prevDist = process.env.NOOPOLIS_DIST;
  const prevWebsiteDist = process.env.NOOPOLIS_BUILDER_DIST;
  try {
    process.env.NOOPOLIS_DIST = "/tmp/isolated-capture-dist";
    process.env.NOOPOLIS_BUILDER_DIST = "/tmp/isolated-website-dist";
    assert.equal(resolveBuilderDist("NOOPOLIS_DIST"), path.resolve("/tmp/isolated-capture-dist"));
    assert.equal(resolveBuilderDist("NOOPOLIS_BUILDER_DIST"), path.resolve("/tmp/isolated-website-dist"));
  } finally {
    if (prevDist === undefined) delete process.env.NOOPOLIS_DIST; else process.env.NOOPOLIS_DIST = prevDist;
    if (prevWebsiteDist === undefined) delete process.env.NOOPOLIS_BUILDER_DIST; else process.env.NOOPOLIS_BUILDER_DIST = prevWebsiteDist;
  }
});

test("capture-landing-media allows list/validate/dry-run without dist and blocks missing or stale dist before writes", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "noopolis-capture-freshness-"));
  t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));

  const missingDist = path.join(root, "missing-dist");
  const scratchDir = path.join(root, "scratch");

  for (const flag of ["--list", "--validate", "--dry-run"]) {
    const res = await runCapture([flag, "--shot=paris-eiffel", `--scratch=${scratchDir}`], {
      NOOPOLIS_DIST: missingDist,
    });
    assert.equal(res.exit, 0, `${flag} should succeed without dist: ${res.stderr}`);
  }
  assert.equal(existsSync(scratchDir), false, "planning modes must not create scratch directory");

  // Missing dist blocks --preview before creating scratch/preview.
  const missingPreview = await runCapture(["--preview", "--shot=paris-eiffel", `--scratch=${scratchDir}`], {
    NOOPOLIS_DIST: missingDist,
  });
  assert.notEqual(missingPreview.exit, 0);
  assert.match(missingPreview.stderr, /Build the builder first: pnpm --filter '@noopolis\/builder\.\.\.' build/);
  assert.equal(existsSync(scratchDir), false, "missing dist must fail before creating scratch directory");

  // Stale isolated NOOPOLIS_DIST blocks --preview and record before any write or browser launch.
  const staleDist = path.join(root, "stale-dist");
  mkdirSync(staleDist, { recursive: true });
  const staleIndex = path.join(staleDist, "index.html");
  writeFileSync(staleIndex, "<script src=\"./assets/index-stale.js\"></script>\n");
  const epoch = new Date("2020-01-01T00:00:00Z");
  utimesSync(staleIndex, epoch, epoch);

  const stalePreview = await runCapture(["--preview", "--shot=paris-eiffel", `--scratch=${scratchDir}`], {
    NOOPOLIS_DIST: staleDist,
  });
  assert.notEqual(stalePreview.exit, 0);
  assert.match(stalePreview.stderr, /Builder dist is stale/);
  assert.match(stalePreview.stderr, /pnpm --filter '@noopolis\/builder\.\.\.' build/);
  assert.equal(existsSync(scratchDir), false, "stale dist must fail before creating scratch directory");

  const staleRecord = await runCapture(
    ["--shot=paris-eiffel", `--scratch=${scratchDir}`, `--out=${path.join(root, "out")}`],
    { NOOPOLIS_DIST: staleDist },
  );
  assert.notEqual(staleRecord.exit, 0);
  assert.match(staleRecord.stderr, /Builder dist is stale/);
  assert.equal(existsSync(scratchDir), false, "stale dist must fail before creating pending batch directory");
});
