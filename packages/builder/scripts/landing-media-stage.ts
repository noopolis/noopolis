// CLI parsing and transactional media/report staging for landing slideshow capture and verification.
import { randomBytes } from "node:crypto";
import { copyFile, lstat, mkdir, open, realpath, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

export const SHOT_MEDIA_EXTENSIONS = ["avif", "webp", "webm", "mp4"] as const;
const SAFE_SHOT_ID = /^[a-z0-9][a-z0-9-]*$/;
const SAFE_FILE_NAME = /^[a-z0-9][a-z0-9._-]*$/;
const COMMIT_LOCK_NAME = ".landing-media-commit.lock";

export interface StagedShotCommit {
  readonly stagingDir: string;
  readonly shotId: string;
}

export interface StagedArtifactCommit {
  readonly srcPath: string;
  readonly destName: string;
}

export type CaptureCliMode = "help" | "list" | "validate" | "dry-run" | "preview" | "record";

export interface CaptureCliOptions {
  readonly mode: CaptureCliMode;
  readonly json: boolean;
  readonly check: boolean;
  readonly includeExamples: boolean;
  readonly shotIds: readonly string[] | null;
  readonly outDir: string;
  readonly scratchDir: string;
  readonly port: number;
}

export interface CheckCliOptions {
  readonly help: boolean;
  readonly includeExamples: boolean;
  readonly shotIds: readonly string[] | null;
  readonly mediaDir: string;
  readonly scratchDir: string;
}

function appendShotArg(target: string[], rawValue: string): void {
  const parts = rawValue.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) throw Error("Empty --shot value. Pass one or more comma-separated shot IDs.");
  target.push(...parts);
}

function takeFlagValue(argv: readonly string[], index: number, flag: string): string {
  const next = argv[index + 1];
  if (!next || next.startsWith("-")) throw Error(`Missing value after ${flag}.`);
  return next;
}

/** Parses CLI flags for capture-landing-media.ts and rejects unknown options or invalid ports. */
export function parseCaptureCliArgs(
  argv: readonly string[],
  defaults: { readonly outDir: string; readonly scratchDir: string; readonly port: number },
): CaptureCliOptions {
  let help = false, list = false, validate = false, dryRun = false, preview = false;
  let json = false, check = false, includeExamples = false, sawShotFlag = false;
  let outDir = defaults.outDir, scratchDir = defaults.scratchDir, port = defaults.port;
  const requestedShots: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--list") list = true;
    else if (arg === "--validate") validate = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--preview" || arg === "--scout") preview = true;
    else if (arg === "--json") json = true;
    else if (arg === "--check") check = true;
    else if (arg === "--examples") includeExamples = true;
    else if (arg.startsWith("--shot=")) { sawShotFlag = true; appendShotArg(requestedShots, arg.slice(7)); }
    else if (arg === "--shot") { sawShotFlag = true; appendShotArg(requestedShots, takeFlagValue(argv, i++, "--shot")); }
    else if (arg.startsWith("--scratch=")) {
      const value = arg.slice(10).trim();
      if (!value) throw Error("Empty --scratch directory.");
      scratchDir = path.resolve(value);
    } else if (arg === "--scratch") {
      scratchDir = path.resolve(takeFlagValue(argv, i++, "--scratch"));
    } else if (arg.startsWith("--out=")) {
      const value = arg.slice(6).trim();
      if (!value) throw Error("Empty --out directory.");
      outDir = path.resolve(value);
    } else if (arg === "--out") {
      outDir = path.resolve(takeFlagValue(argv, i++, "--out"));
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.slice(7));
    } else if (arg === "--port") {
      port = Number(takeFlagValue(argv, i++, "--port"));
    } else {
      throw Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Error("Use a free landing capture port above 1023 (1024..65535).");
  }

  const mode: CaptureCliMode = help ? "help" : list ? "list" : validate ? "validate" : dryRun ? "dry-run" : preview ? "preview" : "record";
  return { mode, json, check, includeExamples, shotIds: sawShotFlag ? requestedShots : null, outDir, scratchDir, port };
}

