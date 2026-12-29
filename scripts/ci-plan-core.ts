// Pure CI plan classifier (Node-only, zero external dependencies).
import { affectedScenarios, cityScenarios, longTestSeconds } from "./city-scenarios.ts";

export type CiPlanMode = "docs-only" | "targeted-fast" | "targeted-extended" | "broad";

export interface GitChange {
  readonly status: string;
  readonly path: string;
  readonly oldPath?: string;
}

export interface ScopedImpact {
  readonly fastFiles: readonly string[];
  readonly browserFiles?: readonly string[];
  readonly optInFiles?: readonly string[];
  readonly unmapped?: readonly string[];
}

export interface CiPlanInput {
  readonly eventName: string;
  readonly diffReliable: boolean;
  readonly changes: readonly GitChange[];
  readonly fastTests: ReadonlySet<string>;
  readonly fullTests: ReadonlySet<string>;
  readonly readSource?: (relPath: string) => string;
  readonly resolveImpact?: (paths: readonly string[]) => ScopedImpact | null;
}

export interface CiPlanResult {
  readonly mode: CiPlanMode;
  readonly reason: string;
  readonly config: "" | "vitest.fast.config.ts" | "vitest.config.ts";
  readonly files: readonly string[];
  readonly needsFfmpeg: boolean;
  readonly needsBuilderBuild: boolean;
  readonly needsCliBuild: boolean;
  readonly needsWebsiteBuild: boolean;
  readonly needsDepCheck: boolean;
  readonly lintAll: boolean;
  readonly lintFiles: readonly string[];
  readonly note: string;
}

// docs/cities/*.md is excluded because attribution tests assert on city source notices.
// website/src/content/**/*.md is excluded because Astro builds those pages.
const DOCS_ONLY_PATTERNS: readonly RegExp[] = [
  /^(?:README|CONTRIBUTING|SECURITY|CHANGELOG|AGENTS)\.md$/,
  /^docs\/(?!cities\/).+\.md$/,
];

const BROAD_CONFIG_PATTERNS: readonly RegExp[] = [
  /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.nvmrc)$/,
  /^(?:packages\/[^/]+|website)\/package\.json$/,
  /^(?:tsconfig(?:\.[^/]+)?\.json|vitest(?:\.[^/]+)?\.ts|vite\.config\.[^/]+|eslint\.config\.[^/]+|\.dependency-cruiser\.cjs)$/,
  /^(?:packages\/[^/]+|website)\/(?:tsconfig(?:\.[^/]+)?\.json|vitest(?:\.[^/]+)?\.ts|vite\.config\.[^/]+|astro\.config\.[^/]+)$/,
  /^\.github\/workflows\/ci\.yml$/,
  /^scripts\/(?:ci-plan(?:-core)?|ci-impact|city-scenarios|generated-setup)\.ts$/,
  /^packages\/builder\/scripts\/generated-files\.ts$/,
  /^(?:packages\/registry|packages\/noopolis\/exports|schemas|skills)\//,
  /^packages\/(?:model|builder)\/src\/.+\.json$/,
];

const MAX_TARGETED_FAST_FILES = 150;
const MAX_TARGETED_FAST_WITH_EXTENDED = 40;

const LINTABLE_CODE_RE = /\.[cm]?[jt]sx?$/;
const LINT_ALL_CONFIG_RE = /^(?:eslint\.config\.[^/]+|package\.json|pnpm-lock\.yaml)$/;
const DEP_CHECK_EXTRA_RE = /^(?:\.dependency-cruiser\.cjs|package\.json|pnpm-lock\.yaml|tsconfig(?:\.[^/]+)?\.json|packages\/[^/]+\/(?:package\.json|tsconfig(?:\.[^/]+)?\.json)|website\/(?:package\.json|tsconfig(?:\.[^/]+)?\.json|astro\.config\.[^/]+))$/;
const WEBSITE_BUILD_RE = /^(?:website\/|packages\/builder\/scripts\/(?:landing-[^/]+|builder-freshness)\.ts$)/;

