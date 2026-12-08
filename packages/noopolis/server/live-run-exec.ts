// Tracked child-process runner and spawnfile.status.v1 JSON parser for live-run probes.
import { spawn, type ChildProcess } from "node:child_process";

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

type ComposedRunKiller = (graceMs: number) => Promise<void>;
let killComposedRun: ComposedRunKiller | undefined;

export function registerComposedRunKiller(fn: ComposedRunKiller): void {
  killComposedRun = fn;
}

const MAX_OUTPUT = 512 * 1024;

export function runExec(bin: string, args: string[], timeoutMs = 1500, cwd?: string): Promise<ExecResult> {
  return new Promise((resolve) => {
    // Its own process group (POSIX), so shutdown and timeouts stop the CLI and anything it started.
    const child = spawn(bin, args, { cwd, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"] });
    activeChildren.add(child);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let failure = "";
    let settled = false;
    const collect = (into: Buffer[]) => (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT) {
        failure = "Output limit exceeded.";
        signalGroup(child, "SIGKILL");
        return;
      }
      into.push(chunk);
    };
    child.stdout?.on("data", collect(out));
    child.stderr?.on("data", collect(err));
    const timer = setTimeout(() => {
      failure = `Timed out after ${timeoutMs} ms.`;
      signalGroup(child, "SIGKILL");
    }, timeoutMs);
    const finish = (result: ExecResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeChildren.delete(child);
      resolve(result);
    };
    child.once("error", (error: NodeJS.ErrnoException) => {
      finish({ ok: false, notFound: error.code === "ENOENT", stdout: "", stderr: error.message });
    });
    child.once("close", (code, signal) => {
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      const ok = !failure && code === 0;
      finish({ ok, notFound: false, stdout, stderr: ok ? stderr : stderr || failure || `Exited with ${signal ?? code}.` });
    });
  });
}

function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  try {
    if (child.pid !== undefined && process.platform !== "win32") process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    // Group already gone.
  }
}

/** Stops every in-flight child and its process group: SIGTERM, then SIGKILL after `graceMs`. */
export async function killActiveProbeProcesses(graceMs = 1500): Promise<void> {
  if (killComposedRun) await killComposedRun(graceMs);
  const children = [...activeChildren];
  activeChildren.clear();
  for (const child of children) signalGroup(child, "SIGTERM");
  const exited = children.map((child) => child.exitCode !== null || child.signalCode !== null
    ? Promise.resolve()
    : new Promise<void>((resolve) => child.once("close", () => resolve())));
  const grace = new Promise<void>((resolve) => setTimeout(resolve, graceMs).unref());
  await Promise.race([Promise.all(exited), grace]);
  // Whatever ignored SIGTERM (the CLI or anything it started) goes now.
  for (const child of children) signalGroup(child, "SIGKILL");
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
