// Browser client for the CLI's composed-run world frames: a live SSE stream while a simfile run is going, and
// recorded frames from sealed run folders for replay. Local launcher only; the session token travels in a header,
// so the stream is read with fetch (EventSource cannot set headers).
import { hasLocalLauncher, liveRunHeaders } from "./live-run-client.ts";

export interface ComposedWorldState {
  active: boolean;
  runId?: string | undefined;
  organizationReady: boolean;
  /** Latest simfile dynamics tick, or -1. */
  simTick: number;
  /** Latest world frame tick the server wrote, or -1. */
  frameTick: number;
  ticksPerSecond: number;
  /** Simulated seconds per real second. */
  simSpeed: number;
  error?: string | undefined;
}

export interface ComposedFrameEvent {
  tick: number;
  frame: Record<string, unknown>;
}

export interface ComposedStreamHandlers {
  onState(state: ComposedWorldState): void;
  onFrame(event: ComposedFrameEvent): void;
  /** The connection dropped; the stream retries on its own. */
  onDisconnect?(message: string): void;
}

export interface ReplayRun {
  id: string;
  frames: { count: number; firstTick: number; lastTick: number } | null;
}

export interface SseBlock { event: string; data: string }

/** Splits complete `event:`/`data:` blocks off a text buffer and returns the unfinished rest. */
export function parseSseBlocks(buffer: string): { blocks: SseBlock[]; rest: string } {
  const blocks: SseBlock[] = [];
  let rest = buffer;
  for (let cut = rest.indexOf("\n\n"); cut >= 0; cut = rest.indexOf("\n\n")) {
    const raw = rest.slice(0, cut);
    rest = rest.slice(cut + 2);
    let event = "message";
    const data: string[] = [];
    for (const line of raw.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (data.length) blocks.push({ event, data: data.join("\n") });
  }
  return { blocks, rest };
}

function isFrameEvent(value: unknown): value is ComposedFrameEvent {
  if (typeof value !== "object" || value === null) return false;
  const row = value as { tick?: unknown; frame?: unknown };
  return typeof row.tick === "number" && typeof row.frame === "object" && row.frame !== null && !Array.isArray(row.frame);
}

function isState(value: unknown): value is ComposedWorldState {
  return typeof value === "object" && value !== null && typeof (value as { active?: unknown }).active === "boolean";
}

export function dispatchSseBlock(block: SseBlock, handlers: ComposedStreamHandlers): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(block.data);
  } catch {
    return;
  }
  if (block.event === "state" && isState(parsed)) handlers.onState(parsed);
  else if (block.event === "frame" && isFrameEvent(parsed)) handlers.onFrame(parsed);
}

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 5000;

/** Follows the live world stream until the returned function is called. Returns a no-op without a local launcher. */
export function openComposedWorldStream(handlers: ComposedStreamHandlers): () => void {
  if (!hasLocalLauncher()) return () => {};
  let closed = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = RETRY_MIN_MS;

  const run = async (): Promise<void> => {
    controller = new AbortController();
    try {
      const response = await fetch("/api/live-run/world-frames/stream", {
        cache: "no-store",
        headers: liveRunHeaders(false),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error(`World frame stream answered ${response.status}.`);
      delay = RETRY_MIN_MS;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseBlocks(buffer);
        buffer = parsed.rest;
        for (const block of parsed.blocks) dispatchSseBlock(block, handlers);
      }
      throw new Error("World frame stream ended.");
    } catch (err) {
      if (closed) return;
      handlers.onDisconnect?.(err instanceof Error ? err.message : "World frame stream dropped.");
      timer = setTimeout(() => { void run(); }, delay);
      delay = Math.min(RETRY_MAX_MS, delay * 2);
    }
  };
  void run();
  return () => {
    closed = true;
    clearTimeout(timer);
    controller?.abort();
  };
}

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || fallback);
  return data;
}

/** Sealed run folders in this project, newest first. */
export async function fetchReplayRuns(signal?: AbortSignal): Promise<ReplayRun[]> {
  const response = await fetch("/api/live-run/replay/runs", {
    cache: "no-store",
    headers: liveRunHeaders(false),
    ...(signal ? { signal } : {}),
  });
  return (await readJson<{ runs: ReplayRun[] }>(response, "Could not list sealed runs.")).runs;
}

/** The recorded frame at `tick`, or the nearest earlier one. Works with Docker, Spawnfile and Simfile off. */
export async function fetchReplayFrame(run: string, tick: number, signal?: AbortSignal): Promise<ComposedFrameEvent> {
  const query = new URLSearchParams({ run, tick: String(Math.max(0, Math.floor(tick))) });
  const response = await fetch(`/api/live-run/replay/frame?${query.toString()}`, {
    cache: "no-store",
    headers: liveRunHeaders(false),
    ...(signal ? { signal } : {}),
  });
  return readJson<ComposedFrameEvent>(response, "Could not read the recorded frame.");
}
