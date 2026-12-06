// Real local probes for machine hardware, live resource stats, CLI availability, local auth, and Spawnfile runs.
// Uses execFile (never a shell) with strict timeouts and never invents Connected or Running states.
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { parse } from "yaml";
import { readContained } from "@noopolis/model/folder";

export interface DockerInfo { installed: boolean; running: boolean; version?: string | undefined }
export interface MachineInfo {
  platform: string; osLabel: string; arch: string; cpuModel: string;
  cpuCores: number; memoryTotalBytes: number; docker: DockerInfo;
}
export interface ContainerStats { available: boolean; running: number; total: number }
export interface MachineStats {
  cpuPercent: number; memoryUsedBytes: number; memoryTotalBytes: number;
  containers: ContainerStats; sampledAt: number;
}
export interface AuthProbe {
  id: "claude-code" | "codex" | "ollama"; label: string; installed: boolean;
  loggedIn: boolean; running?: boolean | undefined; models?: string[] | undefined; detail: string;
}
export interface CliInfo { installed: boolean; version?: string | undefined; installCommand?: string | undefined }
export interface RunOperationStatus {
  action: "start" | "stop"; state: "in_progress" | "succeeded" | "failed";
  startedAt: number; finishedAt?: number | undefined; message: string;
}
export interface MoltnetProbe { reachable: boolean; probed: boolean; address?: string | undefined; detail: string }
export interface SpawnfileRunState {
  state: "running" | "stopped" | "starting" | "stopping" | "unavailable";
  running: boolean; detail: string; projectDir?: string | undefined;
  operation?: RunOperationStatus | undefined; moltnet?: MoltnetProbe | undefined;
}
export interface ControlRunResult { ok: boolean; running: boolean; message: string }

export interface LiveRunProbes {
  detectMachine(): Promise<MachineInfo>;
  sampleStats(): Promise<MachineStats>;
  detectAuth(): Promise<AuthProbe[]>;
  detectClis(): Promise<{ spawnfile: CliInfo; simfile: CliInfo }>;
  probeRun(root: string, spawnfileInstalled: boolean): Promise<SpawnfileRunState>;
  probeMoltnet(root: string, projectDir?: string | null): Promise<MoltnetProbe>;
  controlRun(root: string, action: "start" | "stop", spawnfileInstalled: boolean): Promise<ControlRunResult>;
}

interface ExecResult {
  ok: boolean;
  notFound: boolean;
  stdout: string;
  stderr: string;
}

function runExec(bin: string, args: string[], timeoutMs = 1500, cwd?: string): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 512 * 1024, cwd }, (error, stdout, stderr) => {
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
  });
}

function osLabel(platform: string): string {
  if (platform === "darwin") return "macOS";
  if (platform === "linux") return "Linux";
  if (platform === "win32") return "Windows";
  return os.type();
}

function createCpuSampler(): () => number {
  let prev = os.cpus().map((c) => c.times);
  return () => {
    const next = os.cpus().map((c) => c.times);
    let idleDelta = 0;
    let totalDelta = 0;
    for (let i = 0; i < next.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (!a || !b) continue;
      const aTotal = a.user + a.nice + a.sys + a.idle + a.irq;
      const bTotal = b.user + b.nice + b.sys + b.idle + b.irq;
      idleDelta += Math.max(0, b.idle - a.idle);
      totalDelta += Math.max(0, bTotal - aTotal);
    }
    prev = next;
    if (totalDelta <= 0) {
      const cores = Math.max(1, next.length);
      const load = os.loadavg()[0] ?? 0;
      return Math.min(100, Math.max(0, Math.round((load / cores) * 100)));
    }
    return Math.min(100, Math.max(0, Math.round((1 - idleDelta / totalDelta) * 100)));
  };
}

async function sampleMemoryUsedBytes(totalBytes: number): Promise<number> {
  if (process.platform === "darwin") {
    const res = await runExec("vm_stat", [], 800);
    if (res.ok) {
      const pageSizeMatch = /page size of (\d+) bytes/i.exec(res.stdout);
      const pageSize = pageSizeMatch ? Number(pageSizeMatch[1]) : 16384;
      const pages = (label: string): number => {
        const match = new RegExp(`^${label}:\\s+(\\d+)\\.`, "m").exec(res.stdout);
        return match ? Number(match[1]) : 0;
      };
      const usedPages = pages("Pages active") + pages("Pages wired down") + pages("Pages occupied by compressor");
      if (usedPages > 0) return Math.min(totalBytes, usedPages * pageSize);
    }
  }
  return Math.max(0, totalBytes - os.freemem());
}

async function detectDocker(): Promise<DockerInfo> {
  const res = await runExec("docker", ["info", "--format", "{{.ServerVersion}}"], 3500);
  if (res.ok) {
    const version = res.stdout.trim();
    return { installed: true, running: true, ...(version ? { version } : {}) };
  }
  if (res.notFound) return { installed: false, running: false };
  return { installed: true, running: false };
}

