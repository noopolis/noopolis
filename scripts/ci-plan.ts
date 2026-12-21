// Cost-conscious PR CI planner: routes docs-only, targeted fast/extended test-only PRs, and conservative broad runs.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type CiPlanMode = "docs-only" | "targeted-fast" | "targeted-extended" | "broad";

export interface GitChange {
  readonly status: string;
  readonly path: string;
  readonly oldPath?: string;
}

export interface CiPlanInput {
  readonly eventName: string;
  readonly diffReliable: boolean;
  readonly changes: readonly GitChange[];
  readonly fastTests: ReadonlySet<string>;
  readonly fullTests: ReadonlySet<string>;
  readonly readSource?: (relPath: string) => string;
}

export interface CiPlanResult {
  readonly mode: CiPlanMode;
  readonly reason: string;
  readonly config: "" | "vitest.fast.config.ts" | "vitest.config.ts";
  readonly files: readonly string[];
  readonly needsFfmpeg: boolean;
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vitestBin = path.join(repoRoot, "node_modules/.bin/vitest");

const DOCS_ONLY_PATTERNS: readonly RegExp[] = [
  /^(?:README|CONTRIBUTING|SECURITY|CHANGELOG|AGENTS)\.md$/,
  /^docs\/.+\.md$/,
  /^website\/src\/content\/.+\.md$/,
];

const FFMPEG_TEST_FILES = new Set(["packages/builder/scripts/landing-media-verify.test.ts"]);

export function isDocsOnlyPath(file: string): boolean {
  return DOCS_ONLY_PATTERNS.some((pattern) => pattern.test(file));
}

export function isBrowserTestPath(file: string): boolean {
  return file.includes("-browser.test.");
}

function isSafeRelativeTestPath(file: string): boolean {
  return Boolean(file) && !file.startsWith("-") && !/[\r\n]/.test(file);
}

export function parseNameStatusZ(raw: string): GitChange[] {
  const tokens = raw.split("\0");
  const changes: GitChange[] = [];
  for (let i = 0; i < tokens.length; ) {
    const status = tokens[i++] ?? "";
    if (!status) break;
    if (status.startsWith("R") || status.startsWith("C")) {
      const oldPath = tokens[i++] ?? "";
      const nextPath = tokens[i++] ?? "";
      if (nextPath) changes.push({ status, oldPath, path: nextPath });
    } else {
      const filePath = tokens[i++] ?? "";
      if (filePath) changes.push({ status, path: filePath });
    }
  }
  return changes;
}

export function isDocsOnlyPr(eventName: string, diffReliable: boolean, changes: readonly GitChange[]): boolean {
  if (eventName !== "pull_request" || !diffReliable || changes.length === 0) return false;
  return changes.every((change) => (change.status === "A" || change.status === "M") && isDocsOnlyPath(change.path));
}

export function planCi(input: CiPlanInput): CiPlanResult {
  const isNodeExtendedTest = (file: string): boolean => {
    if (!isSafeRelativeTestPath(file) || isBrowserTestPath(file)) return false;
    if (!input.fullTests.has(file) || input.fastTests.has(file)) return false;
    const source = input.readSource ? input.readSource(file) : "";
    return !/NOOPOLIS_PLAYWRIGHT|launchChrome/.test(source);
  };

  const extraExtendedFiles = input.eventName === "pull_request" && input.diffReliable
    ? [...new Set(input.changes
      .filter((c) => (c.status === "A" || c.status === "M") && isNodeExtendedTest(c.path))
      .map((c) => c.path))].sort()
    : [];

  const broad = (reason: string): CiPlanResult => ({
    mode: "broad",
    reason,
    config: extraExtendedFiles.length ? "vitest.config.ts" : "",
    files: extraExtendedFiles,
    needsFfmpeg: true,
  });

  if (input.eventName !== "pull_request") return broad(`event:${input.eventName || "unknown"}`);
  if (!input.diffReliable) return broad("diff-unreliable");
  if (input.changes.length === 0) return broad("empty-diff");

  if (isDocsOnlyPr(input.eventName, input.diffReliable, input.changes)) {
    return { mode: "docs-only", reason: "docs-only-markdown", config: "", files: [], needsFfmpeg: false };
  }

  for (const change of input.changes) {
    if (change.status !== "A" && change.status !== "M") {
      return broad(`non-additive-change:${change.status}:${change.path}`);
    }
    if (!isSafeRelativeTestPath(change.path)) return broad("unsafe-path");
  }

  const paths = [...new Set(input.changes.map((c) => c.path))].sort();
  let hasExtended = false;

  for (const file of paths) {
    if (isBrowserTestPath(file)) return broad(`browser-test:${file}`);
    if (!input.fullTests.has(file)) return broad(`non-test-or-unmapped:${file}`);
    const source = input.readSource ? input.readSource(file) : "";
    if (/NOOPOLIS_PLAYWRIGHT|launchChrome/.test(source)) return broad(`mixed-browser-test:${file}`);
    if (!input.fastTests.has(file)) hasExtended = true;
  }

  const needsFfmpeg = paths.some((file) => FFMPEG_TEST_FILES.has(file));
  if (hasExtended) {
    return {
      mode: "targeted-extended",
      reason: "test-only-extended",
      config: "vitest.config.ts",
      files: paths,
      needsFfmpeg,
    };
  }
  return {
    mode: "targeted-fast",
    reason: "test-only-fast",
    config: "vitest.fast.config.ts",
    files: paths,
    needsFfmpeg,
  };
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
    `| Needs FFmpeg | \`${result.needsFfmpeg}\` |`,
    "",
  ];
  appendFileSync(summaryPath, `${rows.join("\n")}\n`, "utf8");
}

