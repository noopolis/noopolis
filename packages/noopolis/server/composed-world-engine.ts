// Steps the project's preview engine in Node so a composed run can show the same frames the browser makes.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { referencedWorldFiles } from "@noopolis/model";
import { liveChecks } from "@noopolis/builder/export";
import { sessionInput } from "@noopolis/builder/live";

const MAX_FILE_BYTES = 16 * 1024 * 1024;
const SKIP_DIRS = new Set(["node_modules", "dist"]);

export interface WorldFrame { tick: number; [key: string]: unknown }
export interface WorldEngine {
  /** Engine tick of the last frame it produced, or -1 before the first step. */
  readonly tick: number;
  readonly done: boolean;
  /** Simulated seconds one tick covers. */
  readonly simSecondsPerTick: number;
  /** Steps until the engine reaches `tick` (at most `limit` steps) and returns each frame produced. */
  stepTo(tick: number, limit?: number): WorldFrame[];
}

interface Session { step(): { frame: WorldFrame; done?: boolean } }
interface EngineModule { createSession(input: unknown): Session }

async function readText(file: string): Promise<string | null> {
  try {
    const bytes = await readFile(file);
    return bytes.length > MAX_FILE_BYTES ? null : bytes.toString("utf8");
  } catch {
    return null;
  }
}

async function collectManifests(root: string, rel: string, depth: number, into: Record<string, string>): Promise<void> {
  if (depth > 8) return;
  const entries = await readdir(path.join(root, rel), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const next = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await collectManifests(root, next, depth + 1, into);
    else if (entry.name === "Spawnfile") {
      const text = await readText(path.join(root, next));
      if (text !== null) into[next] = text;
    }
  }
}

/** The text files `sessionInput` reads, taken from the saved project folder. */
export async function readSessionFiles(root: string): Promise<Record<string, string>> {
  const settingsText = await readText(path.join(root, "live-session.json"));
  if (settingsText === null) throw new Error("This folder has no live-session.json. Save the project first.");
  const files: Record<string, string> = { "live-session.json": settingsText };
  const { world } = JSON.parse(settingsText) as { world?: unknown };
  if (typeof world !== "string") throw new Error("live-session.json names no world file.");
  const worldText = await readText(path.join(root, world));
  if (worldText === null) throw new Error(`The session world ${world} is missing from this folder.`);
  files[world] = worldText;
  const worldDir = path.posix.dirname(world);
  for (const ref of referencedWorldFiles(worldText)) {
    const rel = path.posix.normalize(path.posix.join(worldDir === "." ? "" : worldDir, ref));
    if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
    const text = await readText(path.join(root, rel));
    if (text !== null) files[rel] = text;
  }
  const agents = await readText(path.join(root, "browser-agents.json"));
  if (agents !== null) files["browser-agents.json"] = agents;
  await collectManifests(root, "", 0, files);
  return files;
}

async function engineSource(root: string, settingsText: string): Promise<string> {
  const shipped = await readText(path.join(root, "preview", "engine.mjs"));
  if (shipped) return shipped;
  const generated = liveChecks(settingsText)["preview/engine.mjs"];
  if (!generated) throw new Error("This project has no live session to simulate.");
  return generated;
}

export type OpenWorldEngine = (root: string, workDir: string) => Promise<WorldEngine>;

/** Loads the engine from the project (or builds it from the builder) and opens one session over the saved files. */
export const openWorldEngine: OpenWorldEngine = async (root, workDir) => {
  const files = await readSessionFiles(root);
  const input = sessionInput(files);
  await mkdir(workDir, { recursive: true });
  const module = path.join(workDir, "world-engine.mjs");
  await writeFile(module, await engineSource(root, files["live-session.json"]!));
  const { createSession } = await import(pathToFileURL(module).href) as EngineModule;
  const session = createSession(input);
  let tick = -1;
  let done = false;
  const simSecondsPerTick = Number((input as { minutesPerTick?: unknown }).minutesPerTick) * 60 || 0;
  return {
    simSecondsPerTick,
    get tick() { return tick; },
    get done() { return done; },
    stepTo(target, limit = 400) {
      const frames: WorldFrame[] = [];
      while (!done && tick < target && frames.length < limit) {
        const result = session.step();
        tick = result.frame.tick;
        done = result.done === true;
        frames.push(result.frame);
      }
      return frames;
    },
  };
};