async function sampleContainers(): Promise<ContainerStats> {
  const res = await runExec("docker", ["ps", "-a", "--format", "{{.State}}"], 1500);
  if (!res.ok) return { available: false, running: 0, total: 0 };
  const states = res.stdout.split(/\r?\n/u).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const running = states.filter((s) => s === "running").length;
  return { available: true, running, total: states.length };
}

async function probeClaudeAuth(): Promise<AuthProbe> {
  const res = await runExec("claude", ["auth", "status"], 3500);
  if (res.notFound) {
    return { id: "claude-code", label: "Claude Code", installed: false, loggedIn: false, detail: "CLI not found" };
  }
  if (res.ok) {
    try {
      const parsed = JSON.parse(res.stdout) as { loggedIn?: unknown };
      if (parsed.loggedIn === true) {
        return { id: "claude-code", label: "Claude Code", installed: true, loggedIn: true, detail: "Host CLI signed in" };
      }
    } catch {
      if (/logged\s*in/i.test(res.stdout)) {
        return { id: "claude-code", label: "Claude Code", installed: true, loggedIn: true, detail: "Host CLI signed in" };
      }
    }
  }
  return { id: "claude-code", label: "Claude Code", installed: true, loggedIn: false, detail: "Host CLI signed out" };
}

async function probeCodexAuth(): Promise<AuthProbe> {
  const res = await runExec("codex", ["login", "status"], 3500);
  if (res.notFound) {
    return { id: "codex", label: "Codex", installed: false, loggedIn: false, detail: "CLI not found" };
  }
  const combined = res.stdout + "\n" + res.stderr;
  if (res.ok && /logged in/i.test(combined) && !/not logged in/i.test(combined)) {
    return { id: "codex", label: "Codex", installed: true, loggedIn: true, detail: "Host CLI signed in" };
  }
  return { id: "codex", label: "Codex", installed: true, loggedIn: false, detail: "Host CLI signed out" };
}

async function probeOllama(): Promise<AuthProbe> {
  const cli = await runExec("ollama", ["--version"], 1000);
  let running = false;
  let models: string[] = [];
  try {
    const response = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(800) });
    if (response.ok) {
      running = true;
      const body = (await response.json()) as { models?: { name?: unknown }[] };
      models = (body.models ?? [])
        .map((m) => (typeof m.name === "string" ? m.name.trim() : ""))
        .filter(Boolean)
        .slice(0, 20);
    }
  } catch {
    // Local Ollama server is not running.
  }
  const installed = !cli.notFound || running;
  const detail = running
    ? models.length ? `Ollama ready (${models.length})` : "Ollama ready"
    : installed ? "Ollama stopped" : "Not installed";
  return { id: "ollama", label: "Ollama", installed, loggedIn: running, running, models, detail };
}

export async function resolveProjectSpawnfileDir(root: string): Promise<string | null> {
  for (const name of ["Spawnfile", "Spawnfile.yaml", "Spawnfile.yml", "spawnfile.yaml", "spawnfile.yml"]) {
    if (await readContained(root, name, 64_000)) return root;
  }
  const pointer = await readContained(root, ".noopolis/current.json", 64_000);
  if (pointer) {
    try {
      const parsed = JSON.parse(pointer.toString("utf8")) as { revision?: unknown };
      if (typeof parsed.revision === "string" && /^[a-f0-9]{64}$/.test(parsed.revision)) {
        const revRel = ".noopolis/revisions/" + parsed.revision;
        const manifest = await readContained(root, revRel + "/Spawnfile", 64_000);
        if (manifest) return path.join(root, revRel);
      }
    } catch {
      // Ignore corrupt pointer.
    }
  }
  return null;
}

function parseSpawnfileStatus(raw: string): { running: boolean; moltnet?: MoltnetProbe } {
  try {
    const doc = JSON.parse(raw) as Record<string, unknown>;
    const status = typeof doc["status"] === "string" ? doc["status"].toLowerCase() : "";
    const live = doc["live"] as Record<string, unknown> | undefined;
    const deployment = doc["deployment"] as Record<string, unknown> | undefined;
    const running =
      status === "running" || status === "healthy" || status === "up"
      || Boolean(live && (live["running"] === true || live["state"] === "running" || live["status"] === "running"))
      || Boolean(deployment && (deployment["running"] === true || deployment["state"] === "running"));
    const obs = Array.isArray(doc["observations"]) ? doc["observations"] : [];
    const netObs = obs.filter(
      (o): o is { key?: unknown; severity?: unknown; message?: unknown } =>
        typeof o === "object" && o !== null && (o as { key?: unknown }).key === "network.reachable",
    );
    if (netObs.length > 0) {
      const reachable = netObs.some((o) => o.severity === "ok");
      return { running, moltnet: { reachable, probed: true, detail: reachable ? "Running" : "Offline" } };
    }
    return { running };
  } catch {
    return { running: false };
  }
}

