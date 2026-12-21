// Shared freshness guard for packages/builder/dist used by both website packaging and landing media capture.
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const defaultBuilderRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "types", "__snapshots__"]);
const SKIP_FILES = /(?:(?:\.test\.tsx?|-test-support\.ts|\.snap)$|^(?:registry|project-check-payload)\.json$)/;
const DEFAULT_REBUILD_HINT = "pnpm --filter '@noopolis/builder...' build";

function newestSourceFile(root: string): { file: string; mtimeMs: number } | null {
  if (!existsSync(root)) return null;
  const info = statSync(root);
  if (info.isFile()) {
    return SKIP_FILES.test(path.basename(root)) ? null : { file: root, mtimeMs: info.mtimeMs };
  }
  if (!info.isDirectory()) return null;
  let newest: { file: string; mtimeMs: number } | null = null;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    if (entry.isFile() && SKIP_FILES.test(entry.name)) continue;
    const candidate = newestSourceFile(path.join(root, entry.name));
    if (candidate && (!newest || candidate.mtimeMs > newest.mtimeMs)) newest = candidate;
  }
  return newest;
}

/** Resolve builder dist from an explicit isolated env override or the default packages/builder/dist. */
export function resolveBuilderDist(
  envVar: "NOOPOLIS_DIST" | "NOOPOLIS_BUILDER_DIST",
  root = defaultBuilderRoot,
): string {
  const override = process.env[envVar];
  return override ? path.resolve(override) : path.join(root, "dist");
}

/**
 * Runtime inputs that affect packages/builder/dist: source, styles, models (.glb), textures (.ktx2),
 * static public assets, workspace packages, registry city maps, and exported CLI harness files.
 * Capture/reel scripts under packages/builder/scripts/ are excluded so order/waypoint/clock/hold edits
 * do not force a renderer rebuild.
 */
export function defaultBuilderSourceRoots(root = defaultBuilderRoot): string[] {
  const packagesDir = path.dirname(root);
  return [
    path.join(root, "src"),
    path.join(root, "styles"),
    path.join(root, "public"),
    path.join(root, "index.html"),
    path.join(root, "vite.config.ts"),
    path.join(root, "package.json"),
    path.join(packagesDir, "model", "src"),
    path.join(packagesDir, "ui", "src"),
    path.join(packagesDir, "registry"),
    path.join(packagesDir, "noopolis", "exports"),
  ];
}

function displaySourcePath(file: string, baseDir: string): string {
  const rel = path.relative(baseDir, file);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) return rel.split(path.sep).join("/");
  return path.basename(file);
}

/** Fails fast if builder dist is missing or older than any non-test runtime input file. */
export function assertFreshBuilderBuild(
  distDir = path.join(defaultBuilderRoot, "dist"),
  sourceRoots: readonly string[] = defaultBuilderSourceRoots(),
  options: { repoRoot?: string; rebuildHint?: string } = {},
): void {
  const rebuildHint = options.rebuildHint ?? DEFAULT_REBUILD_HINT;
  const indexPath = path.join(distDir, "index.html");
  if (!existsSync(indexPath)) {
    throw Error(`Build the builder first: ${rebuildHint}`);
  }
  const distMtime = statSync(indexPath).mtimeMs;
  let newest: { file: string; mtimeMs: number } | null = null;
  for (const root of sourceRoots) {
    const found = newestSourceFile(root);
    if (found && (!newest || found.mtimeMs > newest.mtimeMs)) newest = found;
  }
  if (newest && newest.mtimeMs > distMtime) {
    const baseDir = options.repoRoot ?? path.resolve(defaultBuilderRoot, "../..");
    const label = displaySourcePath(newest.file, baseDir);
    throw Error(`Builder dist is stale (${label} is newer than dist/index.html). Rebuild first: ${rebuildHint}`);
  }
}
