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
const SKIP_DIR_RE = /(?:^|\/)(?:dist|types|node_modules|\.astro)\//;
const NEW_URL_RE = /new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)/g;
const REPO_PATH_RE = /["']((?:docs|website|packages|scripts)\/[A-Za-z0-9._/-]+\.(?:md|css|astro|ts|tsx|js|mjs|json|svg))["']/g;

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
const LANDING_MEDIA_TEST = "packages/builder/scripts/landing-media-verify.test.ts";
const PLANNER_FIXTURE_TESTS = new Set([
  "scripts/ci-plan.test.ts",
  "scripts/ci-impact.test.ts",
  "scripts/test-plan.test.ts",
]);

function isAllSkippedInDefaultCi(source: string): boolean {
  if (!BROWSER_SOURCE_RE.test(source) && !OPT_IN_SOURCE_RE.test(source)) return false;
  // Parse with TypeScript AST to distinguish unconditional test()/it() calls from skipIf/skip-only files.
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
  const raw = execFileSync("git", ["ls-files", "packages", "scripts", "website", "docs"], {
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
  const addEdge = (dep: string, importer: string): void => {
    let set = reverseGraph.get(dep);
    if (!set) {
      set = new Set();
      reverseGraph.set(dep, set);
    }
    set.add(importer);
  };

  const skippedDefaultTests = new Map<string, "browser" | "opt-in">();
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
    for (const match of src.matchAll(NEW_URL_RE)) {
      const rel = match[1];
      if (!rel || !rel.startsWith(".")) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), rel));
      if (allSet.has(target)) addEdge(target, file);
    }
    if (fullTests.has(file) && !PLANNER_FIXTURE_TESTS.has(file)) {
      for (const match of src.matchAll(REPO_PATH_RE)) {
        const target = match[1];
        if (target && allSet.has(target)) addEdge(target, file);
      }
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

    const addCandidate = (file: string): void => {
      if (isBrowserTestPath(file)) {
        if (fullTests.has(file)) browserFiles.add(file);
        return;
      }
      const skipKind = skippedDefaultTests.get(file);
      if (skipKind === "browser") {
        browserFiles.add(file);
        return;
      }
      if (skipKind === "opt-in") {
        optInFiles.add(file);
        return;
      }
      if (fastTests.has(file)) fastFiles.add(file);
    };

    for (const p of paths) {
      if (isDocsOnlyPath(p)) continue;

      if (/^docs\/cities\/.+\.md$/.test(p)) {
        for (const testFile of CITY_DOCS_TESTS) addCandidate(testFile);
        for (const reached of reachableFrom(p)) addCandidate(reached);
        continue;
      }

      if (p === ".github/workflows/pages.yml") {
        addCandidate("scripts/workflows.test.ts");
        addCandidate("scripts/pages-release-marker.test.ts");
        continue;
      }
      if (p === ".github/workflows/full.yml") {
        addCandidate("scripts/workflows.test.ts");
        continue;
      }

      if (p.startsWith("website/")) {
        for (const testFile of WEBSITE_BASE_TESTS) addCandidate(testFile);
        if (p.startsWith("website/public/landing/")) addCandidate(LANDING_MEDIA_TEST);
        for (const reached of reachableFrom(p)) addCandidate(reached);
        continue;
      }

      if (p.endsWith(".css")) {
        if (p.startsWith("packages/builder/")) {
          addCandidate("packages/builder/styles/stylesheets.test.ts");
          for (const reached of reachableFrom(p)) addCandidate(reached);
          continue;
        }
        if (p.startsWith("packages/ui/src/")) {
          addCandidate("packages/builder/styles/stylesheets.test.ts");
          addCandidate("packages/ui/src/tokens/colors.test.ts");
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
        let hitAny = false;
        for (const reached of reachableFrom(p)) {
          if (isBrowserTestPath(reached)) {
            if (fullTests.has(reached)) browserFiles.add(reached);
            hitAny = true;
            continue;
          }
          const skipKind = skippedDefaultTests.get(reached);
          if (skipKind === "browser") {
            browserFiles.add(reached);
            hitAny = true;
            continue;
          }
          if (skipKind === "opt-in") {
            optInFiles.add(reached);
            hitAny = true;
            continue;
          }
          if (fastTests.has(reached)) {
            fastFiles.add(reached);
            hitAny = true;
          } else if (fullTests.has(reached)) {
            hitAny = true;
          }
        }
        for (const [pattern, testFile] of regressions) {
          if (pattern.test(p)) {
            addCandidate(testFile);
            hitAny = true;
          }
        }
        if (!hitAny) unmapped.push(p);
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
