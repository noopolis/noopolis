// CLI entrypoint and targeted Vitest runner for PR CI planning.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  docsOnlyPlan,
  isDocsOnlyPr,
  isSafeRelativeTestPath,
  parseNameStatusZ,
  planCi,
  splitLongFiles,
  type CiPlanResult,
  type GitChange,
} from "./ci-plan-core.ts";

export {
  isBroadConfigPath,
  isDocsOnlyPr,
  parseNameStatusZ,
  planCi,
  splitLongFiles,
  type CiPlanMode,
  type CiPlanResult,
  type GitChange,
  type ScopedImpact,
} from "./ci-plan-core.ts";

export interface VitestJsonReport {
  readonly success?: boolean;
  readonly testResults?: readonly {
    readonly name?: string;
    readonly status?: string;
    readonly assertionResults?: readonly { readonly status?: string }[];
  }[];
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vitestBin = path.join(repoRoot, "node_modules/.bin/vitest");
const eslintBin = path.join(repoRoot, "node_modules/.bin/eslint");

export function runTargetedEslint(lintAll: boolean, files: readonly string[], cwd = repoRoot): void {
  const baseArgs = ["--flag", "unstable_native_nodejs_ts_config", "--max-warnings", "0"];
  if (lintAll) {
    const run = spawnSync(eslintBin, [...baseArgs, "."], { cwd, stdio: "inherit" });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`ESLint exited with status ${run.status ?? 1}`);
    return;
  }
  const existing: string[] = [];
  for (const file of files) {
    if (!isSafeRelativeTestPath(file)) throw new Error(`Unsafe lint path: ${file}`);
    if (existsSync(path.join(cwd, file))) existing.push(file);
  }
  if (existing.length === 0) return;
  const run = spawnSync(eslintBin, [...baseArgs, "--no-warn-ignored", "--", ...existing], { cwd, stdio: "inherit" });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`ESLint exited with status ${run.status ?? 1}`);
}

export function verifyVitestJsonReport(
  report: VitestJsonReport,
  expectedFiles: readonly string[],
  cwd = repoRoot,
): void {
  if (expectedFiles.length === 0) {
    throw new Error("Refusing to verify an empty targeted test selection");
  }
  const byFile = new Map<string, { passed: number; failed: number; skipped: number }>();
  for (const suite of report.testResults ?? []) {
    if (!suite.name) continue;
    const rel = path.relative(cwd, suite.name).split(path.sep).join("/");
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    for (const assertion of suite.assertionResults ?? []) {
      if (assertion.status === "passed") passed += 1;
      else if (assertion.status === "failed") failed += 1;
      else skipped += 1;
    }
    byFile.set(rel, { passed, failed, skipped });
  }
  for (const file of expectedFiles) {
    const counts = byFile.get(file);
    if (!counts) throw new Error(`Targeted test file did not execute in Vitest: ${file}`);
    if (counts.failed > 0) throw new Error(`Targeted test file had ${counts.failed} failing test(s): ${file}`);
    if (counts.passed === 0) {
      throw new Error(`Targeted test file ran zero passing tests (skipped: ${counts.skipped}): ${file}`);
    }
  }
}

