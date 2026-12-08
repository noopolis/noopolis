// Browser client for the CLI's token-protected loopback Live Run endpoints (/api/live-run/*).
// Returns false for hasLocalLauncher() on website/static builds so Live Run chrome never renders there.
import type { ExecutionModelTarget, RoomSummary, Runtime, RunTargetsFile } from "@noopolis/model";

export interface LiveRunDockerInfo {
  installed: boolean;
  running: boolean;
  version?: string | undefined;
}

export interface LiveRunMachineInfo {
  platform: string;
  osLabel: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  memoryTotalBytes: number;
  docker: LiveRunDockerInfo;
}

export interface LiveRunContainerStats {
  available: boolean;
  running: number;
  total: number;
}

export interface LiveRunAuthProbe {
  id: "claude-code" | "codex" | "ollama";
  label: string;
  installed: boolean;
  loggedIn: boolean;
  running?: boolean | undefined;
  models?: string[] | undefined;
  detail: string;
}

export interface LiveRunCliInfo {
  installed: boolean;
  version?: string | undefined;
  installCommand?: string | undefined;
}

export interface LiveRunOperationStatus {
  action: "start" | "stop";
  state: "in_progress" | "succeeded" | "failed";
  startedAt: number;
  finishedAt?: number | undefined;
  message: string;
}

export interface LiveRunProcessState {
  state: "running" | "stopped" | "starting" | "stopping" | "unavailable";
  running: boolean;
  detail: string;
  projectDir?: string | undefined;
  operation?: LiveRunOperationStatus | undefined;
  /** The simfile run reached organization_ready. */
  organizationReady?: boolean | undefined;
  /** Run folder of the last sealed composed run. */
  sealedRunPath?: string | undefined;
  /** Latest simfile dynamics tick, ticks per real second and simulated seconds per real second. */
  composedTick?: number | undefined;
  composedTicksPerSecond?: number | undefined;
  composedSimSpeed?: number | undefined;
  composedError?: string | undefined;
}

export interface LiveRunMoltnetProbe {
  reachable: boolean;
  probed: boolean;
  address?: string | undefined;
  detail: string;
}

export interface LiveRunAgentFileInfo {
  file: string;
  hash: string;
}

export interface LiveRunStatus {
  machine: LiveRunMachineInfo;
  clis: { spawnfile: LiveRunCliInfo; simfile: LiveRunCliInfo };
  auth: LiveRunAuthProbe[];
  targets: RunTargetsFile;
  run: LiveRunProcessState;
  moltnet: LiveRunMoltnetProbe;
  rooms: RoomSummary[];
  agentFiles: Record<string, LiveRunAgentFileInfo>;
  /** Affordances each agent is granted in the session world. Acts are queued until the live binding lands. */
  world?: { affordances: Record<string, string[]>; actStub: boolean } | undefined;
}

export interface LiveRunMachineStats {
  cpuPercent: number;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  containers: LiveRunContainerStats;
  sampledAt: number;
  run: LiveRunProcessState;
  moltnet: LiveRunMoltnetProbe;
}

export interface LiveRunActionResult {
  ok: boolean;
  accepted?: boolean | undefined;
  inProgress?: boolean | undefined;
  action?: "start" | "stop" | undefined;
  running: boolean;
  message?: string | undefined;
  error?: string | undefined;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function localSessionToken(): string | null {
  if (typeof document === "undefined" || typeof location === "undefined") return null;
  if (!LOOPBACK_HOSTS.has(location.hostname) || location.protocol !== "http:") return null;
  if (!document.querySelector('meta[name="noopolis-folder"]')) return null;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="noopolis-token"]');
  const token = meta?.content?.trim() ?? "";
  return token || null;
}

export function hasLocalLauncher(): boolean {
  return localSessionToken() !== null;
}

export function liveRunHeaders(write = false): Record<string, string> {
  return authHeaders(write);
}

function authHeaders(write = false): Record<string, string> {
  const token = localSessionToken();
  if (!token) throw new Error("Local launcher session token is unavailable.");
  return write
    ? { "X-Noopolis-Token": token, "Content-Type": "application/json" }
    : { "X-Noopolis-Token": token };
}

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!response.ok || !data) {
    throw new Error(data?.error || data?.message || fallback);
  }
  return data;
}

export async function fetchLiveRunStatus(signal?: AbortSignal): Promise<LiveRunStatus> {
  const response = await fetch("/api/live-run/status", {
    cache: "no-store",
    headers: authHeaders(false),
    ...(signal ? { signal } : {}),
  });
  return readJson<LiveRunStatus>(response, "Could not read local run status.");
}

export async function fetchLiveRunStats(signal?: AbortSignal): Promise<LiveRunMachineStats> {
  const response = await fetch("/api/live-run/stats", {
    cache: "no-store",
    headers: authHeaders(false),
    ...(signal ? { signal } : {}),
  });
  return readJson<LiveRunMachineStats>(response, "Could not read machine stats.");
}

export async function saveLiveRunTargets(targets: RunTargetsFile): Promise<RunTargetsFile> {
  const response = await fetch("/api/live-run/targets", {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(targets),
  });
  return readJson<RunTargetsFile>(response, "Could not save run targets.");
}

export interface LiveRunAgentPatchRequest {
  agentId: string;
  expectedHash: string;
  runtime?: string | undefined;
  model?: ExecutionModelTarget | undefined;
}

export interface LiveRunAgentPatchResult {
  ok: boolean;
  file: string;
  agentId: string;
  hash: string;
  runtime?: Runtime | undefined;
  execution?: Record<string, unknown> | undefined;
}

export async function saveLiveRunAgent(patch: LiveRunAgentPatchRequest): Promise<LiveRunAgentPatchResult> {
  const response = await fetch("/api/live-run/agent", {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(patch),
  });
  return readJson<LiveRunAgentPatchResult>(response, "Could not update agent Spawnfile.");
}

export async function triggerLiveRun(action: "start" | "stop"): Promise<LiveRunActionResult> {
  const response = await fetch("/api/live-run/" + action, {
    method: "POST",
    headers: authHeaders(true),
    body: "{}",
  });
  const data = (await response.json().catch(() => null)) as LiveRunActionResult | null;
  if (!data) throw new Error("Could not reach the local launcher.");
  if (!response.ok) return { ok: false, running: false, message: data.error || data.message || `Could not ${action} run.` };
  return data;
}

export interface LiveRunWorldActRequest {
  agentId: string;
  affordance: string;
  target?: string | undefined;
  input?: unknown;
}

export interface LiveRunWorldActResult {
  ok: boolean;
  queued: boolean;
  /** False while acts are only queued as files and do not reach the live world. */
  forwarded: boolean;
  file?: string | undefined;
}

export async function postLiveRunWorldAct(act: LiveRunWorldActRequest): Promise<LiveRunWorldActResult> {
  const response = await fetch("/api/live-run/world-act", {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(act),
  });
  return readJson<LiveRunWorldActResult>(response, "Could not send the world act.");
}
