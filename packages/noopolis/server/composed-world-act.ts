// Slice 3 pilot: which world affordances an agent is granted, and the world-act request route.
// The live world MCP binding and its per-agent bearer live inside the simfile run and are not discoverable from
// the Spawnfile status, so a valid act is queued as a file under .noopolis/world-acts for the run to pick up.
// Nothing here claims the act reached the world: the response says `forwarded: false`.
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parse } from "yaml";
import { BoundaryError, readContained } from "@noopolis/model/folder";

export const WORLD_ACT_QUEUE_DIR = ".noopolis/world-acts";
export const WORLD_ACT_REQUEST_VERSION = "noopolis.world-act-request.v1";
const NAME = /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/u;
const MAX_INPUT_BYTES = 8 * 1024;

type Doc = Record<string, unknown>;
const isRecord = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);

export interface WorldGrants {
  /** Affordance ids each agent may act with, keyed by agent id. */
  affordances: Record<string, string[]>;
  /** True while acts are queued as files instead of reaching a live world binding. */
  actStub: boolean;
}

async function readYaml(root: string, rel: string): Promise<Doc | null> {
  const buf = await readContained(root, rel, 8 * 1024 * 1024);
  if (!buf) return null;
  try {
    const doc = parse(buf.toString("utf8")) as unknown;
    return isRecord(doc) ? doc : null;
  } catch {
    return null;
  }
}

/** Affordances granted by the session world's `access` blocks: the actor's own `access`, else the first block for its profile. */
export async function readWorldGrants(root: string): Promise<WorldGrants> {
  const empty: WorldGrants = { affordances: {}, actStub: true };
  const settings = await readContained(root, "live-session.json", 512_000);
  if (!settings) return empty;
  let worldFile: unknown;
  try {
    worldFile = (JSON.parse(settings.toString("utf8")) as { world?: unknown }).world;
  } catch {
    return empty;
  }
  if (typeof worldFile !== "string") return empty;
  const world = await readYaml(root, worldFile);
  if (!world || !isRecord(world.access) || !isRecord(world.actors)) return empty;
  const access = world.access;
  const granted: Record<string, string[]> = {};
  for (const [id, actor] of Object.entries(world.actors)) {
    if (!isRecord(actor)) continue;
    const named = typeof actor.access === "string" ? access[actor.access] : undefined;
    const byProfile = Object.values(access).find((entry) => isRecord(entry) && entry.profile === actor.profile);
    const entry = isRecord(named) ? named : byProfile;
    if (isRecord(entry)) granted[id] = strings(entry.affordances);
  }
  return { affordances: granted, actStub: true };
}

export interface WorldActRequest {
  agentId: string;
  affordance: string;
  target?: string;
  input?: unknown;
}

function name(value: unknown, label: string, required: boolean): string | undefined {
  if (value === undefined || value === null || value === "") {
    if (required) throw new BoundaryError(`${label} is required`, 400);
    return undefined;
  }
  if (typeof value !== "string" || !NAME.test(value)) throw new BoundaryError(`${label} is not a valid name`, 400);
  return value;
}

/** Validates a world-act body against the agent's grants. Throws BoundaryError 400/403. */
export function parseWorldAct(body: unknown, grants: WorldGrants): WorldActRequest {
  if (!isRecord(body)) throw new BoundaryError("Body must be a JSON object", 400);
  const agentId = name(body.agentId, "agentId", true)!;
  const affordance = name(body.affordance, "affordance", true)!;
  const target = name(body.target, "target", false);
  const granted = grants.affordances[agentId];
  if (!granted) throw new BoundaryError(`Agent ${agentId} has no world grants in this project`, 403);
  const bare = affordance.replace(/^affordance:/u, "");
  if (!granted.some((g) => g.replace(/^affordance:/u, "") === bare)) {
    throw new BoundaryError(`Agent ${agentId} is not granted ${affordance}`, 403);
  }
  if (body.input !== undefined && Buffer.byteLength(JSON.stringify(body.input)) > MAX_INPUT_BYTES) {
    throw new BoundaryError("input is too large", 413);
  }
  return { agentId, affordance, ...(target ? { target } : {}), ...(body.input !== undefined ? { input: body.input } : {}) };
}

export interface QueuedWorldAct { ok: true; queued: true; forwarded: false; file: string }

/** Writes the act as a request file the world binding can claim; returns the project-relative path. */
export async function queueWorldAct(root: string, act: WorldActRequest, runId: string | undefined): Promise<QueuedWorldAct> {
  const dir = path.join(root, WORLD_ACT_QUEUE_DIR);
  await fs.mkdir(dir, { recursive: true });
  const file = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}.json`;
  const record = { version: WORLD_ACT_REQUEST_VERSION, queuedAt: new Date().toISOString(), runId: runId ?? null, ...act };
  await fs.writeFile(path.join(dir, file), `${JSON.stringify(record, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  return { ok: true, queued: true, forwarded: false, file: `${WORLD_ACT_QUEUE_DIR}/${file}` };
}