const FFMPEG_TEST_FILES = new Set(["packages/builder/scripts/landing-media-verify.test.ts"]);
const BUILDER_DIST_TEST_FILES = new Set(["packages/noopolis/scripts/folder-package.test.ts"]);
const CLI_DIST_TEST_FILES = new Set(["packages/noopolis/scripts/folder-package.test.ts"]);

export const BROWSER_SOURCE_RE = /NOOPOLIS_PLAYWRIGHT|launchChrome/;
export const OPT_IN_SOURCE_RE = /NOOPOLIS_REAL_RUN|NOOPOLIS_JUMP_CITY|NOOPOLIS_GPU|NOOPOLIS_BENCHMARKS/;

export function isDocsOnlyPath(file: string): boolean {
  return DOCS_ONLY_PATTERNS.some((pattern) => pattern.test(file));
}

export function isBroadConfigPath(file: string): boolean {
  return BROAD_CONFIG_PATTERNS.some((pattern) => pattern.test(file));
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
    needsWebsiteBuild: false,
    needsDepCheck: false,
    lintAll: false,
    lintFiles: [],
    note: "",
  };
}

const LONG_MACHINE_SECONDS = 360;

/** In broad mode the extended files leave the gate and run beside the shards, one group per machine.
 * Files that need FFmpeg or a built package stay in the gate, where those are prepared. */