/** Parses CLI flags for check-landing-media.ts and rejects unknown options. */
export function parseCheckCliArgs(
  argv: readonly string[],
  defaults: { readonly mediaDir: string; readonly scratchDir: string },
): CheckCliOptions {
  let help = false, includeExamples = false, sawShotFlag = false;
  let mediaDir = defaults.mediaDir, scratchDir = defaults.scratchDir;
  const requestedShots: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--examples") includeExamples = true;
    else if (arg.startsWith("--shot=")) { sawShotFlag = true; appendShotArg(requestedShots, arg.slice(7)); }
    else if (arg === "--shot") { sawShotFlag = true; appendShotArg(requestedShots, takeFlagValue(argv, i++, "--shot")); }
    else if (arg.startsWith("--media=")) {
      const value = arg.slice(8).trim();
      if (!value) throw Error("Empty --media directory.");
      mediaDir = path.resolve(value);
    } else if (arg === "--media") {
      mediaDir = path.resolve(takeFlagValue(argv, i++, "--media"));
    } else if (arg.startsWith("--scratch=")) {
      const value = arg.slice(10).trim();
      if (!value) throw Error("Empty --scratch directory.");
      scratchDir = path.resolve(value);
    } else if (arg === "--scratch") {
      scratchDir = path.resolve(takeFlagValue(argv, i++, "--scratch"));
    } else {
      throw Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  return { help, includeExamples, shotIds: sawShotFlag ? requestedShots : null, mediaDir, scratchDir };
}

function assertSafeShotId(shotId: string): void {
  if (!SAFE_SHOT_ID.test(shotId)) {
    throw Error(`Unsafe shot ID "${shotId}". Use lowercase letters, digits and hyphens only.`);
  }
}

function assertSafeFileName(fileName: string): void {
  if (!SAFE_FILE_NAME.test(fileName) || fileName.includes("..")) {
    throw Error(`Unsafe artifact filename "${fileName}".`);
  }
}

async function canonicalPath(target: string): Promise<string> {
  const resolved = path.resolve(target);
  return realpath(resolved).catch(() => resolved);
}

function pathsOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  const relAB = path.relative(a, b);
  const relBA = path.relative(b, a);
  return (!relAB.startsWith("..") && !path.isAbsolute(relAB)) || (!relBA.startsWith("..") && !path.isAbsolute(relBA));
}

async function acquireCommitLock(dir: string): Promise<() => Promise<void>> {
  const lockPath = path.join(dir, COMMIT_LOCK_NAME);
  let handle;
  try {
    handle = await open(lockPath, "wx");
    await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }) + "\n", "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") {
      throw Error(`Another landing media promotion is already in progress in ${dir} (lock: ${COMMIT_LOCK_NAME}).`);
    }
    throw error;
  } finally {
    await handle?.close();
  }
  return async () => {
    await rm(lockPath, { force: true });
  };
}

/** Creates an isolated per-shot staging directory under scratchDir so production media is never touched mid-encode. */
export async function stageShotOutputDir(scratchDir: string, shotId: string): Promise<string> {
  assertSafeShotId(shotId);
  const stagingDir = path.join(path.resolve(scratchDir), "staging", shotId);
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(stagingDir, { recursive: true });
  return stagingDir;
}

interface PlannedFile {
  readonly srcPath: string;
  readonly tmpPath: string;
  readonly backupPath: string;
  readonly finalPath: string;
  hadOriginal: boolean;
}

async function executeTransactionalCommit(
  plan: readonly PlannedFile[],
  lockDirs: readonly string[],
): Promise<readonly string[]> {
  const uniqueDirs = [...new Set(lockDirs)];
  for (const dir of uniqueDirs) await mkdir(dir, { recursive: true });
  const releases: (() => Promise<void>)[] = [];
  try {
    for (const dir of uniqueDirs) releases.push(await acquireCommitLock(dir));
  } catch (error) {
    await Promise.all(releases.map((release) => release()));
    throw error;
  }

  const copiedTemps: PlannedFile[] = [];
  const backedUp: PlannedFile[] = [];
  const promoted: PlannedFile[] = [];
  try {
    for (const entry of plan) {
      await copyFile(entry.srcPath, entry.tmpPath);
      copiedTemps.push(entry);
    }
    for (const entry of plan) {
      const existing = await lstat(entry.finalPath).catch(() => null);
      if (existing) {
        await rename(entry.finalPath, entry.backupPath);
        entry.hadOriginal = true;
        backedUp.push(entry);
      }
    }
    for (const entry of plan) {
      await rename(entry.tmpPath, entry.finalPath);
      promoted.push(entry);
    }
    await Promise.all(backedUp.map((entry) => rm(entry.backupPath, { force: true })));
    return plan.map((entry) => entry.finalPath);
  } catch (error) {
    for (let i = promoted.length - 1; i >= 0; i--) {
      const entry = promoted[i]!;
      if (entry.hadOriginal) await rename(entry.backupPath, entry.finalPath).catch(() => {});
      else await rm(entry.finalPath, { force: true }).catch(() => {});
    }
    const promotedSet = new Set(promoted);
    for (let i = backedUp.length - 1; i >= 0; i--) {
      const entry = backedUp[i]!;
      if (!promotedSet.has(entry)) await rename(entry.backupPath, entry.finalPath).catch(() => {});
    }
    await Promise.all(copiedTemps.map((entry) => rm(entry.tmpPath, { force: true })));
    throw error;
  } finally {
    await Promise.all(releases.map((release) => release()));
  }
}