const LOOPBACK_LISTEN = /^(?:127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/i;

async function readLoopbackMoltnetAddr(dir: string): Promise<string | null> {
  const buf = await readContained(dir, "Moltnet", 64_000).catch(() => null);
  if (!buf) return null;
  try {
    const doc = parse(buf.toString("utf8")) as { server?: { listen_addr?: unknown } } | null;
    const addr = typeof doc?.server?.listen_addr === "string" ? doc.server.listen_addr.trim() : "";
    const match = LOOPBACK_LISTEN.exec(addr);
    if (!match) return null;
    const port = Number(match[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return addr;
  } catch {
    return null;
  }
}

async function probeLocalMoltnet(root: string, projectDir?: string | null): Promise<MoltnetProbe> {
  const addr = (projectDir ? await readLoopbackMoltnetAddr(projectDir) : null) ?? (await readLoopbackMoltnetAddr(root));
  if (!addr) return { reachable: false, probed: false, detail: "Offline" };
  try {
    const res = await fetch(`http://${addr}/healthz`, {
      redirect: "manual",
      signal: AbortSignal.timeout(800),
    });
    await res.body?.cancel().catch(() => {});
    const healthy = res.status >= 200 && res.status < 300;
    return { reachable: healthy, probed: true, address: addr, detail: healthy ? "Running" : "Offline" };
  } catch {
    return { reachable: false, probed: true, address: addr, detail: "Offline" };
  }
}

export function createDefaultProbes(): LiveRunProbes {
  const sampleCpu = createCpuSampler();
  return {
    async detectMachine() {
      const cpus = os.cpus();
      const cpuModel = (cpus[0]?.model ?? os.arch()).trim().replace(/\s+/g, " ");
      const docker = await detectDocker();
      return {
        platform: process.platform,
        osLabel: osLabel(process.platform),
        arch: process.arch,
        cpuModel,
        cpuCores: cpus.length,
        memoryTotalBytes: os.totalmem(),
        docker,
      };
    },
    async sampleStats() {
      const memoryTotalBytes = os.totalmem();
      const [memoryUsedBytes, containers] = await Promise.all([
        sampleMemoryUsedBytes(memoryTotalBytes),
        sampleContainers(),
      ]);
      return {
        cpuPercent: sampleCpu(),
        memoryUsedBytes,
        memoryTotalBytes,
        containers,
        sampledAt: Date.now(),
      };
    },
    async detectAuth() {
      return Promise.all([probeClaudeAuth(), probeCodexAuth(), probeOllama()]);
    },
    async detectClis() {
      const [sf, sim] = await Promise.all([
        runExec("spawnfile", ["--version"], 4000),
        runExec("simfile", ["--version"], 4000),
      ]);
      const version = (res: ExecResult): string | undefined => {
        const line = res.stdout.trim().split(/\r?\n/u)[0]?.trim();
        return res.ok && line ? line : undefined;
      };
      return {
        spawnfile: {
          installed: !sf.notFound && sf.ok,
          ...(version(sf) ? { version: version(sf) } : {}),
          installCommand: "npm install -g spawnfile",
        },
        simfile: {
          installed: !sim.notFound && sim.ok,
          ...(version(sim) ? { version: version(sim) } : {}),
        },
      };
    },
    async probeRun(root, spawnfileInstalled) {
      if (!spawnfileInstalled) {
        return { state: "unavailable", running: false, detail: "Spawnfile CLI not installed" };
      }
      const projectDir = await resolveProjectSpawnfileDir(root);
      if (!projectDir) {
        return { state: "stopped", running: false, detail: "Save project to folder before starting" };
      }
      const res = await runExec("spawnfile", ["status", projectDir, "--live", "--json", "--timeout", "1500"], 3000, root);
      if (res.ok) {
        const parsed = parseSpawnfileStatus(res.stdout);
        return {
          state: parsed.running ? "running" : "stopped",
          running: parsed.running,
          detail: parsed.running ? "Running" : "Stopped",
          projectDir,
          ...(parsed.moltnet ? { moltnet: parsed.moltnet } : {}),
        };
      }
      return { state: "stopped", running: false, detail: "Stopped", projectDir };
    },
    async probeMoltnet(root, projectDir) {
      return probeLocalMoltnet(root, projectDir);
    },
    async controlRun(root, action, spawnfileInstalled) {
      if (!spawnfileInstalled) {
        return { ok: false, running: false, message: "Spawnfile CLI not found. Run: npm install -g spawnfile" };
      }
      const projectDir = await resolveProjectSpawnfileDir(root);
      if (!projectDir) {
        return { ok: false, running: false, message: "No compiled Spawnfile found in this folder. Save first." };
      }
      const args = action === "start"
        ? ["up", projectDir, "--detach", "--json"]
        : ["down", projectDir, "--json"];
      const res = await runExec("spawnfile", args, action === "start" ? 60_000 : 30_000, root);
      if (!res.ok) {
        const errLine = (res.stderr || res.stdout).trim().split(/\r?\n/u).slice(-2).join(" ").slice(0, 240);
        return { ok: false, running: false, message: errLine || `spawnfile ${action} failed.` };
      }
      return {
        ok: true,
        running: action === "start",
        message: action === "start" ? "Started via Spawnfile CLI." : "Stopped via Spawnfile CLI.",
      };
    },
  };
}