export function splitLongFiles(plan: CiPlanResult): { gate: readonly string[]; long: readonly (readonly string[])[] } {
  if (plan.mode !== "broad") return { gate: plan.files, long: [] };
  const inGate = (file: string) => [FFMPEG_TEST_FILES, BUILDER_DIST_TEST_FILES, CLI_DIST_TEST_FILES].some((set) => set.has(file));
  const seconds = (file: string) => longTestSeconds[file] ?? 120;
  const machines: { files: string[]; seconds: number }[] = [];
  for (const file of plan.files.filter((f) => !inGate(f)).sort((a, b) => seconds(b) - seconds(a))) {
    const free = machines.find((machine) => machine.seconds + seconds(file) <= LONG_MACHINE_SECONDS);
    if (free) {
      free.files.push(file);
      free.seconds += seconds(file);
    } else machines.push({ files: [file], seconds: seconds(file) });
  }
  return { gate: plan.files.filter(inGate), long: machines.map(({ files }) => files) };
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
  const allChangedPaths = [...new Set(paths)].sort();
  const hasNonAdditive = input.changes.some((c) => c.status !== "A" && c.status !== "M");
  const hasDeletedOrRenamedSource = input.changes.some(
    (c) =>
      c.status !== "A" &&
      c.status !== "M" &&
      (LINTABLE_CODE_RE.test(c.path) || (c.oldPath !== undefined && LINTABLE_CODE_RE.test(c.oldPath))),
  );
  const needsWebsiteBuild = reliablePr
    ? allChangedPaths.some((f) => WEBSITE_BUILD_RE.test(f))
    : false;
  const lintFiles = reliablePr
    ? additivePaths.filter((f) => isSafeRelativeTestPath(f) && LINTABLE_CODE_RE.test(f))
    : [];
  const lintAll = !reliablePr || allChangedPaths.some((f) => LINT_ALL_CONFIG_RE.test(f));
  const needsDepCheck =
    !reliablePr ||
    hasNonAdditive ||
    allChangedPaths.some((f) => LINTABLE_CODE_RE.test(f) || DEP_CHECK_EXTRA_RE.test(f));

  const broad = (reason: string): CiPlanResult => ({
    mode: "broad",
    reason,
    config: extraExtendedFiles.length ? "vitest.config.ts" : "",
    files: extraExtendedFiles,
    needsFfmpeg: extraExtendedFiles.some((f) => FFMPEG_TEST_FILES.has(f)),
    needsBuilderBuild:
      needsWebsiteBuild || hasDeletedOrRenamedSource || extraExtendedFiles.some((f) => BUILDER_DIST_TEST_FILES.has(f)),
    needsCliBuild: extraExtendedFiles.some((f) => CLI_DIST_TEST_FILES.has(f)),
    needsWebsiteBuild,
    needsDepCheck,
    lintAll,
    lintFiles: lintAll ? [] : lintFiles,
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

  if (!firstNonTest) {
    if (browserFiles[0]) return broad(`browser-test-nightly-only:${browserFiles[0]}`);
    if (optInFiles[0]) return broad(`opt-in-test:${optInFiles[0]}`);
    const hasExtended = extraExtendedFiles.length > 0;
    return {
      mode: hasExtended ? "targeted-extended" : "targeted-fast",
      reason: hasExtended ? "test-only-extended" : "test-only-fast",
      config: hasExtended ? "vitest.config.ts" : "vitest.fast.config.ts",
      files: additivePaths,
      needsFfmpeg: additivePaths.some((f) => FFMPEG_TEST_FILES.has(f)),
      needsBuilderBuild: needsWebsiteBuild || additivePaths.some((f) => BUILDER_DIST_TEST_FILES.has(f)),
      needsCliBuild: additivePaths.some((f) => CLI_DIST_TEST_FILES.has(f)),
      needsWebsiteBuild,
      needsDepCheck,
      lintAll,
      lintFiles: lintAll ? [] : lintFiles,
      note: "",
    };
  }

  const broadConfig = additivePaths.find((file) => isBroadConfigPath(file));
  if (broadConfig) return broad(`shared-config:${broadConfig}`);
  if (!input.resolveImpact) return broad(`non-test-or-unmapped:${firstNonTest}`);

  const impact = input.resolveImpact(additivePaths);
  if (!impact) return broad(`non-test-or-unmapped:${firstNonTest}`);
  if (impact.unmapped && impact.unmapped.length > 0) return broad(`unmapped:${impact.unmapped[0]}`);

  const scopedFast = [...new Set(impact.fastFiles.filter((f) => isSafeRelativeTestPath(f) && input.fastTests.has(f)))].sort();
  const mergedBrowser = [...new Set([...browserFiles, ...(impact.browserFiles ?? [])])].sort();
  const mergedOptIn = [...new Set([...optInFiles, ...(impact.optInFiles ?? [])])].sort();
  const scopedNote = buildCoverageNote(mergedBrowser, mergedOptIn);

  if (scopedFast.length === 0 && extraExtendedFiles.length === 0) {
    return { ...broad("no-runnable-tests"), note: scopedNote };
  }
  const fastCap = extraExtendedFiles.length > 0 ? MAX_TARGETED_FAST_WITH_EXTENDED : MAX_TARGETED_FAST_FILES;
  if (scopedFast.length > fastCap) {
    return { ...broad(`impact-too-broad:${scopedFast.length}`), note: scopedNote };
  }

  const targetFiles = [...new Set([...scopedFast, ...extraExtendedFiles])].sort();
  const hasExtended = extraExtendedFiles.length > 0;
  return {
    mode: hasExtended ? "targeted-extended" : "targeted-fast",
    reason: hasExtended ? "scoped-extended" : "scoped-fast",
    config: hasExtended ? "vitest.config.ts" : "vitest.fast.config.ts",
    files: targetFiles,
    needsFfmpeg: targetFiles.some((f) => FFMPEG_TEST_FILES.has(f)),
    needsBuilderBuild: needsWebsiteBuild || targetFiles.some((f) => BUILDER_DIST_TEST_FILES.has(f)),
    needsCliBuild: targetFiles.some((f) => CLI_DIST_TEST_FILES.has(f)),
    needsWebsiteBuild,
    needsDepCheck,
    lintAll,
    lintFiles: lintAll ? [] : lintFiles,
    note: scopedNote,
  };
}
