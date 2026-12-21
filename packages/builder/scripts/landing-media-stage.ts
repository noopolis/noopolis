// CLI parsing and atomic media staging for landing slideshow capture and verification.
import { copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

export const SHOT_MEDIA_EXTENSIONS = ["avif", "webp", "webm", "mp4"] as const;

export type CaptureCliMode = "help" | "list" | "validate" | "dry-run" | "preview" | "record";

export interface CaptureCliOptions {
  readonly mode: CaptureCliMode;
  readonly json: boolean;
  readonly check: boolean;
  readonly shotIds: readonly string[] | null;
  readonly outDir: string;
  readonly scratchDir: string;
  readonly port: number;
}

export interface CheckCliOptions {
  readonly help: boolean;
  readonly shotIds: readonly string[] | null;
  readonly mediaDir: string;
  readonly scratchDir: string;
}

function appendShotArg(target: string[], rawValue: string): void {
  const parts = rawValue.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) {
    throw Error("Empty --shot value. Pass one or more comma-separated shot IDs.");
  }
  target.push(...parts);
}

/** Parses CLI flags for capture-landing-media.ts and rejects unknown options or invalid ports. */
export function parseCaptureCliArgs(
  argv: readonly string[],
  defaults: { readonly outDir: string; readonly scratchDir: string; readonly port: number },
): CaptureCliOptions {
  let help = false;
  let list = false;
  let validate = false;
  let dryRun = false;
  let preview = false;
  let json = false;
  let check = false;
  let outDir = defaults.outDir;
  let scratchDir = defaults.scratchDir;
  let port = defaults.port;
  const requestedShots: string[] = [];
  let sawShotFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--list") {
      list = true;
    } else if (arg === "--validate") {
      validate = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--preview" || arg === "--scout") {
      preview = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--check") {
      check = true;
    } else if (arg.startsWith("--shot=")) {
      sawShotFlag = true;
      appendShotArg(requestedShots, arg.slice("--shot=".length));
    } else if (arg === "--shot") {
      sawShotFlag = true;
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --shot.");
      appendShotArg(requestedShots, next);
      i++;
    } else if (arg.startsWith("--scratch=")) {
      const value = arg.slice("--scratch=".length).trim();
      if (!value) throw Error("Empty --scratch directory.");
      scratchDir = path.resolve(value);
    } else if (arg === "--scratch") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --scratch.");
      scratchDir = path.resolve(next);
      i++;
    } else if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length).trim();
      if (!value) throw Error("Empty --out directory.");
      outDir = path.resolve(value);
    } else if (arg === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --out.");
      outDir = path.resolve(next);
      i++;
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length));
    } else if (arg === "--port") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --port.");
      port = Number(next);
      i++;
    } else {
      throw Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Error("Use a free landing capture port above 1023 (1024..65535).");
  }

  const mode: CaptureCliMode = help
    ? "help"
    : list
      ? "list"
      : validate
        ? "validate"
        : dryRun
          ? "dry-run"
          : preview
            ? "preview"
            : "record";

  return {
    mode,
    json,
    check,
    shotIds: sawShotFlag ? requestedShots : null,
    outDir,
    scratchDir,
    port,
  };
}

/** Parses CLI flags for check-landing-media.ts and rejects unknown options. */
export function parseCheckCliArgs(
  argv: readonly string[],
  defaults: { readonly mediaDir: string; readonly scratchDir: string },
): CheckCliOptions {
  let help = false;
  let mediaDir = defaults.mediaDir;
  let scratchDir = defaults.scratchDir;
  const requestedShots: string[] = [];
  let sawShotFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--shot=")) {
      sawShotFlag = true;
      appendShotArg(requestedShots, arg.slice("--shot=".length));
    } else if (arg === "--shot") {
      sawShotFlag = true;
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --shot.");
      appendShotArg(requestedShots, next);
      i++;
    } else if (arg.startsWith("--media=")) {
      const value = arg.slice("--media=".length).trim();
      if (!value) throw Error("Empty --media directory.");
      mediaDir = path.resolve(value);
    } else if (arg === "--media") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --media.");
      mediaDir = path.resolve(next);
      i++;
    } else if (arg.startsWith("--scratch=")) {
      const value = arg.slice("--scratch=".length).trim();
      if (!value) throw Error("Empty --scratch directory.");
      scratchDir = path.resolve(value);
    } else if (arg === "--scratch") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw Error("Missing value after --scratch.");
      scratchDir = path.resolve(next);
      i++;
    } else {
      throw Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  return {
    help,
    shotIds: sawShotFlag ? requestedShots : null,
    mediaDir,
    scratchDir,
  };
}

/** Creates an isolated per-shot staging directory under scratchDir so production media is never touched mid-encode. */
export async function stageShotOutputDir(scratchDir: string, shotId: string): Promise<string> {
  const stagingDir = path.join(scratchDir, "staging", shotId);
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(stagingDir, { recursive: true });
  return stagingDir;
}

/**
 * Verifies all four encoded files exist and are non-empty in stagingDir, then promotes them into outDir
 * via temporary files and renames so existing production footage stays intact if staging fails.
 */
export async function commitStagedShotMedia(
  stagingDir: string,
  outDir: string,
  shotId: string,
): Promise<readonly string[]> {
  const names = SHOT_MEDIA_EXTENSIONS.map((ext) => `${shotId}.${ext}`);
  for (const name of names) {
    const info = await stat(path.join(stagingDir, name)).catch(() => null);
    if (!info || !info.isFile() || info.size <= 0) {
      throw Error(`Staged media file is missing or empty: ${name}`);
    }
  }

  await mkdir(outDir, { recursive: true });
  const suffix = `.tmp-${process.pid}-${Date.now()}`;
  const stagedTemps: { readonly tmpPath: string; readonly finalPath: string }[] = [];
  try {
    for (const name of names) {
      const tmpPath = path.join(outDir, `${name}${suffix}`);
      const finalPath = path.join(outDir, name);
      await copyFile(path.join(stagingDir, name), tmpPath);
      stagedTemps.push({ tmpPath, finalPath });
    }
    for (const entry of stagedTemps) {
      await rename(entry.tmpPath, entry.finalPath);
    }
  } catch (error) {
    await Promise.all(stagedTemps.map((entry) => rm(entry.tmpPath, { force: true })));
    throw error;
  }

  return stagedTemps.map((entry) => entry.finalPath);
}
