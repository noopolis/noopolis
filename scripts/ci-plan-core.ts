// Pure CI plan classifier (Node-only, zero external dependencies).
import { affectedScenarios, cityScenarios } from "./city-scenarios.ts";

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
  readonly needsBuilderBuild: boolean;
  readonly needsCliBuild: boolean;
  readonly note: string;
}

const DOCS_ONLY_PATTERNS: readonly RegExp[] = [
  /^(?:README|CONTRIBUTING|SECURITY|CHANGELOG|AGENTS)\.md$/,
  /^docs\/.+\.md$/,
  /^website\/src\/content\/.+\.md$/,
];

const FFMPEG_TEST_FILES = new Set(["packages/builder/scripts/landing-media-verify.test.ts"]);
const BUILDER_DIST_TEST_FILES = new Set(["packages/noopolis/scripts/folder-package.test.ts"]);
const CLI_DIST_TEST_FILES = new Set(["packages/noopolis/scripts/folder-package.test.ts"]);

const BROWSER_SOURCE_RE = /NOOPOLIS_PLAYWRIGHT|launchChrome/;
const OPT_IN_SOURCE_RE = /NOOPOLIS_REAL_RUN|NOOPOLIS_JUMP_CITY|NOOPOLIS_GPU|NOOPOLIS_BENCHMARKS/;

export function isDocsOnlyPath(file: string): boolean {
  return DOCS_ONLY_PATTERNS.some((pattern) => pattern.test(file));
}

export function isBrowserTestPath(file: string): boolean {
  return file.includes("-browser.test.");
}

export function isSafeRelativeTestPath(file: string): boolean {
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

export function docsOnlyPlan(): CiPlanResult {
  return {
    mode: "docs-only",
    reason: "docs-only-markdown",
    config: "",
    files: [],
    needsFfmpeg: false,
    needsBuilderBuild: false,
    needsCliBuild: false,
    note: "",
  };
}

function buildCoverageNote(browserFiles: readonly string[], optInFiles: readonly string[]): string {
  const notes: string[] = [];
  if (browserFiles.length > 0) {
    notes.push(
      `Browser tests (${browserFiles.join(", ")}) are excluded from fast PR shards and run in nightly Full verify (full.yml).`,
    );
  }
  if (optInFiles.length > 0) {
    notes.push(
      `Opt-in tests (${optInFiles.join(", ")}) stay disabled in default CI; running broad fast tier instead of skipping silently.`,
    );
  }
  return notes.join(" ");
}

export function planCi(input: CiPlanInput): CiPlanResult {
  const reliablePr = input.eventName === "pull_request" && input.diffReliable;
  const additivePaths = reliablePr
    ? [...new Set(input.changes.filter((c) => c.status === "A" || c.status === "M").map((c) => c.path))].sort()
    : [];

  const browserFiles: string[] = [];
  const optInFiles: string[] = [];
  const extraExtendedFiles: string[] = [];

  // Only a reliable diff can rule out a replay. Check removed inputs too.
  const paths = input.changes.flatMap(c => c.oldPath ? [c.oldPath, c.path] : [c.path]);
  const scenarios = reliablePr && paths.length ? affectedScenarios(paths) : cityScenarios;
  for (const file of [...new Set([...additivePaths, ...scenarios])].sort()) {
    if (!isSafeRelativeTestPath(file)) continue;
    const isBrowserPath = isBrowserTestPath(file);
    const inFull = input.fullTests.has(file);
    // Like test-plan.ts, only scan product suites. Repo tooling quotes these flags in fixtures.
    const productTest = file.startsWith("packages/") || file.startsWith("website/");
    const source = inFull && productTest ? input.readSource?.(file) ?? "" : "";
    if (isBrowserPath || (inFull && BROWSER_SOURCE_RE.test(source))) {
      browserFiles.push(file);
      continue;
    }
    if (inFull && OPT_IN_SOURCE_RE.test(source)) {
      optInFiles.push(file);
      continue;
    }
    if (inFull && !input.fastTests.has(file)) {
      extraExtendedFiles.push(file);
    }
  }

  const coverageNote = buildCoverageNote(browserFiles, optInFiles);

  const broad = (reason: string): CiPlanResult => ({
    mode: "broad",
    reason,
    config: extraExtendedFiles.length ? "vitest.config.ts" : "",
    files: extraExtendedFiles,
    needsFfmpeg: extraExtendedFiles.some((f) => FFMPEG_TEST_FILES.has(f)),
    needsBuilderBuild: extraExtendedFiles.some((f) => BUILDER_DIST_TEST_FILES.has(f)),
    needsCliBuild: extraExtendedFiles.some((f) => CLI_DIST_TEST_FILES.has(f)),
    note: coverageNote,
  });

  if (input.eventName !== "pull_request") return broad(`event:${input.eventName || "unknown"}`);
  if (!input.diffReliable) return broad("diff-unreliable");
  if (input.changes.length === 0) return broad("empty-diff");
  if (isDocsOnlyPr(input.eventName, input.diffReliable, input.changes)) return docsOnlyPlan();

  for (const change of input.changes) {
    if (change.status !== "A" && change.status !== "M") {
      return broad(`non-additive-change:${change.status}:${change.path}`);
    }
    if (!isSafeRelativeTestPath(change.path)) return broad("unsafe-path");
  }

  let firstNonTest: string | undefined;
  for (const file of additivePaths) {
    if (!input.fullTests.has(file) && !isBrowserTestPath(file)) {
      firstNonTest = file;
      break;
    }
  }
  if (firstNonTest) return broad(`non-test-or-unmapped:${firstNonTest}`);
  if (browserFiles[0]) return broad(`browser-test-nightly-only:${browserFiles[0]}`);
  if (optInFiles[0]) return broad(`opt-in-test:${optInFiles[0]}`);

  const hasExtended = extraExtendedFiles.length > 0;
  return {
    mode: hasExtended ? "targeted-extended" : "targeted-fast",
    reason: hasExtended ? "test-only-extended" : "test-only-fast",
    config: hasExtended ? "vitest.config.ts" : "vitest.fast.config.ts",
    files: additivePaths,
    needsFfmpeg: additivePaths.some((f) => FFMPEG_TEST_FILES.has(f)),
    needsBuilderBuild: additivePaths.some((f) => BUILDER_DIST_TEST_FILES.has(f)),
    needsCliBuild: additivePaths.some((f) => CLI_DIST_TEST_FILES.has(f)),
    note: "",
  };
}
