// Token-protected loopback API for the floating Live Run panel (/api/live-run/*).
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RoomSummary, RunTargetsFile } from "@noopolis/model";
import { BoundaryError, patchAgentSpawnfile, resolveAgentManifests } from "@noopolis/model/folder";
import { loadRunTargets, saveRunTargets } from "./live-run-targets.ts";
import {
  createDefaultProbes,
  type AuthProbe,
  type CliInfo,
  type LiveRunProbes,
  type MachineInfo,
  type MachineStats,
  type MoltnetProbe,
  type RunOperationStatus,
  type SpawnfileRunState,
} from "./live-run-probes.ts";
import { loadWorkspace } from "./workspace.ts";
import { readComposedRunState } from "./composed-run-state.ts";
import { listSealedRuns, readReplayFrame } from "./composed-replay.ts";
import { parseWorldAct, queueWorldAct, readWorldGrants, type WorldGrants } from "./composed-world-act.ts";
import { streamWorldFrames } from "./composed-world-stream.ts";

export interface LiveRunAgentFileInfo {
  file: string;
  hash: string;
}

export interface LiveRunStatusResponse {
  machine: MachineInfo;
  clis: { spawnfile: CliInfo; simfile: CliInfo };
  auth: AuthProbe[];
  targets: RunTargetsFile;
  run: SpawnfileRunState;
  moltnet: MoltnetProbe;
  rooms: RoomSummary[];
  agentFiles: Record<string, LiveRunAgentFileInfo>;
  /** Affordances each agent is granted in the session world, and whether acts are queued rather than forwarded. */
  world: WorldGrants;
}

export interface LiveRunStatsResponse extends MachineStats {
  run: SpawnfileRunState;
  moltnet: MoltnetProbe;
}

export interface LiveRunApiDeps {
  token: string;
  validHost(req: IncomingMessage): boolean;
  isAllowedOrigin(origin: unknown, port: number | undefined): boolean;
  readBody(req: IncomingMessage): Promise<unknown>;
  send(res: ServerResponse, status: number, body: unknown): void;
  probes?: Partial<LiveRunProbes> | undefined;
}

/** Constant-time check for the launcher's per-session token on X-Noopolis-Token or Bearer header. */
export function hasValidToken(req: IncomingMessage, expected: string): boolean {
  if (!expected) return false;
  const header = req.headers["x-noopolis-token"];
  let supplied = typeof header === "string" ? header.trim() : "";
  if (!supplied) {
    const auth = req.headers["authorization"];
    if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
      supplied = auth.slice(7).trim();
    }
  }
  if (!supplied) return false;
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

const CACHE_TTL_MS = 8_000;