function parseCliFlags(argv: readonly string[]): {
  preplan: boolean;
  githubOutput: boolean;
  base: string | undefined;
  head: string | undefined;
} {
  let preplan = false;
  let githubOutput = false;
  let base: string | undefined;
  let head: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--preplan") preplan = true;
    else if (arg === "--github-output") githubOutput = true;
    else if (arg === "--base" && argv[i + 1]) { base = argv[++i]; }
    else if (arg === "--head" && argv[i + 1]) { head = argv[++i]; }
    else throw new Error(`Unknown argument: ${arg ?? ""}`);
  }
  return { preplan, githubOutput, base, head };
}

function main(): void {
  const flags = parseCliFlags(process.argv.slice(2));
  const eventName = flags.base ? "pull_request" : (process.env.GITHUB_EVENT_NAME || "workflow_dispatch");
  const { diffReliable, changes } = eventName === "pull_request"
    ? readPrChanges(repoRoot, { base: flags.base, head: flags.head })
    : { diffReliable: false, changes: [] };

  if (flags.preplan) {
    const docsOnly = isDocsOnlyPr(eventName, diffReliable, changes);
    emitGithubOutputs({ docs_only: String(docsOnly), mode: docsOnly ? "docs-only" : "" });
    if (docsOnly) {
      emitStepSummary(
        { mode: "docs-only", reason: "docs-only-markdown", config: "", files: [], needsFfmpeg: false },
        eventName,
        changes.length,
      );
    }
    console.log(JSON.stringify({ docsOnly, eventName, diffReliable, changedCount: changes.length }));
    return;
  }

  const fastTests = eventName === "pull_request" && diffReliable && changes.length > 0
    ? listVitestFiles("vitest.fast.config.ts")
    : new Set<string>();
  const fullTests = eventName === "pull_request" && diffReliable && changes.length > 0
    ? listVitestFiles("vitest.config.ts")
    : new Set<string>();

  const result = planCi({
    eventName,
    diffReliable,
    changes,
    fastTests,
    fullTests,
    readSource: (rel) => readFileSync(path.join(repoRoot, rel), "utf8"),
  });

  if (flags.githubOutput) {
    const filesPath = process.env.CI_TARGETED_FILES_PATH || path.join(process.env.RUNNER_TEMP || "/tmp", "ci-targeted-files.txt");
    writeFileSync(filesPath, result.files.length ? `${result.files.join("\n")}\n` : "", "utf8");
    emitGithubOutputs({
      mode: result.mode,
      reason: result.reason,
      config: result.config,
      needs_ffmpeg: String(result.needsFfmpeg),
      files_path: filesPath,
      file_count: String(result.files.length),
    });
    emitStepSummary(result, eventName, changes.length);
  }
  console.log(JSON.stringify(result));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
