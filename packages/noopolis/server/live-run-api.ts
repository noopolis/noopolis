// Token-protected loopback API for the floating Live Run panel (/api/live-run/*).
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RoomSummary, RunTargetsFile } from "@noopolis/model";
import { BoundaryError } from "@noopolis/model/folder";
import { loadRunTargets, saveRunTargets } from "./live-run-targets.ts";
import {
  createDefaultProbes,
  type AuthProbe,
  type CliInfo,
  type LiveRunProbes,
  type MachineInfo,
  type MachineStats,
  type SpawnfileRunState,
} from "./live-run-probes.ts";
import { loadWorkspace } from "./workspace.ts";

export interface LiveRunStatusResponse {
  machine: MachineInfo;
  clis: { spawnfile: CliInfo; simfile: CliInfo };
  auth: AuthProbe[];
  targets: RunTargetsFile;
  run: SpawnfileRunState;
  rooms: RoomSummary[];
}

export interface LiveRunStatsResponse extends MachineStats {
  run: SpawnfileRunState;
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
        const [env, targets, workspace] = await Promise.all([
          readEnvironment(),
          loadRunTargets(root),
          loadWorkspace(root).catch(() => null),
        ]);
        const run = await probes.probeRun(root, env.clis.spawnfile.installed);
        const payload: LiveRunStatusResponse = {
          machine: env.machine,
          clis: env.clis,
          auth: env.auth,
          targets,
          run,
          rooms: workspace?.view.outlets ?? [],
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
          probes.probeRun(root, env.clis.spawnfile.installed),
        ]);
        const payload: LiveRunStatsResponse = { ...stats, run };
        deps.send(res, 200, payload);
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

      if (pathname === "/api/live-run/start" || pathname === "/api/live-run/stop") {
        if (req.method !== "POST") {
          deps.send(res, 405, { error: "Method not allowed" });
          return true;
        }
        if (!checkWriteHeaders(req, res)) return true;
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
        const action = pathname.endsWith("/start") ? "start" : "stop";
        const result = await probes.controlRun(root, action, env.clis.spawnfile.installed);
        deps.send(res, result.ok ? 200 : 409, result);
        return true;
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
