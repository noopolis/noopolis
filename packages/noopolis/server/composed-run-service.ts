// Starts and stops simfile composed runs for the live-run panel; tracks the child process and journal.
import { spawn, type ChildProcess } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { parseSpawnfileStatus, registerComposedRunKiller, runExec } from "./live-run-exec.ts";
import {
  clearComposedRunState,
  defaultDockerContext,
  readComposedRunState,
  resolveSimfilePath,
  writeComposedRunState,
  type ComposedRunState,
} from "./composed-run-state.ts";
import { journalOrganizationReady, journalRunId, readComposedJournal } from "./composed-run-journal.ts";
import { resolveProjectSpawnfileDir } from "./live-run-project-paths.ts";
import { ensureWorldPump, stopWorldPump, worldPumpStatus } from "./composed-world-pump.ts";

let activeChild: ChildProcess | null = null;

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function resolveCli(bin: string): Promise<string> {
  const res = await runExec("which", [bin], 4000);
  const line = res.stdout.trim().split(/\r?\n/u)[0]?.trim();
  if (res.ok && line) return line;
  return bin;
}

/** The Docker context the run targets: DOCKER_CONTEXT, else the CLI's current one (Colima, Docker Desktop, ...). */
async function resolveDockerContext(): Promise<string> {
  const fromEnv = process.env["DOCKER_CONTEXT"]?.trim();
  if (fromEnv) return fromEnv;
  const res = await runExec("docker", ["context", "show"], 3000);
  const current = res.stdout.trim().split(/\r?\n/u)[0]?.trim();
  return res.ok && current ? current : defaultDockerContext();
}

async function runManifestSealed(runDir: string): Promise<boolean> {
  try {
    await access(path.join(runDir, "manifest.json"));
    return true;
  } catch {
    return false;
  }
}

async function refreshStateFromJournal(root: string, state: ComposedRunState): Promise<ComposedRunState> {
  const journal = await readComposedJournal(state.journalPath);
  const next: ComposedRunState = {
    ...state,
    ...(journalOrganizationReady(journal) ? { organizationReady: true } : {}),
    ...(journalRunId(journal) ? { runId: journalRunId(journal)! } : {}),
  };
  if (await runManifestSealed(state.runOutDir)) next.sealedRunPath = state.runOutDir;
  await writeComposedRunState(root, next);
  return next;
}