async function buildMediaPlan(
  shots: readonly StagedShotCommit[],
  outDir: string,
  runId: string,
): Promise<{ readonly resolvedOut: string; readonly entries: readonly PlannedFile[] }> {
  if (shots.length === 0) throw Error("No staged shots provided to commit.");
  const seenShots = new Set<string>();
  const resolvedOut = await canonicalPath(outDir);
  const entries: PlannedFile[] = [];

  for (const shot of shots) {
    assertSafeShotId(shot.shotId);
    if (seenShots.has(shot.shotId)) throw Error(`Duplicate shot ID in staged commit batch: ${shot.shotId}`);
    seenShots.add(shot.shotId);
    const resolvedStaging = await canonicalPath(shot.stagingDir);
    if (pathsOverlap(resolvedStaging, resolvedOut)) {
      throw Error(`Staging directory (${resolvedStaging}) must not equal or overlap destination (${resolvedOut}).`);
    }
    for (const ext of SHOT_MEDIA_EXTENSIONS) {
      const name = `${shot.shotId}.${ext}`;
      const srcPath = path.join(resolvedStaging, name);
      const info = await stat(srcPath).catch(() => null);
      if (!info || !info.isFile() || info.size <= 0) {
        throw Error(`Staged media file is missing or empty: ${name}`);
      }
      entries.push({
        srcPath,
        tmpPath: path.join(resolvedOut, `.${name}.stage-${runId}`),
        backupPath: path.join(resolvedOut, `.${name}.bak-${runId}`),
        finalPath: path.join(resolvedOut, name),
        hadOriginal: false,
      });
    }
  }
  return { resolvedOut, entries };
}

/**
 * Promotes staged shot media and scratch artifacts (traces, contact sheet, media report) as one atomic
 * transaction. If any file in either destination fails to stage or promote, all prior media and scratch
 * traces/reports are rolled back byte-identical.
 */
export async function commitStagedCaptureBatch(
  shots: readonly StagedShotCommit[],
  outDir: string,
  artifacts: readonly StagedArtifactCommit[],
  scratchDir: string,
): Promise<readonly string[]> {
  const runId = `${process.pid}-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const media = await buildMediaPlan(shots, outDir, runId);
  const resolvedScratch = await canonicalPath(scratchDir);
  const seenNames = new Set<string>();
  const artifactEntries: PlannedFile[] = [];

  for (const item of artifacts) {
    assertSafeFileName(item.destName);
    if (seenNames.has(item.destName)) throw Error(`Duplicate staged artifact filename: ${item.destName}`);
    seenNames.add(item.destName);
    const resolvedSrc = await canonicalPath(item.srcPath);
    const finalPath = path.join(resolvedScratch, item.destName);
    if (resolvedSrc === finalPath) {
      throw Error(`Staged artifact (${resolvedSrc}) must not equal destination (${finalPath}).`);
    }
    const info = await stat(resolvedSrc).catch(() => null);
    if (!info || !info.isFile() || info.size <= 0) {
      throw Error(`Staged artifact file is missing or empty: ${item.destName}`);
    }
    artifactEntries.push({
      srcPath: resolvedSrc,
      tmpPath: path.join(resolvedScratch, `.${item.destName}.stage-${runId}`),
      backupPath: path.join(resolvedScratch, `.${item.destName}.bak-${runId}`),
      finalPath,
      hadOriginal: false,
    });
  }

  const lockDirs = artifactEntries.length > 0 ? [media.resolvedOut, resolvedScratch] : [media.resolvedOut];
  return executeTransactionalCommit([...media.entries, ...artifactEntries], lockDirs);
}

/** Promotes a batch of staged shots into outDir transactionally with rollback on any failure. */
export async function commitStagedMediaBatch(
  shots: readonly StagedShotCommit[],
  outDir: string,
): Promise<readonly string[]> {
  const runId = `${process.pid}-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const media = await buildMediaPlan(shots, outDir, runId);
  return executeTransactionalCommit(media.entries, [media.resolvedOut]);
}

/** Promotes one staged shot into outDir transactionally with rollback on any failure. */
export async function commitStagedShotMedia(
  stagingDir: string,
  outDir: string,
  shotId: string,
): Promise<readonly string[]> {
  return commitStagedMediaBatch([{ stagingDir, shotId }], outDir);
}
