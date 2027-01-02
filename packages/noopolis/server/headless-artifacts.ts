// Keep raw training data and observer-only captures out of the portable replay, even while recording.
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunFile, RunModel } from "@noopolis/builder/society";
import { cleanRelative } from "@noopolis/model/folder";
import type { comparisonInputs } from "./interaction-setting.ts";
import { stagingPrefix, WORLD_FRAMES_RELATIVE_PATH } from "./composed-staging.ts";

export interface Digest { path: string; bytes: number; sha256: string }
interface RunInfo {
  projectId: string;
  comparison?: ReturnType<typeof comparisonInputs>;
  seed: string;
  createdAt: string;
  simSecondsPerTick: number;
  model: Pick<RunModel, "source" | "model">;
}

const byPath = (a: Digest, b: Digest): number => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
const manifestText = (value: object): string => JSON.stringify(value, null, 2) + "\n";

async function stage(dir: string): Promise<string> {
  const existing = await lstat(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (existing && (!existing.isDirectory() || (await readdir(dir)).length)) throw Error("Expected an empty output directory: " + dir);
  await mkdir(path.dirname(dir), { recursive: true });
  return mkdtemp(path.join(path.dirname(dir), stagingPrefix(dir)));
}

async function save(dir: string, file: RunFile): Promise<Digest> {
  const target = path.join(dir, cleanRelative(file.path));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, file.text, { flag: "wx", mode: 0o600 });
  return { path: file.path, bytes: Buffer.byteLength(file.text), sha256: createHash("sha256").update(file.text).digest("hex") };
}

/** Stream the potentially large frame log, then publish the portable directory only once both manifests are ready. */
export async function recordRun(outDir: string, includePrivate: boolean, info: RunInfo,
  simulate: (append: (line: string) => Promise<void>, emit: (file: RunFile) => Promise<void>) => Promise<RunFile[]>) {
  const runId = path.basename(outDir);
  const privateDir = includePrivate ? outDir + ".private" : undefined;
  const portable = await stage(outDir);
  let captures: string | undefined;
  try {
    if (privateDir) captures = await stage(privateDir);
    const target = path.join(portable, WORLD_FRAMES_RELATIVE_PATH);
    await mkdir(path.dirname(target), { recursive: true });
    const hash = createHash("sha256");
    let bytes = 0, framesCount = 0;
    const files: Digest[] = [];
    const privateFiles: Digest[] = [];
    const emit = async (file: RunFile) => {
      if (file.path.startsWith("organization/private/")) {
        if (captures) privateFiles.push(await save(captures, file));
      } else if (file.path.startsWith("organization/raw/")) files.push(await save(portable, file));
      else throw Error("Unexpected society record path: " + file.path);
    };
    const frames = await open(target, "wx");
    let records: RunFile[];
    try {
      records = await simulate(async (line) => {
        await frames.writeFile(line);
        hash.update(line);
        bytes += Buffer.byteLength(line);
        framesCount++;
      }, emit);
    } finally {
      await frames.close();
    }
    files.push({ path: WORLD_FRAMES_RELATIVE_PATH, bytes, sha256: hash.digest("hex") });
    for (const file of records) await emit(file);
    if (captures && privateDir) {
      const index = { schema: "noopolis.headless-private.v1", runId, files: privateFiles.sort(byPath) };
      await writeFile(path.join(captures, "private-manifest.json"), manifestText(index), { mode: 0o600 });
      await rename(captures, privateDir);
      captures = undefined;
    }
    const manifest = { schema: "noopolis.headless-run.v1", runId, ...info, ticks: framesCount, framesCount, files: files.sort(byPath) };
    await writeFile(path.join(portable, "manifest.json"), manifestText(manifest));
    await rename(portable, outDir);
    return { outDir, privateDir, manifest };
  } finally {
    await rm(portable, { recursive: true, force: true });
    if (captures) await rm(captures, { recursive: true, force: true });
  }
}