export function createLiveRunApi(root: string, deps: LiveRunApiDeps) {
  const defaults = createDefaultProbes();
  const probes: LiveRunProbes = { ...defaults, ...deps.probes };
  let envCache: { at: number; machine: MachineInfo; clis: { spawnfile: CliInfo; simfile: CliInfo }; auth: AuthProbe[] } | null = null;
  let activeOperation: RunOperationStatus | null = null;
  let lastOperation: RunOperationStatus | null = null;

  async function resolveRunState(spawnfileInstalled: boolean, simfileInstalled: boolean): Promise<SpawnfileRunState> {
    if (activeOperation) {
      return {
        state: activeOperation.action === "start" ? "starting" : "stopping",
        running: false,
        detail: activeOperation.message,
        operation: activeOperation,
      };
    }
    const probed = await probes.probeRun(root, spawnfileInstalled, simfileInstalled);
    return lastOperation ? { ...probed, operation: lastOperation } : probed;
  }

  async function readEnvironment(force = false) {
    if (!force && envCache && Date.now() - envCache.at < CACHE_TTL_MS) return envCache;
    const [machine, clis, auth] = await Promise.all([
      probes.detectMachine(),
      probes.detectClis(),
      probes.detectAuth(),
    ]);
    envCache = { at: Date.now(), machine, clis, auth };
    return envCache;
  }

  async function resolveMoltnetState(run: SpawnfileRunState): Promise<MoltnetProbe> {
    const local = await probes.probeMoltnet(root, run.projectDir);
    if (local.reachable) return local;
    if (run.moltnet?.probed) {
      return {
        ...run.moltnet,
        ...(local.address && !run.moltnet.address ? { address: local.address } : {}),
      };
    }
    return local;
  }

  function checkWriteHeaders(req: IncomingMessage, res: ServerResponse): boolean {
    if (!deps.isAllowedOrigin(req.headers.origin, req.socket.localPort)) {
      deps.send(res, 403, { error: "Cross-origin or origin-less writes are rejected" });
      return false;
    }
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin") {
      deps.send(res, 403, { error: "Cross-site writes are rejected" });
      return false;
    }
    if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
      deps.send(res, 415, { error: "Content-Type must be application/json" });
      return false;
    }
    return true;
  }

  return async function handleLiveRun(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const pathname = (req.url ?? "").split("?")[0] ?? "";
    if (!pathname.startsWith("/api/live-run/")) return false;
    if (!deps.validHost(req)) {
      deps.send(res, 421, { error: "Host not allowed" });
      return true;
    }
    if (!hasValidToken(req, deps.token)) {
      deps.send(res, 401, { error: "Missing or invalid session token" });
      return true;
    }
    try {
      if (pathname === "/api/live-run/status") {
        if (req.method !== "GET") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        const [env, targets, workspace, manifests] = await Promise.all([
          readEnvironment(),
          loadRunTargets(root),
          loadWorkspace(root).catch(() => null),
          resolveAgentManifests(root).catch(() => []),
        ]);
        const agentFiles: Record<string, LiveRunAgentFileInfo> = {};
        for (const ref of manifests) {
          const entry = { file: ref.file, hash: ref.hash };
          agentFiles[ref.id] = entry;
          if (ref.docName && !agentFiles[ref.docName]) agentFiles[ref.docName] = entry;
          if (ref.slot && !agentFiles[ref.slot]) agentFiles[ref.slot] = entry;
        }
        const run = await resolveRunState(env.clis.spawnfile.installed, env.clis.simfile.installed);
        const moltnet = await resolveMoltnetState(run);
        const payload: LiveRunStatusResponse = {
          machine: env.machine,
          clis: env.clis,
          auth: env.auth,
          targets,
          run,
          moltnet,
          rooms: workspace?.view.outlets ?? [],
          agentFiles,
          world: await readWorldGrants(root),
        };
        deps.send(res, 200, payload);
        return true;
      }

      if (pathname === "/api/live-run/stats") {
        if (req.method !== "GET") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        const env = await readEnvironment();
        const [stats, run] = await Promise.all([
          probes.sampleStats(),
          resolveRunState(env.clis.spawnfile.installed, env.clis.simfile.installed),
        ]);
        const moltnet = await resolveMoltnetState(run);
        const payload: LiveRunStatsResponse = { ...stats, run, moltnet };
        deps.send(res, 200, payload);
        return true;
      }

      if (pathname === "/api/live-run/world-frames/stream") {
        if (req.method !== "GET") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        await streamWorldFrames(root, req, res);
        return true;
      }

      if (pathname === "/api/live-run/replay/runs") {
        if (req.method !== "GET") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        deps.send(res, 200, { runs: await listSealedRuns(root) });
        return true;
      }

      if (pathname === "/api/live-run/replay/frame") {
        if (req.method !== "GET") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        const query = new URL(req.url ?? "", "http://127.0.0.1").searchParams;
        const tick = Number(query.get("tick") ?? "0");
        if (!Number.isInteger(tick) || tick < 0) {
          deps.send(res, 400, { error: "tick must be a non-negative integer" });
          return true;
        }
        const line = await readReplayFrame(root, query.get("run"), tick);
        if (!line) {
          deps.send(res, 404, { error: "This run recorded no world frames" });
          return true;
        }
        deps.send(res, 200, { tick: line.tick, frame: line.frame });
        return true;
      }

      if (pathname === "/api/live-run/world-act") {
        if (req.method !== "POST") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        if (!checkWriteHeaders(req, res)) return true;
        const act = parseWorldAct(await deps.readBody(req), await readWorldGrants(root));
        const queued = await queueWorldAct(root, act, (await readComposedRunState(root))?.runId);
        deps.send(res, 202, queued);
        return true;
      }

      if (pathname === "/api/live-run/targets") {
        if (req.method !== "POST") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        if (!checkWriteHeaders(req, res)) return true;
        const body = await deps.readBody(req);
        const saved = await saveRunTargets(root, body);
        deps.send(res, 200, saved);
        return true;
      }

      if (pathname === "/api/live-run/agent") {
        if (req.method !== "POST") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        if (!checkWriteHeaders(req, res)) return true;
        const rawBody = await deps.readBody(req);
        const body = (typeof rawBody === "object" && rawBody !== null ? rawBody : {}) as {
          agentId?: unknown;
          runtime?: unknown;
          model?: unknown;
          expectedHash?: unknown;
        };
        const patched = await patchAgentSpawnfile(root, body.agentId, {
          runtime: body.runtime,
          model: body.model,
          expectedHash: body.expectedHash,
        });
        deps.send(res, 200, {
          ok: true,
          ...patched,
        });
        return true;
      }

      if (pathname === "/api/live-run/start" || pathname === "/api/live-run/stop") {
        if (req.method !== "POST") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        if (!checkWriteHeaders(req, res)) return true;
        if (activeOperation) {
          deps.send(res, 409, {
            ok: false,
            running: false,
            inProgress: true,
            action: activeOperation.action,
            error: `A ${activeOperation.action} operation is already in progress.`,
          });
          return true;
        }
        const action = pathname.endsWith("/start") ? "start" : "stop";
        const op: RunOperationStatus = {
          action,
          state: "in_progress",
          startedAt: Date.now(),
          message: action === "start" ? "Starting simfile run --view..." : "Stopping composed run...",
        };
        activeOperation = op;
        let handedOff = false;
        try {
          const targets = await loadRunTargets(root);
          if (targets.selectedTargetId !== "local") {
            deps.send(res, 409, {
              ok: false,
              running: false,
              error: "Connecting to LAN and cloud targets is coming in a later slice. Select This Mac to run locally.",
            });
            return true;
          }
          const env = await readEnvironment(true);
          if (!env.clis.spawnfile.installed) {
            deps.send(res, 409, {
              ok: false,
              running: false,
              message: "Spawnfile CLI not found. Run: npm install -g spawnfile",
            });
            return true;
          }
          if (!env.clis.simfile.installed) {
            deps.send(res, 409, {
              ok: false,
              running: false,
              message: "Simfile CLI not found.",
            });
            return true;
          }
          handedOff = true;
          void Promise.resolve()
            .then(() => probes.controlRun(root, action, true, true))
            .then((result) => {
              lastOperation = {
                action,
                state: result.ok ? "succeeded" : "failed",
                startedAt: op.startedAt,
                finishedAt: Date.now(),
                message: result.message || (result.ok ? `Completed ${action}.` : `spawnfile ${action} failed.`),
              };
            })
            .catch((err: unknown) => {
              lastOperation = {
                action,
                state: "failed",
                startedAt: op.startedAt,
                finishedAt: Date.now(),
                message: err instanceof Error ? err.message : `spawnfile ${action} failed.`,
              };
            })
            .finally(() => {
              if (activeOperation === op) activeOperation = null;
            });
          deps.send(res, 202, {
            ok: true,
            accepted: true,
            running: false,
            inProgress: true,
            action,
            message: op.message,
          });
          return true;
        } finally {
          if (!handedOff && activeOperation === op) activeOperation = null;
        }
      }

      deps.send(res, 404, { error: "Not found" });
      return true;
    } catch (err) {
      if (err instanceof BoundaryError) {
        deps.send(res, err.status, { error: err.message });
        return true;
      }
      process.stderr.write(`noopolis live-run: ${(err as Error | undefined)?.stack ?? String(err)}\n`);
      deps.send(res, 500, { error: "Internal error" });
      return true;
    }
  };
}
