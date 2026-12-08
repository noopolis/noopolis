// What a run records about a mind turn. The key and the prompt text stay out.

export interface MindProvenance {
  decision_id: string;
  agent: string;
  model: string;
  tokens: { input: number; output: number };
  prompt_digest: string;
  tool_calls: readonly string[];
}

export interface MindRunRecord {
  recomputable: false;
  model: string;
  lines: { actions: unknown[]; minds: MindProvenance[] }[];
}

const hex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** SHA-256 of the prompt. The caller keeps the prompt itself. */
export async function promptDigest(prompt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(prompt));
  return hex(digest);
}

export function sealMindRun(model: string, lines: MindRunRecord["lines"]): MindRunRecord {
  return { recomputable: false, model, lines };
}

/** Replay applies recorded actions and never asks a model. */
export function replayMindRun(record: MindRunRecord, apply: (actions: unknown[]) => void): void {
  for (const line of record.lines) apply(line.actions);
}
