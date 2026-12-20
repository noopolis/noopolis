// A place's unfinished What if setup, kept in this browser so a reload opens it as it was left: the step, arm B's
// change and its settings, what both arms share, the window, the pairs and the chosen moment. What is read back is
// checked against what the setup offers now; a field that no longer fits (a person gone, an option removed) falls back
// to its default, and a chosen moment counts only while it is still saved for the run playing now.
import { whatifDraftKey } from "../shared/index.ts";

export interface BranchDraft {
  step: string;
  kind: string;
  person: string;
  credit: number;
  after: number;
  text: string;
  channel: string;
  building: string;
  /** The scheduled message the changed arm withholds, by id. */
  withheld: string;
  /** The arm the change applies to: "B" (the default) or "A". */
  changed: string;
  shared: number | null;
  window: number;
  trials: number;
  /** The instruments compared, the primary outcome and the clock span it is counted over. */
  measures: string[];
  primary: string;
  span: string;
  moment: { run: string; tick: number } | null;
}

/** What the setup offers now, which a kept field must still be one of. */
export interface DraftChoices {
  steps: readonly string[];
  kinds: readonly string[];
  people: readonly string[];
  channels: readonly string[];
  buildings: readonly string[];
  /** The ids of the messages the design schedules. */
  messages: readonly string[];
  windows: readonly number[];
  trials: readonly number[];
  measures: readonly string[];
  primaries: readonly string[];
  spans: readonly string[];
  maxText: number;
}

const ARMS = ["A", "B"] as const;
export const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const amount = (value: unknown): number | undefined => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000 ? value : undefined);

/** The kept fields that still fit, each on its own; nothing when there is no setup or it cannot be read. */
export function readDraft(projectId: string, place: string, choices: DraftChoices, store: Pick<Storage, "getItem"> = localStorage): Partial<BranchDraft> {
  let raw: unknown;
  try { raw = JSON.parse(store.getItem(whatifDraftKey(projectId, place)) ?? "null"); } catch { return {}; }
  return draftOf(raw, choices);
}

/** The fields of a kept setup that still fit what the setup offers now. */
export function draftOf(raw: unknown, choices: DraftChoices): Partial<BranchDraft> {
  if (!isRecord(raw)) return {};
  const one = <T>(value: unknown, of: readonly T[]): T | undefined => (of.includes(value as T) ? (value as T) : undefined);
  const moment = raw["moment"] === null ? null
    : isRecord(raw["moment"]) && typeof raw["moment"]["run"] === "string" && amount(raw["moment"]["tick"]) !== undefined
      ? { run: raw["moment"]["run"], tick: raw["moment"]["tick"] as number } : undefined;
  const fields: { [K in keyof BranchDraft]: BranchDraft[K] | undefined } = {
    step: one(raw["step"], choices.steps), kind: one(raw["kind"], choices.kinds), person: one(raw["person"], choices.people),
    channel: one(raw["channel"], choices.channels), building: one(raw["building"], choices.buildings), withheld: one(raw["withheld"], choices.messages), changed: one(raw["changed"], ARMS),
    window: one(raw["window"], choices.windows), trials: one(raw["trials"], choices.trials),
    measures: Array.isArray(raw["measures"]) && raw["measures"].length > 0 && raw["measures"].every((m) => choices.measures.includes(m as string))
      ? [...new Set(raw["measures"] as string[])] : undefined,
    primary: one(raw["primary"], choices.primaries), span: one(raw["span"], choices.spans),
    credit: amount(raw["credit"]), after: amount(raw["after"]),
    text: typeof raw["text"] === "string" && raw["text"].length <= choices.maxText ? raw["text"] : undefined,
    shared: raw["shared"] === null ? null : amount(raw["shared"]), moment,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<BranchDraft>;
}

/** Keeps the setup; returns why it could not be kept, or undefined. */
export function saveDraft(projectId: string, place: string, draft: BranchDraft, store: Pick<Storage, "setItem"> = localStorage): string | undefined {
  try {
    store.setItem(whatifDraftKey(projectId, place), JSON.stringify(draft));
    return undefined;
  } catch (error) {
    return "This setup could not be kept in this browser (" + (error instanceof Error ? error.message : String(error)) + "). It stays until the page closes.";
  }
}