export function runTargetedVitest(
  config: "vitest.fast.config.ts" | "vitest.config.ts",
  files: readonly string[],
  cwd = repoRoot,
): void {
  if (files.length === 0) throw new Error("Refusing to run empty targeted test selection");
  for (const file of files) {
    if (!isSafeRelativeTestPath(file)) throw new Error(`Unsafe targeted test path: ${file}`);
  }
  const dir = mkdtempSync(path.join(tmpdir(), "noopolis-ci-targeted-"));
  const reportPath = path.join(dir, "vitest-report.json");
  try {
    const args = [
      "run",
      "--config",
      config,
      ...(config === "vitest.config.ts" ? ["--maxWorkers=1"] : []),
      "--reporter=default",
      "--reporter=json",
      `--outputFile=${reportPath}`,
      ...files,
    ];
    const run = spawnSync(vitestBin, args, { cwd, stdio: "inherit" });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`Vitest exited with status ${run.status ?? 1}`);
    const report = JSON.parse(readFileSync(reportPath, "utf8")) as VitestJsonReport;
    verifyVitestJsonReport(report, files, cwd);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function readPrChanges(
  cwd = repoRoot,
  opts: { base?: string | undefined; head?: string | undefined } = {},
): { diffReliable: boolean; changes: GitChange[] } {
  try {
    const base = opts.base || process.env.CI_DIFF_BASE;
    const head = opts.head || process.env.CI_DIFF_HEAD || "HEAD";
    let rangeStart = base;
    if (!rangeStart) {
      execFileSync("git", ["rev-parse", "--verify", "HEAD^2"], { cwd, stdio: "ignore" });
      rangeStart = "HEAD^1";
    } else if (opts.base) {
      rangeStart = execFileSync("git", ["merge-base", opts.base, head], { cwd, encoding: "utf8" }).trim();
    }
    const raw = execFileSync("git", ["diff", "--name-status", "-z", rangeStart, head], {
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    return { diffReliable: true, changes: parseNameStatusZ(raw) };
  } catch {
    return { diffReliable: false, changes: [] };
  }
}

function listVitestFiles(config: string, cwd = repoRoot): Set<string> {
  const env = { ...process.env };
  delete env.NOOPOLIS_BENCHMARKS;
  delete env.NOOPOLIS_GPU;
  const raw = execFileSync(vitestBin, ["list", "--filesOnly", "--json", "--config", config], {
    cwd,
    encoding: "utf8",
    env,
    maxBuffer: 16 * 1024 * 1024,
  });
  const parsed = JSON.parse(raw) as { file: string }[];
  return new Set(parsed.map(({ file }) => path.relative(cwd, file).split(path.sep).join("/")));
}

function emitGithubOutputs(entries: Record<string, string>): void {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  const lines = Object.entries(entries).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  appendFileSync(outPath, lines, "utf8");
}

function emitStepSummary(result: CiPlanResult, eventName: string, changedCount: number): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  const rows = [
    "### CI Plan",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Event | \`${eventName}\` |`,
    `| Mode | \`${result.mode}\` |`,
    `| Reason | \`${result.reason}\` |`,
    `| Changed files | \`${changedCount}\` |`,
    `| Targeted config | \`${result.config || "n/a"}\` |`,
    `| Targeted files | \`${result.files.length}\` |`,
    `| Machines for long files | \`${splitLongFiles(result).long.length}\` |`,
    `| Needs FFmpeg | \`${result.needsFfmpeg}\` |`,
    `| Needs Builder build | \`${result.needsBuilderBuild}\` |`,
    `| Needs CLI build | \`${result.needsCliBuild}\` |`,
    `| Needs Website build | \`${result.needsWebsiteBuild}\` |`,
    `| Needs dependency rules | \`${result.needsDepCheck}\` |`,
    `| ESLint scope | \`${result.lintAll ? "all" : `${result.lintFiles.length} file(s)`}\` |`,
    ...(result.note ? ["", result.note] : []),
    "",
  ];
  appendFileSync(summaryPath, `${rows.join("\n")}\n`, "utf8");
}

function parseCliFlags(argv: readonly string[]): {
  preplan: boolean;
  githubOutput: boolean;
  runTargeted: boolean;
  runLint: boolean;
  base: string | undefined;
  head: string | undefined;
} {
  let preplan = false;
  let githubOutput = false;
  let runTargeted = false;
  let runLint = false;
  let base: string | undefined;
  let head: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--preplan") preplan = true;
    else if (arg === "--github-output") githubOutput = true;
    else if (arg === "--run-targeted") runTargeted = true;
    else if (arg === "--run-lint") runLint = true;
    else if (arg === "--base" && argv[i + 1]) { base = argv[++i]; }
    else if (arg === "--head" && argv[i + 1]) { head = argv[++i]; }
    else throw new Error(`Unknown argument: ${arg ?? ""}`);
  }
  return { preplan, githubOutput, runTargeted, runLint, base, head };
}

async function main(): Promise<void> {
  const flags = parseCliFlags(process.argv.slice(2));
  if (flags.runLint) {
    const lintAll = process.env.LINT_ALL === "true";
    const filesPath = process.env.LINT_FILES_PATH;
    const files = !lintAll && filesPath
      ? readFileSync(filesPath, "utf8").split("\n").map((s) => s.trim()).filter(Boolean)
      : [];
    runTargetedEslint(lintAll, files);
    return;
  }
  if (flags.runTargeted) {
    const config = process.env.TARGETED_CONFIG;
    const filesPath = process.env.FILES_PATH;
    if (config !== "vitest.fast.config.ts" && config !== "vitest.config.ts") {
      throw new Error(`Invalid TARGETED_CONFIG: ${config ?? ""}`);
    }
    if (!filesPath) throw new Error("FILES_PATH is required for --run-targeted");
    const files = readFileSync(filesPath, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
    runTargetedVitest(config, files);
    return;
  }

  const eventName = flags.base ? "pull_request" : (process.env.GITHUB_EVENT_NAME || "workflow_dispatch");
  const { diffReliable, changes } = eventName === "pull_request"
    ? readPrChanges(repoRoot, { base: flags.base, head: flags.head })
    : { diffReliable: false, changes: [] };

  if (flags.preplan) {
    const docsOnly = isDocsOnlyPr(eventName, diffReliable, changes);
    emitGithubOutputs({ docs_only: String(docsOnly), mode: docsOnly ? "docs-only" : "" });
    if (docsOnly) emitStepSummary(docsOnlyPlan(), eventName, changes.length);
    console.log(JSON.stringify({ docsOnly, eventName, diffReliable, changedCount: changes.length }));
    return;
  }

  const fastTests = listVitestFiles("vitest.fast.config.ts");
  const fullTests = listVitestFiles("vitest.config.ts");
  // Loaded dynamically after --preplan so preplan still needs only Node and Git.
  const { buildRepoImpactResolver } = await import("./ci-impact.ts");
  const result = planCi({
    eventName,
    diffReliable,
    changes,
    fastTests,
    fullTests,
    readSource: (rel) => readFileSync(path.join(repoRoot, rel), "utf8"),
    resolveImpact: buildRepoImpactResolver(repoRoot, fastTests, fullTests),
  });

  if (flags.githubOutput) {
    const tempDir = process.env.RUNNER_TEMP || "/tmp";
    const filesPath = process.env.CI_TARGETED_FILES_PATH || path.join(tempDir, "ci-targeted-files.txt");
    const lintFilesPath = process.env.CI_LINT_FILES_PATH || path.join(tempDir, "ci-lint-files.txt");
    const { gate, long } = splitLongFiles(result);
    writeFileSync(filesPath, gate.length ? `${gate.join("\n")}\n` : "", "utf8");
    writeFileSync(lintFilesPath, result.lintFiles.length ? `${result.lintFiles.join("\n")}\n` : "", "utf8");
    emitGithubOutputs({
      mode: result.mode,
      reason: result.reason,
      config: result.config,
      needs_ffmpeg: String(result.needsFfmpeg),
      needs_builder_build: String(result.needsBuilderBuild),
      needs_cli_build: String(result.needsCliBuild),
      needs_website_build: String(result.needsWebsiteBuild),
      needs_dep_check: String(result.needsDepCheck),
      lint_all: String(result.lintAll),
      lint_files_path: lintFilesPath,
      lint_file_count: String(result.lintFiles.length),
      files_path: filesPath,
      file_count: String(gate.length),
      long_groups: JSON.stringify(long.map((files) => files.join("\n"))),
      long_count: String(long.length),
    });
    emitStepSummary(result, eventName, changes.length);
  }
  console.log(JSON.stringify(result));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
