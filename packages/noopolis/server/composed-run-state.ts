import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { readContained, ensureDirContained } from "@noopolis/model/folder";

export const COMPOSED_RUN_STATE_PATH = ".noopolis/composed-run.json";
const STATE_VERSION = 1 as const;

export interface ComposedRunState {
  version: typeof STATE_VERSION;
  pid: number;
  startedAt: number;
  projectDir: string;
  simfilePath: string;
  runId: string;
  supportRoot: string;
  journalPath: string;
  runOutDir: string;
  dockerContext: string;
  organizationReady?: boolean;
  sealedRunPath?: string;
}

export async function resolveSimfilePath(root: string): Promise<string | null> {
  for (const name of ["Simfile", "Simfile.yaml", "Simfile.yml"]) {
    if (await readContained(root, name, 512_000)) return path.join(root, name);
  }
  return null;
}

export async function readComposedRunState(root: string): Promise<ComposedRunState | null> {
  const buf = await readContained(root, COMPOSED_RUN_STATE_PATH, 64_000);
  if (!buf) return null;
  try {
    const parsed = JSON.parse(buf.toString("utf8")) as ComposedRunState;
    if (parsed.version !== STATE_VERSION || typeof parsed.pid !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function writeComposedRunState(root: string, state: ComposedRunState): Promise<void> {
  await ensureDirContained(root, ".noopolis");
  const file = path.join(root, COMPOSED_RUN_STATE_PATH);
  const tmp = path.join(root, ".noopolis", `.composed-run-${randomUUID()}`);
  await fs.writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await fs.rename(tmp, file);
}

export async function clearComposedRunState(root: string): Promise<void> {
  await fs.rm(path.join(root, COMPOSED_RUN_STATE_PATH), { force: true });
}

export function defaultDockerContext(): string {
  return "default";
}