export async function killActiveComposedRun(graceMs = 1500): Promise<void> {
  const child = activeChild;
  activeChild = null;
  if (!child?.pid) return;
  try {
    if (process.platform !== "win32") process.kill(-child.pid, "SIGTERM");
    else child.kill("SIGTERM");
  } catch { /* gone */ }
  const deadline = Date.now() + graceMs;
  while (pidAlive(child.pid) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
  try {
    // Whatever the run left in its process group goes with it.
    if (process.platform !== "win32") process.kill(-child.pid, "SIGKILL");
    else if (pidAlive(child.pid)) child.kill("SIGKILL");
  } catch { /* gone */ }
}

export async function probeComposedRun(root: string, spawnfileInstalled: boolean): Promise<{
  state: "running" | "stopped" | "starting" | "stopping" | "unavailable";
  running: boolean;
  detail: string;
  projectDir?: string;
  organizationReady?: boolean;
  sealedRunPath?: string;
  composedTick?: number;
  composedTicksPerSecond?: number;
  composedSimSpeed?: number;
  composedError?: string;
}> {
  const projectDir = await resolveProjectSpawnfileDir(root);
  const simfilePath = await resolveSimfilePath(root);
  if (!simfilePath) {
    return { state: "stopped", running: false, detail: "Save project to folder before starting" };
  }
  if (!spawnfileInstalled) {
    return { state: "unavailable", running: false, detail: "Spawnfile CLI not installed" };
  }
  let stored = await readComposedRunState(root);
  if (!stored) {
    return { state: "stopped", running: false, detail: "Stopped", projectDir: projectDir ?? root };
  }
  stored = await refreshStateFromJournal(root, stored);
  const alive = pidAlive(stored.pid);
  if (alive) {
    ensureWorldPump(root);
    const pump = worldPumpStatus(root);
    const ticks = {
      ...(pump && pump.simTick >= 0 ? { composedTick: pump.simTick } : {}),
      ...(pump?.active ? { composedTicksPerSecond: pump.ticksPerSecond, composedSimSpeed: pump.simSpeed } : {}),
      ...(pump?.error ? { composedError: pump.error } : {}),
    };
    const ready = stored.organizationReady === true;
    if (ready && projectDir) {
      const res = await runExec("spawnfile", ["status", projectDir, "--live", "--json", "--timeout", "1500"], 3000, root);
      const parsed = res.stdout.trim() ? parseSpawnfileStatus(res.stdout) : null;
      if (parsed?.running) {
        return {
          state: "running",
          running: true,
          detail: "Running",
          projectDir,
          organizationReady: true,
          ...ticks,
        };
      }
    }
    return {
      state: ready ? "running" : "starting",
      running: ready,
      detail: ready ? "Running" : "Starting composed run",
      projectDir: projectDir ?? root,
      organizationReady: ready,
      ...ticks,
    };
  }
  stopWorldPump(root);
  const sealed = stored.sealedRunPath ?? (await runManifestSealed(stored.runOutDir) ? stored.runOutDir : undefined);
  await clearComposedRunState(root);
  return {
    state: "stopped",
    running: false,
    detail: sealed ? "Stopped" : "Composed run ended",
    projectDir: projectDir ?? root,
    ...(sealed ? { sealedRunPath: sealed } : {}),
  };
}

export async function startComposedRun(root: string, spawnfileInstalled: boolean, simfileInstalled: boolean): Promise<{
  ok: boolean;
  running: boolean;
  message: string;
}> {
  if (!simfileInstalled) {
    return { ok: false, running: false, message: "Simfile CLI not found." };
  }
  if (!spawnfileInstalled) {
    return { ok: false, running: false, message: "Spawnfile CLI not found. Run: npm install -g spawnfile" };
  }
  const projectDir = await resolveProjectSpawnfileDir(root);
  if (!projectDir) {
    return { ok: false, running: false, message: "No compiled Spawnfile found in this folder. Save first." };
  }
  const simfilePath = await resolveSimfilePath(root);
  if (!simfilePath) {
    return { ok: false, running: false, message: "No Simfile found in this folder. Export first." };
  }
  const existing = await readComposedRunState(root);
  if (existing && pidAlive(existing.pid)) {
    return { ok: false, running: true, message: "A composed run is already starting or running." };
  }
  await clearComposedRunState(root);
  const runId = `noopolis-${Date.now().toString(36)}`;
  const supportRoot = path.join(root, ".noopolis", "composed-support", runId);
  const runOutDir = path.join(root, ".noopolis", "runs", runId);
  const journalPath = path.join(supportRoot, "journal", "phase-journal.json");
  const spawnfileBin = process.env["SPAWNFILE_BIN"] || (await resolveCli("spawnfile"));
  const dockerContext = await resolveDockerContext();
  const simfileBin = await resolveCli("simfile");
  const relSimfile = path.relative(projectDir, simfilePath) || "Simfile";
  const child = spawn(
    simfileBin,
    ["run", relSimfile, "--view", "--context", dockerContext, "--run-id", runId, "--out", path.resolve(runOutDir)],
    {
      cwd: projectDir,
      detached: process.platform !== "win32",
      stdio: "ignore",
      env: {
        ...process.env,
        SPAWNFILE_BIN: spawnfileBin,
        SIMFILE_COMPOSED_SUPPORT_ROOT: supportRoot,
      },
    },
  );
  activeChild = child;
  if (!child.pid) {
    activeChild = null;
    return { ok: false, running: false, message: "Could not start simfile run." };
  }
  const state: ComposedRunState = {
    version: 1,
    pid: child.pid,
    startedAt: Date.now(),
    projectDir,
    simfilePath,
    runId,
    supportRoot,
    journalPath,
    runOutDir,
    dockerContext,
  };
  await writeComposedRunState(root, state);
  ensureWorldPump(root);
  child.once("exit", () => {
    if (activeChild === child) activeChild = null;
  });
  return { ok: true, running: false, message: "Started simfile run --view." };
}

export async function stopComposedRun(root: string): Promise<{ ok: boolean; running: boolean; message: string }> {
  const state = await readComposedRunState(root);
  if (!state) {
    return { ok: true, running: false, message: "Stopped." };
  }
  const pid = state.pid;
  if (pidAlive(pid)) {
    try {
      if (process.platform !== "win32") process.kill(-pid, "SIGTERM");
      else process.kill(pid, "SIGTERM");
    } catch { /* gone */ }
  }
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (!pidAlive(pid)) break;
    if (await runManifestSealed(state.runOutDir)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (pidAlive(pid)) {
    try {
      if (process.platform !== "win32") process.kill(-pid, "SIGKILL");
      else process.kill(pid, "SIGKILL");
    } catch { /* gone */ }
  }
  stopWorldPump(root);
  await refreshStateFromJournal(root, state);
  if (await runManifestSealed(state.runOutDir)) {
    await clearComposedRunState(root);
    return { ok: true, running: false, message: "Composed run sealed." };
  }
  await clearComposedRunState(root);
  return { ok: true, running: false, message: "Composed run stopped." };
}

registerComposedRunKiller(killActiveComposedRun);