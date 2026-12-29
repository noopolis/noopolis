// Static impact resolver for PR CI test scoping (used post-install by scripts/ci-plan.ts).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  BROWSER_SOURCE_RE,
  OPT_IN_SOURCE_RE,
  isBrowserTestPath,
  isDocsOnlyPath,
  type ScopedImpact,
} from "./ci-plan-core.ts";
import { regressions } from "./test-plan.ts";

interface PackageManifest {
  readonly name?: string;
  readonly exports?: Record<string, string | Record<string, string>>;
  readonly imports?: Record<string, string | Record<string, string>>;
}

const CODE_FILE_RE = /\.[cm]?[jt]sx?$/;
const BROWSER_HELPER_RE = /(?:-browser-test-support|-driver)\.ts$/;
const SKIP_DIR_RE = /(?:^|\/)(?:dist|types|node_modules|\.astro)(?:\/|$)/;
const DISK_API_RE = /\b(?:readdir(?:Sync)?|readFile(?:Sync)?|glob(?:Sync)?|execFile(?:Sync)?|spawn(?:Sync)?)\b/;
const TREE_WALK_RE = /\b(?:readdir(?:Sync)?|glob(?:Sync)?)\b/;
const REL_PATH_RE = /["'`](\.\.?\/[A-Za-z0-9._/-]*)(\$\{|["'`])/g;
const REPO_PATH_RE = /["'`]((?:docs|website|packages|scripts|schemas|skills|\.github)\/[A-Za-z0-9._/-]+)(\$\{|["'`])/g;

const WORKSPACE_DIRS = ["packages/model", "packages/ui", "packages/builder", "packages/noopolis"] as const;
const WEBSITE_BASE_TESTS = [
  "website/src/scripts/landing-slideshow.test.ts",
  "scripts/website-builder-assets.test.ts",
  "packages/builder/scripts/landing-shots.test.ts",
] as const;
const CITY_DOCS_TESTS = [
  "packages/builder/scripts/shipping-notices.test.ts",
  "packages/builder/scripts/city-map-bake-pompeii-plan.test.ts",
] as const;
const WORKFLOW_TESTS: Readonly<Record<string, readonly string[]>> = {
  ".github/workflows/pages.yml": ["scripts/workflows.test.ts", "scripts/pages-release-marker.test.ts"],
  ".github/workflows/full.yml": ["scripts/workflows.test.ts"],
  ".github/workflows/pr-text.yml": ["scripts/workflows.test.ts", "scripts/commit-policy.test.ts"],
};

function addToMapSet(map: Map<string, Set<string>>, key: string, value: string): void {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(value);
}
const PLANNER_FIXTURE_TESTS = new Set([
  "scripts/ci-plan.test.ts",
  "scripts/ci-plan-long.test.ts",
  "scripts/ci-impact.test.ts",
  "scripts/test-plan.test.ts",
]);

function isAllSkippedInDefaultCi(source: string): boolean {
  if (!BROWSER_SOURCE_RE.test(source) && !OPT_IN_SOURCE_RE.test(source)) return false;
  const sf = ts.createSourceFile("test.ts", source, ts.ScriptTarget.Latest, false);
  let hasRunnable = false;
  const visit = (node: ts.Node, inSkippedDescribe: boolean): void => {
    if (hasRunnable) return;
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const isDescribeSkip =
        ts.isCallExpression(expr) &&
        ts.isPropertyAccessExpression(expr.expression) &&
        expr.expression.expression.getText(sf) === "describe" &&
        (expr.expression.name.text === "skipIf" || expr.expression.name.text === "runIf");
      if (isDescribeSkip) {
        ts.forEachChild(node, (child) => visit(child, true));
        return;
      }
      if (!inSkippedDescribe && ts.isIdentifier(expr) && (expr.text === "test" || expr.text === "it")) {
        const optsArg = node.arguments[1];
        const hasSkipProp =
          optsArg !== undefined &&
          ts.isObjectLiteralExpression(optsArg) &&
          optsArg.properties.some((prop) => ts.isPropertyAssignment(prop) && prop.name.getText(sf) === "skip");
        if (!hasSkipProp) {
          hasRunnable = true;
          return;
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, inSkippedDescribe));
  };
  visit(sf, false);
  return !hasRunnable;
}

function listTrackedFiles(repoRoot: string): string[] {
  const raw = execFileSync("git", ["ls-files", "packages", "scripts", "website", "docs", ".github", "schemas", "skills"], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return raw.split("\n").filter((f) => Boolean(f) && !SKIP_DIR_RE.test(f) && existsSync(path.join(repoRoot, f)));
}

function loadWorkspaceMaps(repoRoot: string): {
  exportsByName: Map<string, { dir: string; exports: Record<string, string | Record<string, string>> }>;
  importsByDir: Map<string, Record<string, string | Record<string, string>>>;
} {
  const exportsByName = new Map<string, { dir: string; exports: Record<string, string | Record<string, string>> }>();
  const importsByDir = new Map<string, Record<string, string | Record<string, string>>>();
  for (const dir of WORKSPACE_DIRS) {
    const manifestPath = path.join(repoRoot, dir, "package.json");
    if (!existsSync(manifestPath)) continue;
    const pkg = JSON.parse(readFileSync(manifestPath, "utf8")) as PackageManifest;
    if (pkg.name && pkg.exports) exportsByName.set(pkg.name, { dir, exports: pkg.exports });
    if (pkg.imports) importsByDir.set(dir, pkg.imports);
  }
  return { exportsByName, importsByDir };
}

function resolveExportTarget(entry: string | Record<string, string> | undefined): string | null {
  if (typeof entry === "string") return entry;
  if (!entry) return null;
  const candidate = entry["noopolis-source"] ?? entry.node ?? entry.import ?? entry.default ?? entry.browser;
  return typeof candidate === "string" ? candidate : null;
}

function normalizeDirPrefix(rel: string): string | null {
  const clean = path.posix.normalize(rel).replace(/\/+$/, "");
  if (!clean || clean === "." || clean.startsWith("..")) return null;
  return clean + "/";
}

export function buildRepoImpactResolver(
  repoRoot: string,
  fastTests: ReadonlySet<string>,
  fullTests: ReadonlySet<string>,
): (paths: readonly string[]) => ScopedImpact {
  const allTracked = listTrackedFiles(repoRoot);
  const allSet = new Set(allTracked);
  const codeFiles = allTracked.filter((f) => CODE_FILE_RE.test(f));
  const codeSet = new Set(codeFiles);
  const { exportsByName, importsByDir } = loadWorkspaceMaps(repoRoot);

  // Derive directories strictly from git-tracked files so untracked build outputs (e.g. website/dist) never change plans.
  const trackedDirs = new Set<string>();
  for (const tracked of allTracked) {
    let dir = path.posix.dirname(tracked);
    while (dir && dir !== "." && !trackedDirs.has(dir)) {
      trackedDirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  const isTrackedDir = (rel: string): boolean => trackedDirs.has(rel);

  const resolveFile = (base: string): string | null => {
    if (allSet.has(base)) return base;
    const noExt = base.replace(CODE_FILE_RE, "");
    for (const ext of [".ts", ".tsx", ".js", ".mjs", ".cjs", "/index.ts", "/index.tsx", "/index.js"]) {
      if (codeSet.has(noExt + ext)) return noExt + ext;
    }
    return null;
  };

  const resolveImport = (fromFile: string, spec: string): string | null => {
    if (spec.startsWith(".")) {
      return resolveFile(path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec)));
    }
    if (spec.startsWith("#")) {
      for (const [dir, imports] of importsByDir) {
        if (!fromFile.startsWith(dir + "/")) continue;
        const target = resolveExportTarget(imports[spec]);
        if (target) return resolveFile(path.posix.normalize(path.posix.join(dir, target)));
      }
      return null;
    }
    for (const [name, info] of exportsByName) {
      if (spec === name || spec.startsWith(name + "/")) {
        const sub = spec === name ? "." : "./" + spec.slice(name.length + 1);
        const target = resolveExportTarget(info.exports[sub]);
        if (target) return resolveFile(path.posix.normalize(path.posix.join(info.dir, target)));
      }
    }
    return null;
  };

  const reverseGraph = new Map<string, Set<string>>();
  const addEdge = (dep: string, importer: string): void => addToMapSet(reverseGraph, dep, importer);

  // Maps watched directory prefixes (e.g. "packages/builder/src/") to test readers.
  const dirWatchers = new Map<string, Set<string>>();
  const addDirWatch = (rawDir: string, reader: string): boolean => {
    const prefix = normalizeDirPrefix(rawDir);
    if (!prefix || !isTrackedDir(prefix.slice(0, -1))) return false;
    addToMapSet(dirWatchers, prefix, reader);
    return true;
  };

  const skippedDefaultTests = new Map<string, "browser" | "opt-in">();
  const fallbackDiskGuards = new Set<string>();

  for (const file of codeFiles) {
    const src = readFileSync(path.join(repoRoot, file), "utf8");
    const isProductTest = (file.startsWith("packages/") || file.startsWith("website/")) && fastTests.has(file);
    if (isProductTest && isAllSkippedInDefaultCi(src)) {
      skippedDefaultTests.set(file, BROWSER_SOURCE_RE.test(src) ? "browser" : "opt-in");
    }
    const info = ts.preProcessFile(src, true, true);
    for (const { fileName } of info.importedFiles) {
      const resolved = resolveImport(file, fileName);
      if (resolved) addEdge(resolved, file);
    }
    if (!fastTests.has(file) || PLANNER_FIXTURE_TESTS.has(file) || !DISK_API_RE.test(src)) continue;

    // Strip comments so doc comments never register false watches.
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    let boundRepoDir = false;
    const recordDiskTarget = (candidate: string, isTemplatePrefix: boolean): void => {
      const clean = path.posix.normalize(candidate).replace(/\/+$/, "");
      if (!clean || clean === "." || clean.startsWith("..") || SKIP_DIR_RE.test(clean)) return;
      if (allSet.has(clean)) {
        addEdge(clean, file);
        return;
      }
      if (addDirWatch(clean, file)) {
        boundRepoDir = true;
        return;
      }
      // Only fall back to parent dir for genuine template prefixes like `./pompeii-sources/street-furniture-${id}`.
      if (isTemplatePrefix) {
        const parent = path.posix.dirname(clean);
        if (parent && parent !== "." && addDirWatch(parent, file)) boundRepoDir = true;
      }
    };

    const dirOfFile = path.posix.dirname(file);
    if (/import\.meta\.(?:url|dirname)/.test(stripped)) {
      for (const match of stripped.matchAll(REL_PATH_RE)) {
        const rel = match[1];
        if (rel) recordDiskTarget(path.posix.join(dirOfFile, rel), match[2] === "${");
      }
    }
    for (const match of stripped.matchAll(REPO_PATH_RE)) {
      const rel = match[1];
      if (rel) recordDiskTarget(rel, match[2] === "${");
    }

    // Safety net: any fast test walking directories outside mkdtemp without a resolved repo dir runs on code edits.
    const usesRepoAnchor = /import\.meta\.(?:url|dirname)|repoRoot|\broot\b/.test(stripped);
    const tempOnly = /\bmkdtemp(?:Sync)?\b/.test(stripped) && !usesRepoAnchor;
    if (fastTests.has(file) && !skippedDefaultTests.has(file) && TREE_WALK_RE.test(stripped) && !boundRepoDir && !tempOnly) {
      fallbackDiskGuards.add(file);
    }
  }

  const reachableFrom = (seed: string): string[] => {
    const seen = new Set<string>([seed]);
    const queue = [seed];
    while (queue.length > 0) {
      const cur = queue.pop();
      if (!cur) break;
      for (const next of reverseGraph.get(cur) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return [...seen];
  };

  return (paths: readonly string[]): ScopedImpact => {
    const fastFiles = new Set<string>();
    const browserFiles = new Set<string>();
    const optInFiles = new Set<string>();
    const unmapped: string[] = [];

    const addCandidate = (file: string): boolean => {
      if (isBrowserTestPath(file)) {
        if (fullTests.has(file)) browserFiles.add(file);
        return true;
      }
      const skipKind = skippedDefaultTests.get(file);
      if (skipKind === "browser") {
        browserFiles.add(file);
        return true;
      }
      if (skipKind === "opt-in") {
        optInFiles.add(file);
        return true;
      }
      if (fastTests.has(file)) {
        fastFiles.add(file);
        return true;
      }
      return fullTests.has(file);
    };

    const addDirWatchedFor = (changedPath: string): void => {
      for (const [prefix, readers] of dirWatchers) {
        if (!changedPath.startsWith(prefix)) continue;
        for (const reader of readers) for (const reached of reachableFrom(reader)) addCandidate(reached);
      }
    };

    for (const p of paths) {
      if (isDocsOnlyPath(p)) continue;
      addDirWatchedFor(p);

      if (/^docs\/cities\/.+\.md$/.test(p)) {
        for (const testFile of CITY_DOCS_TESTS) addCandidate(testFile);
        for (const reached of reachableFrom(p)) addCandidate(reached);
        continue;
      }

      const workflowTests = WORKFLOW_TESTS[p];
      if (workflowTests) {
        for (const testFile of workflowTests) addCandidate(testFile);
        continue;
      }

      if (p.startsWith("website/")) {
        for (const testFile of WEBSITE_BASE_TESTS) addCandidate(testFile);
        if (p.startsWith("website/public/landing/")) addCandidate("packages/builder/scripts/landing-media-verify.test.ts");
        for (const reached of reachableFrom(p)) addCandidate(reached);
        continue;
      }

      if (p.endsWith(".css")) {
        if (p.startsWith("packages/builder/")) {
          addCandidate("packages/builder/styles/stylesheets.test.ts");
          for (const reached of reachableFrom(p)) addCandidate(reached);
          continue;
        }
        if (p.startsWith("packages/ui/")) {
          addCandidate("packages/builder/styles/stylesheets.test.ts");
          addCandidate("packages/ui/src/tokens/colors.test.ts");
          for (const testFile of fastTests) if (testFile.startsWith("packages/ui/")) addCandidate(testFile);
          for (const reached of reachableFrom(p)) addCandidate(reached);
          continue;
        }
        unmapped.push(p);
        continue;
      }

      if (fullTests.has(p) || isBrowserTestPath(p)) {
        addCandidate(p);
        continue;
      }

      if (CODE_FILE_RE.test(p)) {
        // Watched directories must never hide an otherwise unknown file from falling back to broad.
        let hitKnown = false;
        const allowBrowserOnly = BROWSER_HELPER_RE.test(p);
        for (const guard of fallbackDiskGuards) addCandidate(guard);
        if (p.startsWith("packages/ui/src/tokens/")) {
          addCandidate("packages/builder/styles/stylesheets.test.ts");
          addCandidate("packages/ui/src/tokens/colors.test.ts");
          hitKnown = true;
        }
        for (const reached of reachableFrom(p)) {
          const isBrowser = isBrowserTestPath(reached) || skippedDefaultTests.get(reached) === "browser";
          addCandidate(reached);
          if ((fastTests.has(reached) && !skippedDefaultTests.has(reached)) || (allowBrowserOnly && isBrowser)) {
            hitKnown = true;
          }
        }
        for (const [pattern, testFile] of regressions) {
          if (pattern.test(p)) {
            addCandidate(testFile);
            hitKnown = true;
          }
        }
        if (!hitKnown) unmapped.push(p);
        continue;
      }

      const directRefs = reachableFrom(p).filter((f) => f !== p);
      if (directRefs.length > 0) {
        for (const reached of directRefs) addCandidate(reached);
        continue;
      }

      unmapped.push(p);
    }

    return {
      fastFiles: [...fastFiles].sort(),
      browserFiles: [...browserFiles].sort(),
      optInFiles: [...optInFiles].sort(),
      unmapped,
    };
  };
}
