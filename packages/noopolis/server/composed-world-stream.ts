// Relays the composed run's world frames over SSE (/api/live-run/world-frames/stream) from the staging JSONL.
import type { IncomingMessage, ServerResponse } from "node:http";
import { readComposedRunState } from "./composed-run-state.ts";
import { journalCurrentPhase, readComposedJournal } from "./composed-run-journal.ts";
import { composedPhaseReached } from "./composed-run-phases.ts";
import { readLastWorldFrame, readWorldFrameLines, worldFramesLocation } from "./composed-staging.ts";
import { ensureWorldPump, worldPumpStatus } from "./composed-world-pump.ts";

export interface WorldStreamState {
  active: boolean;
  runId?: string | undefined;
  organizationReady: boolean;
  simTick: number;
  frameTick: number;
  ticksPerSecond: number;
  simSpeed: number;
  error?: string | undefined;
}

const STREAM_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  Connection: "keep-alive",
  "X-Content-Type-Options": "nosniff",
  "X-Accel-Buffering": "no",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The run state the stream reports: what is running, how far it has ticked and how fast. */
export async function readWorldStreamState(root: string): Promise<WorldStreamState> {
  const state = await readComposedRunState(root);
  if (!state || !pidAlive(state.pid)) {
    return { active: false, organizationReady: false, simTick: -1, frameTick: -1, ticksPerSecond: 0, simSpeed: 0 };
  }
  ensureWorldPump(root);
  const pump = worldPumpStatus(root);
  const journal = await readComposedJournal(state.journalPath);
  return {
    active: true,
    runId: state.runId,
    organizationReady: composedPhaseReached(journalCurrentPhase(journal), "organization_ready"),
    simTick: pump?.simTick ?? -1,
    frameTick: pump?.frameTick ?? -1,
    ticksPerSecond: pump?.ticksPerSecond ?? 0,
    simSpeed: pump?.simSpeed ?? 0,
    ...(pump?.error ? { error: pump.error } : {}),
  };
}

function event(res: ServerResponse, name: string, data: unknown): void {
  res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Streams `state` events about once a second and a `frame` event for every world frame the run produces. */
export async function streamWorldFrames(root: string, _req: IncomingMessage, res: ServerResponse, intervalMs = 250): Promise<void> {
  res.writeHead(200, STREAM_HEADERS);
  res.write(": noopolis world frames\n\n");
  let closed = false;
  // `res` closes with the connection; `req` closes as soon as the (empty) request body is read.
  res.on("close", () => { closed = true; });
  let followed: { runOutDir: string; file: string; offset: number } | null = null;
  let lastStateAt = 0;
  let lastStateJson = "";
  const tick = async (): Promise<void> => {
    const state = await readWorldStreamState(root);
    const now = Date.now();
    const stateJson = JSON.stringify(state);
    if (stateJson !== lastStateJson || now - lastStateAt >= 1000) {
      lastStateJson = stateJson;
      lastStateAt = now;
      event(res, "state", state);
    }
    if (!state.active) {
      followed = null;
      return;
    }
    const run = await readComposedRunState(root);
    if (!run) return;
    const where = await worldFramesLocation(run.runOutDir);
    if (!where) return;
    if (!followed || followed.file !== where.file) {
      const last = await readLastWorldFrame(where.file);
      followed = { runOutDir: run.runOutDir, file: where.file, offset: last.endOffsetBytes };
      if (last.line) event(res, "frame", { tick: last.line.tick, frame: last.line.frame });
      return;
    }
    const next = await readWorldFrameLines(followed.file, followed.offset);
    followed.offset = next.nextOffsetBytes;
    for (const line of next.lines) event(res, "frame", { tick: line.tick, frame: line.frame });
  };
  let busy = false;
  const poll = (): void => {
    if (closed || busy) return;
    busy = true;
    tick().catch(() => { /* a failed poll retries on the next interval */ }).finally(() => { busy = false; });
  };
  const timer = setInterval(poll, intervalMs);
  poll();
  await new Promise<void>((resolve) => {
    const done = (): void => { clearInterval(timer); resolve(); };
    if (closed) done();
    res.on("close", done);
  });
  if (!res.writableEnded) res.end();
}
