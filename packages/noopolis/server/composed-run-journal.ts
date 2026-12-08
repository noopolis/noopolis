import { readFile } from "node:fs/promises";
import { composedPhaseReached } from "./composed-run-phases.ts";

export async function readComposedJournal(journalPath: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(journalPath, "utf8")) as unknown;
  } catch {
    return null;
  }
}

export function journalCurrentPhase(journal: unknown): string | undefined {
  if (typeof journal !== "object" || journal === null) return undefined;
  const phase = (journal as { current_phase?: unknown }).current_phase;
  return typeof phase === "string" ? phase : undefined;
}

export function journalOrganizationReady(journal: unknown): boolean {
  return composedPhaseReached(journalCurrentPhase(journal), "organization_ready");
}

export function journalRunId(journal: unknown): string | undefined {
  if (typeof journal !== "object" || journal === null) return undefined;
  const request = (journal as { request?: { run_id?: unknown } }).request;
  return typeof request?.run_id === "string" ? request.run_id : undefined;
}
function phaseTime(journal: unknown, phase: string): number | undefined {
  if (typeof journal !== "object" || journal === null) return undefined;
  const entries = (journal as { entries?: unknown }).entries;
  if (!Array.isArray(entries)) return undefined;
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as { phase?: unknown; recorded_at?: unknown };
    if (row.phase !== phase || typeof row.recorded_at !== "string") continue;
    const at = Date.parse(row.recorded_at);
    if (Number.isFinite(at)) return at;
  }
  return undefined;
}

/**
 * The world's dynamics tick implied by the phase journal, or -1 before the world's first tick. The composed world
 * ticks once a second from `tick_1`; a run without a live viewer trace publishes no per-tick frames while it runs,
 * so the journal's clock is the live tick source. Ticking stops at the `terminal` phase.
 */
export function journalWorldTick(journal: unknown, nowMs: number): number {
  const first = phaseTime(journal, "tick_1");
  if (first === undefined) return -1;
  const end = Math.min(nowMs, phaseTime(journal, "terminal") ?? nowMs);
  return Math.max(1, 1 + Math.floor((end - first) / 1000));
}
