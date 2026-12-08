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