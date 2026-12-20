// A place's unfinished What if setup, kept in this browser so a reload opens it as it was left: the step, arm B's
// change and its settings, what both arms share, the window, the pairs and the chosen moment. What is read back is
// checked against what the setup offers now; a field that no longer fits (a person gone, an option removed) falls back
// to its default, and a chosen moment counts only while it is still saved for the run playing now.
import { whatifDraftKey, whatifVariantsKey } from "../shared/index.ts";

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
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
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

/** A setup kept under a name, so one place can hold several to reopen: the name, when it was saved and the setup. */
export interface BranchVariant { name: string; saved: number; draft: unknown }
export const MAX_VARIANTS = 8, MAX_NAME = 40;

/** A place's named drafts, newest saved first; entries that cannot be read are left out. */
export function readVariants(projectId: string, place: string, store: Pick<Storage, "getItem"> = localStorage): BranchVariant[] {
  let raw: unknown;
  try { raw = JSON.parse(store.getItem(whatifVariantsKey(projectId, place)) ?? "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row: unknown) => (isRecord(row) && typeof row["name"] === "string" && row["name"].trim() && row["name"].length <= MAX_NAME
    && typeof row["saved"] === "number" && isRecord(row["draft"]) ? [{ name: row["name"], saved: row["saved"], draft: row["draft"] }] : []));
}

const writeVariants = (projectId: string, place: string, list: BranchVariant[], store: Pick<Storage, "setItem">): string | undefined => {
  try {
    store.setItem(whatifVariantsKey(projectId, place), JSON.stringify(list));
    return undefined;
  } catch (error) {
    return "The draft could not be kept in this browser (" + (error instanceof Error ? error.message : String(error)) + ").";
  }
};

/** Why a new draft cannot be kept while MAX_VARIANTS are: nothing is ever dropped to make room. */
export const FULL = "This place keeps " + MAX_VARIANTS + " drafts, the most it holds. Remove one, or replace one with this setup.";

/** A draft name as kept: trimmed, inner spaces as one, at most MAX_NAME long. */
export const cleanName = (name: string): string => name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
/** Two names are the same draft when they match ignoring case and spacing. */
const sameName = (a: string, b: string): boolean => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

/** Why a save is refused, with nothing written: `target` is the draft the user may confirm replacing instead. */
export interface SaveRefusal { code: "name" | "full" | "exists" | "conflict" | "stale" | "storage"; message: string; target?: string }

/** Whether `name` can be kept beside the drafts `kept`, replacing only `replacing`, the draft the user confirmed. A name
 *  another draft holds is refused unless that draft is the one confirmed; a confirmed draft no longer kept is stale. */
export function checkSave(kept: readonly BranchVariant[], name: string, replacing?: string): SaveRefusal | undefined {
  const clean = cleanName(name);
  if (!clean) return { code: "name", message: "Name the draft first." };
  const same = kept.find((v) => sameName(v.name, clean));
  if (replacing !== undefined) {
    const target = kept.find((v) => v.name === replacing);
    if (!target) return { code: "stale", message: "The draft " + replacing + " is no longer kept here, so nothing was replaced. Pick the draft to replace again." };
    if (same && same.name !== target.name) return { code: "conflict", target: same.name,
      message: "Another draft is named " + same.name + ". Rename this setup, or pick " + same.name + " to replace. Nothing was saved." };
    return undefined;
  }
  if (same) return { code: "exists", target: same.name, message: "A draft named " + same.name + " is kept here. Replace it, or rename this setup." };
  if (kept.length >= MAX_VARIANTS) return { code: "full", target: kept.at(-1)?.name ?? "", message: FULL };
  return undefined;
}

/** Keeps `draft` under `name`. Without `replacing` it only adds a new name; with it, it replaces exactly that draft,
 *  which the user confirmed. Anything else (an empty name, a name another draft holds, the limit, a confirmed draft
 *  that is gone) is refused before any write, and every kept draft stays as it was. */
export function saveVariant(projectId: string, place: string, name: string, draft: BranchDraft, now = Date.now(),
  store: Pick<Storage, "getItem" | "setItem"> = localStorage, replacing?: string): SaveRefusal | undefined {
  const kept = readVariants(projectId, place, store), refused = checkSave(kept, name, replacing);
  if (refused) return refused;
  const failed = writeVariants(projectId, place, [{ name: cleanName(name), saved: now, draft }, ...kept.filter((v) => v.name !== replacing)], store);
  return failed === undefined ? undefined : { code: "storage", message: failed };
}

/** Forgets the draft named `name`. Returns why it failed. */
export function dropVariant(projectId: string, place: string, name: string, store: Pick<Storage, "getItem" | "setItem"> = localStorage): string | undefined {
  return writeVariants(projectId, place, readVariants(projectId, place, store).filter((v) => v.name !== name), store);
}
