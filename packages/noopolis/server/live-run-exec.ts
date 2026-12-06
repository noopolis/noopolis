// Tracked child-process runner and spawnfile.status.v1 JSON parser for live-run probes.
import { execFile, type ChildProcess } from "node:child_process";

export interface ExecResult {
  ok: boolean;
  notFound: boolean;
  stdout: string;
  stderr: string;
}

export interface ParsedSpawnfileStatus {
  running: boolean;
  moltnet?: { reachable: boolean; probed: boolean; detail: string };
}

const activeChildren = new Set<ChildProcess>();

export function runExec(bin: string, args: string[], timeoutMs = 1500, cwd?: string): Promise<ExecResult> {
  return new Promise((resolve) => {
    const child = execFile(bin, args, { timeout: timeoutMs, maxBuffer: 512 * 1024, cwd }, (error, stdout, stderr) => {
      activeChildren.delete(child);
      if (!error) {
        resolve({ ok: true, notFound: false, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
        return;
      }
      const code = (error as NodeJS.ErrnoException).code;
      resolve({
        ok: false,
        notFound: code === "ENOENT",
        stdout: String(stdout ?? ""),
        stderr: String(stderr ?? "") || error.message,
      });
    });
    activeChildren.add(child);
    child.once("exit", () => activeChildren.delete(child));
    child.once("error", () => activeChildren.delete(child));
  });
}

export function killActiveProbeProcesses(): void {
  for (const child of activeChildren) {
    try {
      child.kill("SIGTERM");
    } catch {
      // Child already exited.
    }
  }
  activeChildren.clear();
}

function isRunningUnit(unit: unknown): boolean {
  if (typeof unit !== "object" || unit === null) return false;
  const live = (unit as { live?: unknown }).live;
  if (typeof live !== "object" || live === null) return false;
  const liveRec = live as Record<string, unknown>;
  return liveRec["running"] === true
    || (typeof liveRec["status"] === "string" && liveRec["status"].toLowerCase() === "running");
}

/** Parses `spawnfile status --live --json` (`spawnfile.status.v1`). Returns null for non-object JSON. */
export function parseSpawnfileStatus(raw: string): ParsedSpawnfileStatus | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const doc = parsed as Record<string, unknown>;
    const deployments = Array.isArray(doc["deployments"]) ? doc["deployments"] : [];
    const running = deployments.some((deployment) => {
      if (typeof deployment !== "object" || deployment === null) return false;
      const units = (deployment as { units?: unknown }).units;
      return Array.isArray(units) && units.some(isRunningUnit);
    });
    const obs = Array.isArray(doc["observations"]) ? doc["observations"] : [];
    const netObs = obs.filter(
      (o): o is { key?: unknown; severity?: unknown } =>
        typeof o === "object" && o !== null && (o as { key?: unknown }).key === "network.reachable",
    );
    if (netObs.length > 0) {
      const reachable = netObs.some((o) => o.severity === "ok");
      return { running, moltnet: { reachable, probed: true, detail: reachable ? "Running" : "Offline" } };
    }
    return { running };
  } catch {
    return null;
  }
}
