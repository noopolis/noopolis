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
    "website/src/content/blog/introducing-noopolis.md",
    "website/src/content/docs/docs/getting-started.md",
  ]) {
    assert.equal(isDocsOnlyPr("pull_request", true, [{ status: "M", path: file }]), false, file);
    const plan = planFor([file]);
    assert.equal(plan.mode, "targeted-fast", file);
    assert.equal(plan.needsFfmpeg, false, file);
    assert.equal(plan.needsWebsiteBuild, true, file);
    assert.equal(plan.needsBuilderBuild, true, file);
    assert.deepEqual(plan.files, [
      "packages/builder/scripts/landing-shots.test.ts",
      "scripts/website-builder-assets.test.ts",
      "website/src/scripts/landing-slideshow.test.ts",
    ]);
  }

  const media = planFor(["website/public/landing/berlin-friedrichstrasse-platform.mp4"]);
  assert.equal(media.mode, "targeted-fast");
  assert.equal(media.needsFfmpeg, true);
  assert.equal(media.needsWebsiteBuild, true);
  assert.equal(media.needsBuilderBuild, true);
  assert.ok(media.files.includes("packages/builder/scripts/landing-media-verify.test.ts"));
});

test("isolated Builder components and stylesheets stay targeted and include disk-reading guards", () => {
  const appBarrel = planFor(["packages/builder/src/app/index.ts"]);
  assert.equal(appBarrel.mode, "targeted-fast");
  assert.equal(appBarrel.needsWebsiteBuild, false);
  assert.ok(appBarrel.files.includes("packages/builder/src/app/load-effects.test.ts"));
  assert.ok(appBarrel.files.includes("packages/builder/src/app/shell-skeleton.test.ts"));

  const dock = planFor(["packages/builder/src/workbench/world-pane/WorldToolsDock.tsx"]);
  assert.equal(dock.mode, "targeted-fast");
  assert.equal(dock.needsWebsiteBuild, false);
  assert.ok(dock.files.length > 0 && dock.files.length <= 20);
  assert.ok(dock.files.includes("packages/builder/src/app/live-run-sync.test.ts"));
  assert.ok(dock.files.includes("packages/builder/src/app/shell-skeleton.test.ts"));
  assert.ok(dock.files.includes("packages/builder/src/app/load-effects.test.ts"));

  const playback = planFor([
    "packages/builder/src/workbench/timeline/LivePlayback.tsx",
    "packages/builder/src/workbench/timeline/cold-launch-browser.test.ts",
  ]);
  assert.equal(playback.mode, "targeted-fast");
  assert.ok(playback.files.includes("packages/builder/scripts/session-key-heights.test.ts"));
  assert.ok(playback.files.includes("packages/builder/src/app/shell-skeleton.test.ts"));
  assert.match(playback.note, /cold-launch-browser\.test\.ts/);

  const worldCss = planFor(["packages/builder/styles/v33-world.css"]);
  assert.equal(worldCss.mode, "targeted-fast");
  assert.ok(worldCss.files.includes("packages/builder/styles/stylesheets.test.ts"));

  const optionsCss = planFor(["packages/builder/styles/new-simulation-options.css"]);
  assert.equal(optionsCss.mode, "targeted-fast");
  assert.ok(optionsCss.files.includes("packages/builder/src/workbench/home/new-simulation.test.ts"));
  assert.ok(optionsCss.files.includes("packages/builder/styles/stylesheets.test.ts"));

  for (const uiStyle of [
    "packages/ui/src/tokens/colors.css",
    "packages/ui/src/tokens/app-colors.css",
    "packages/ui/src/styles.css",
  ]) {
    const uiCss = planFor([uiStyle]);
    assert.equal(uiCss.mode, "targeted-fast", uiStyle);
    assert.ok(uiCss.files.includes("packages/builder/styles/stylesheets.test.ts"), uiStyle);
    assert.ok(uiCss.files.includes("packages/ui/src/tokens/colors.test.ts"), uiStyle);
  }

  const switchCss = planFor(["packages/ui/src/primitives/Switch/Switch.css"]);
  assert.equal(switchCss.mode, "targeted-fast");
  assert.ok(switchCss.files.includes("packages/ui/src/primitives/Switch/Switch.test.ts"));
});

