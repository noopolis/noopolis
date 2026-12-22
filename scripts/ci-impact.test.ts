import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { buildRepoImpactResolver } from "./ci-impact.ts";
import { isDocsOnlyPr, planCi } from "./ci-plan-core.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vitestBin = path.join(repoRoot, "node_modules/.bin/vitest");

function listVitestFiles(config: string): Set<string> {
  const env = { ...process.env };
  delete env.NOOPOLIS_BENCHMARKS;
  delete env.NOOPOLIS_GPU;
  const parsed = JSON.parse(
    execFileSync(vitestBin, ["list", "--filesOnly", "--json", "--config", config], {
      cwd: repoRoot,
      encoding: "utf8",
      env,
      maxBuffer: 16 * 1024 * 1024,
    }),
  ) as { file: string }[];
  return new Set(parsed.map(({ file }) => path.relative(repoRoot, file).split(path.sep).join("/")));
}

const fastTests = listVitestFiles("vitest.fast.config.ts");
const fullTests = listVitestFiles("vitest.config.ts");
const resolveImpact = buildRepoImpactResolver(repoRoot, fastTests, fullTests);
const readSource = (rel: string): string => readFileSync(path.join(repoRoot, rel), "utf8");

function planFor(paths: readonly string[]) {
  return planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: paths.map((p) => ({ status: "M", path: p })),
    fastTests,
    fullTests,
    readSource,
    resolveImpact,
  });
}

test("city attribution docs never bypass tests as docs-only, while passive docs stay docs-only", () => {
  assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "M", path: "README.md" }]), true);
  assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "M", path: "docs/architecture.md" }]), true);

  for (const cityDoc of [
    "docs/cities/countryside.md",
    "docs/cities/evian/sources.md",
    "docs/cities/pompeii/sources.md",
  ]) {
    assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "M", path: cityDoc }]), false, cityDoc);
    const plan = planFor([cityDoc]);
    assert.equal(plan.mode, "targeted-fast", cityDoc);
    assert.ok(plan.files.includes("packages/builder/scripts/shipping-notices.test.ts"), cityDoc);
    assert.ok(plan.files.includes("packages/builder/scripts/city-map-bake-pompeii-plan.test.ts"), cityDoc);
  }
});

test("website-only edits run targeted website checks and require FFmpeg only for landing media", () => {
  for (const file of [
    "website/src/pages/index.astro",
    "website/src/styles/landing.css",
    "website/src/scripts/landing-dock.ts",
  ]) {
    const plan = planFor([file]);
    assert.equal(plan.mode, "targeted-fast", file);
    assert.equal(plan.needsFfmpeg, false, file);
    assert.deepEqual(plan.files, [
      "packages/builder/scripts/landing-shots.test.ts",
      "scripts/website-builder-assets.test.ts",
      "website/src/scripts/landing-slideshow.test.ts",
    ]);
  }

  const media = planFor(["website/public/landing/berlin-friedrichstrasse-platform.mp4"]);
  assert.equal(media.mode, "targeted-fast");
  assert.equal(media.needsFfmpeg, true);
  assert.ok(media.files.includes("packages/builder/scripts/landing-media-verify.test.ts"));
});

test("isolated Builder components and stylesheets stay targeted instead of starting all four shards", () => {
  const dock = planFor(["packages/builder/src/workbench/world-pane/WorldToolsDock.tsx"]);
  assert.equal(dock.mode, "targeted-fast");
  assert.ok(dock.files.length > 0 && dock.files.length <= 10);
  assert.ok(dock.files.includes("packages/builder/src/app/live-run-sync.test.ts"));

  const playback = planFor([
    "packages/builder/src/workbench/timeline/LivePlayback.tsx",
    "packages/builder/src/workbench/timeline/cold-launch-browser.test.ts",
  ]);
  assert.equal(playback.mode, "targeted-fast");
  assert.ok(playback.files.includes("packages/builder/scripts/session-key-heights.test.ts"));
  assert.match(playback.note, /cold-launch-browser\.test\.ts/);

  const worldCss = planFor(["packages/builder/styles/v33-world.css"]);
  assert.equal(worldCss.mode, "targeted-fast");
  assert.deepEqual(worldCss.files, ["packages/builder/styles/stylesheets.test.ts"]);

  const optionsCss = planFor(["packages/builder/styles/new-simulation-options.css"]);
  assert.equal(optionsCss.mode, "targeted-fast");
  assert.deepEqual(optionsCss.files, [
    "packages/builder/src/workbench/home/new-simulation.test.ts",
    "packages/builder/styles/stylesheets.test.ts",
  ]);

  const uiCss = planFor(["packages/ui/src/tokens/colors.css"]);
  assert.equal(uiCss.mode, "targeted-fast");
  assert.deepEqual(uiCss.files, [
    "packages/builder/styles/stylesheets.test.ts",
    "packages/ui/src/tokens/colors.test.ts",
  ]);

  const switchCss = planFor(["packages/ui/src/primitives/Switch/Switch.css"]);
  assert.equal(switchCss.mode, "targeted-fast");
  assert.ok(switchCss.files.includes("packages/ui/src/primitives/Switch/Switch.test.ts"));
});

test("city movement edits scope by real impact: street view stays targeted while shared simulation stays broad", () => {
  const streetView = planFor(["packages/builder/src/worlds/engines/street/view/street-platform-flows.ts"]);
  assert.equal(streetView.mode, "targeted-fast");
  assert.ok(streetView.files.includes("packages/builder/src/worlds/engines/street/view/street-platform-flows.test.ts"));
  assert.ok(streetView.files.length <= 150);
  assert.doesNotMatch(streetView.note, /long-tasks|load-budget/);

  const walkLinks = planFor(["packages/builder/src/simulation/live/live-walk-links.ts"]);
  assert.equal(walkLinks.mode, "broad");
  assert.deepEqual(walkLinks.files, ["packages/builder/scripts/branch-arm-passing.test.ts"]);

  const streetPaths = planFor(["packages/builder/src/worlds/engines/street/layout/street-paths.ts"]);
  assert.equal(streetPaths.mode, "broad");
});

test("workflows, shared config, lockfile and registry data route safely", () => {
  const pages = planFor([".github/workflows/pages.yml"]);
  assert.equal(pages.mode, "targeted-fast");
  assert.deepEqual(pages.files, ["scripts/pages-release-marker.test.ts", "scripts/workflows.test.ts"]);

  const full = planFor([".github/workflows/full.yml"]);
  assert.equal(full.mode, "targeted-fast");
  assert.deepEqual(full.files, ["scripts/workflows.test.ts"]);

  for (const risky of [
    ".github/workflows/ci.yml",
    "package.json",
    "pnpm-lock.yaml",
    "vitest.fast.config.ts",
    ".dependency-cruiser.cjs",
    "packages/registry/cities/berlin/map.json",
    "packages/builder/src/simulation/live/browser-engine-payload.json",
  ]) {
    const plan = planFor([risky]);
    assert.equal(plan.mode, "broad", risky);
  }
});

test("all-skipped fast tests are never selected into targeted runs", () => {
  for (const skipped of [
    "packages/noopolis/e2e/real-composed-run.test.ts",
    "packages/builder/scripts/chrome-driver.test.ts",
    "packages/builder/src/workbench/inspector/city-jump.test.ts",
  ]) {
    const impact = resolveImpact([skipped]);
    assert.deepEqual(impact.fastFiles, [], skipped);
  }
});
