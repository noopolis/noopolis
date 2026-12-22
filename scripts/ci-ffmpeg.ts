// Installs pinned static ffmpeg and ffprobe binaries for Linux x64 CI with SHA-256 verification,
// per-download time limits, and a second independent release source. Restores from the runner cache when present.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  accessSync, appendFileSync, chmodSync, constants, createReadStream, existsSync,
  mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

export interface FfmpegArtifact {
  readonly url: string;
  readonly sha256: string;
  readonly format: "gz" | "zip";
}

export interface FfmpegSource {
  readonly name: string;
  readonly ffmpeg: FfmpegArtifact;
  readonly ffprobe: FfmpegArtifact;
}

export const FFMPEG_CACHE_VERSION = "b6.1.1-v1";
export const FFMPEG_CONNECT_TIMEOUT_SEC = 15;
export const FFMPEG_MAX_TIME_SEC = 60;

export const FFMPEG_SOURCES: readonly FfmpegSource[] = [
  {
    name: "ffmpeg-static-b6.1.1",
    ffmpeg: {
      url: "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-x64.gz",
      sha256: "bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa",
      format: "gz",
    },
    ffprobe: {
      url: "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffprobe-linux-x64.gz",
      sha256: "25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067",
      format: "gz",
    },
  },
  {
    name: "ffbinaries-v6.1",
    ffmpeg: {
      url: "https://github.com/ffbinaries/ffbinaries-prebuilt/releases/download/v6.1/ffmpeg-6.1-linux-64.zip",
      sha256: "8bb4a27f5fd02f3dd9a5e75c9eddf6ace1d50a08929ee0d20bbf17eb467fb711",
      format: "zip",
    },
    ffprobe: {
      url: "https://github.com/ffbinaries/ffbinaries-prebuilt/releases/download/v6.1/ffprobe-6.1-linux-64.zip",
      sha256: "cb690c360042b51d9e901db2b0185c585330c1067b5c5edf0b6a5e26e0375e2a",
      format: "zip",
    },
  },
];

export function defaultCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.FFMPEG_CACHE_DIR || path.join(env.HOME || homedir(), ".cache", "noopolis-ffmpeg", FFMPEG_CACHE_VERSION);
}

export async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export function hasExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export interface InstallDeps {
  readonly download: (url: string, destPath: string) => void;
  readonly extractZip: (zipPath: string, binaryName: "ffmpeg" | "ffprobe", destPath: string) => void;
  readonly verifyBinary: (binPath: string) => void;
}

function defaultDownload(url: string, destPath: string): void {
  execFileSync("curl", [
    "--fail", "--location", "--silent", "--show-error",
    "--retry", "2", "--retry-delay", "2",
    "--connect-timeout", String(FFMPEG_CONNECT_TIMEOUT_SEC),
    "--max-time", String(FFMPEG_MAX_TIME_SEC),
    "--output", destPath,
    url,
  ], { stdio: "inherit" });
}

function defaultExtractZip(zipPath: string, binaryName: "ffmpeg" | "ffprobe", destPath: string): void {
  const bytes = execFileSync("unzip", ["-p", zipPath, binaryName], { maxBuffer: 200 * 1024 * 1024 });
  writeFileSync(destPath, bytes);
}

function defaultVerifyBinary(binPath: string): void {
  execFileSync(binPath, ["-version"], { stdio: "inherit" });
}

async function fetchVerifiedBinary(
  artifact: FfmpegArtifact,
  binaryName: "ffmpeg" | "ffprobe",
  stageDir: string,
  destPath: string,
  deps: InstallDeps,
): Promise<void> {
  const archivePath = path.join(stageDir, `${binaryName}.${artifact.format}`);
  deps.download(artifact.url, archivePath);
  const actual = await sha256File(archivePath);
  if (actual !== artifact.sha256) {
    throw new Error(`SHA-256 mismatch for ${artifact.url}: expected ${artifact.sha256}, got ${actual}`);
  }
  if (artifact.format === "gz") {
    writeFileSync(destPath, gunzipSync(readFileSync(archivePath)));
  } else {
    deps.extractZip(archivePath, binaryName, destPath);
  }
  chmodSync(destPath, 0o755);
}

export async function ensureStaticFfmpeg(
  cacheDir: string,
  sources: readonly FfmpegSource[] = FFMPEG_SOURCES,
  deps: InstallDeps = { download: defaultDownload, extractZip: defaultExtractZip, verifyBinary: defaultVerifyBinary },
): Promise<{ source: string; cacheHit: boolean; dir: string }> {
  const ffmpegPath = path.join(cacheDir, "ffmpeg");
  const ffprobePath = path.join(cacheDir, "ffprobe");
  if (hasExecutable(ffmpegPath) && hasExecutable(ffprobePath)) {
    deps.verifyBinary(ffmpegPath);
    deps.verifyBinary(ffprobePath);
    return { source: "cache", cacheHit: true, dir: cacheDir };
  }
  mkdirSync(cacheDir, { recursive: true });
  const errors: string[] = [];
  for (const source of sources) {
    const stageDir = mkdtempSync(path.join(tmpdir(), "noopolis-ffmpeg-"));
    try {
      const stagedFfmpeg = path.join(stageDir, "ffmpeg");
      const stagedFfprobe = path.join(stageDir, "ffprobe");
      await fetchVerifiedBinary(source.ffmpeg, "ffmpeg", stageDir, stagedFfmpeg, deps);
      await fetchVerifiedBinary(source.ffprobe, "ffprobe", stageDir, stagedFfprobe, deps);
      deps.verifyBinary(stagedFfmpeg);
      deps.verifyBinary(stagedFfprobe);
      renameSync(stagedFfmpeg, ffmpegPath);
      renameSync(stagedFfprobe, ffprobePath);
      return { source: source.name, cacheHit: false, dir: cacheDir };
    } catch (err) {
      errors.push(`${source.name}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      rmSync(stageDir, { recursive: true, force: true });
    }
  }
  throw new Error(`Failed to install pinned static ffmpeg from all sources:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
}

export function exportToGithubPath(dir: string, env: NodeJS.ProcessEnv = process.env): void {
  if (env.GITHUB_PATH && existsSync(dir)) {
    appendFileSync(env.GITHUB_PATH, `${dir}\n`, "utf8");
  }
}

async function main(): Promise<void> {
  const dir = defaultCacheDir();
  const result = await ensureStaticFfmpeg(dir);
  exportToGithubPath(dir);
  console.log(`ffmpeg ready from ${result.source} at ${result.dir}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