test("deleted or renamed source files trigger builder build, and unknown code files run broad", () => {
  const renamedWorker = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [{ status: "R100", oldPath: "packages/builder/scripts/local-models-worker.ts", path: "packages/builder/scripts/local-models-worker-moved.ts" }],
    fastTests,
    fullTests,
    readSource,
    resolveImpact,
  });
  assert.equal(renamedWorker.mode, "broad");
  assert.equal(renamedWorker.needsBuilderBuild, true);

  const deletedSource = planCi({
    eventName: "pull_request",
    diffReliable: true,
    changes: [{ status: "D", path: "packages/builder/scripts/local-models-worker.ts" }],
    fastTests,
    fullTests,
    readSource,
    resolveImpact,
  });
  assert.equal(deletedSource.mode, "broad");
  assert.equal(deletedSource.needsBuilderBuild, true);

  // Watched directories must not mask a file with no runnable test caller or rule.
  const unknown = planFor(["packages/builder/scripts/capture-helpers.ts"]);
  assert.equal(unknown.mode, "broad");
  assert.match(unknown.reason, /^unmapped:/);
});

test("registry society, team and city data inputs trigger every affected long city scenario", () => {
  const whatIf = ["branch", "market"].map(name => `packages/builder/src/simulation/scenarios/whatif-${name}.test.ts`);
  const seek = "packages/builder/src/simulation/scenarios/world-link-seek.test.ts";
  const passing = "packages/builder/scripts/branch-arm-passing.test.ts";
  const fork = "packages/builder/scripts/branch-arm-fork.test.ts";
  const sales = "packages/builder/scripts/branch-arm-sales.test.ts";

  const almagroEntry = planFor(["packages/registry/societies/buenos-aires-almagro/entry.json"]);
  assert.equal(almagroEntry.mode, "broad");
  assert.deepEqual(almagroEntry.files, whatIf);

  const almagroMap = planFor(["packages/registry/cities/buenos-aires-almagro/map.json"]);
  assert.deepEqual(almagroMap.files, whatIf);

  const brewedTeam = planFor(["packages/registry/teams/brewed-awakening/entry.json"]);
  assert.deepEqual(brewedTeam.files, [fork, passing, sales, ...whatIf]);

  const berlinMap = planFor(["packages/registry/cities/berlin/map.json"]);
  assert.deepEqual(berlinMap.files, [fork, passing, sales, ...whatIf, seek]);

  const amsterdamMap = planFor(["packages/registry/cities/amsterdam/map.json"]);
  assert.deepEqual(amsterdamMap.files, [...whatIf, seek]);

  const parisMap = planFor(["packages/registry/cities/paris/map.json"]);
  assert.deepEqual(parisMap.files, []);
});

test("PR plans request changed-file ESLint and dependency rules on code edits", () => {
  const codeEdit = planFor(["packages/builder/src/workbench/world-pane/WorldToolsDock.tsx"]);
  assert.equal(codeEdit.lintAll, false);
  assert.deepEqual(codeEdit.lintFiles, ["packages/builder/src/workbench/world-pane/WorldToolsDock.tsx"]);
  assert.equal(codeEdit.needsDepCheck, true);

  const docsEdit = planFor(["README.md"]);
  assert.equal(docsEdit.mode, "docs-only");
  assert.equal(docsEdit.lintAll, false);
  assert.deepEqual(docsEdit.lintFiles, []);
  assert.equal(docsEdit.needsDepCheck, false);

  const pkgEdit = planFor(["package.json"]);
  assert.equal(pkgEdit.lintAll, true);
  assert.deepEqual(pkgEdit.lintFiles, []);
  assert.equal(pkgEdit.needsDepCheck, true);

  const depEdit = planFor([".dependency-cruiser.cjs"]);
  assert.equal(depEdit.needsDepCheck, true);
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

  const prText = planFor([".github/workflows/pr-text.yml"]);
  assert.equal(prText.mode, "targeted-fast");
  assert.deepEqual(prText.files, ["scripts/commit-policy.test.ts", "scripts/workflows.test.ts"]);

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
    assert.equal(impact.fastFiles.includes(skipped), false, skipped);
  }
});
