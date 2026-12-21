// A place's named What if drafts (Design-Board v33 draftaaa to draftccb), kept in this browser beside the open setup.
// Each record carries a revision, new on every save, so a replacement names the exact record the user chose: one that
// was edited, or removed and made again under the same name and content, in another tab is a different revision, and
// the replacement is refused. Every write reads, checks and writes in one step, only while holding the lock all tabs
// share (Web Locks); a browser without it writes nothing. Rows this code cannot read are written back as they were.
import { whatifVariantsKey } from "../shared/index.ts";
import { isRecord, type BranchDraft } from "./branch-draft.ts";

/** A setup kept under a name: the name, when it was saved, its revision and the setup. Records kept before revisions
 *  existed read with one made from their exact stored text, so they are matched as they are. */
export interface BranchVariant { name: string; saved: number; rev: string; draft: unknown }
/** The record a replacement was confirmed for. */
export interface VariantRef { name: string; rev: string }
export const MAX_VARIANTS = 8, MAX_NAME = 40;

type Store = Pick<Storage, "getItem" | "setItem">;
const LOCK = "noopolis.whatif.variants";

/** The stored rows as they are, unreadable ones included, or why they cannot be read. */
function rows(projectId: string, place: string, store: Pick<Storage, "getItem">): { text: string | null; rows: unknown[] } | { unreadable: true } {
  const text = store.getItem(whatifVariantsKey(projectId, place));
  if (text === null) return { text, rows: [] };
  try {
    const raw: unknown = JSON.parse(text);
    return Array.isArray(raw) ? { text, rows: raw } : { unreadable: true };
  } catch { return { unreadable: true }; }
}

const variantOf = (row: unknown): BranchVariant | undefined => (isRecord(row) && typeof row["name"] === "string" && row["name"].trim() && row["name"].length <= MAX_NAME
  && typeof row["saved"] === "number" && isRecord(row["draft"])
  ? { name: row["name"], saved: row["saved"], rev: typeof row["rev"] === "string" ? row["rev"] : "legacy:" + JSON.stringify(row), draft: row["draft"] } : undefined);

/** A place's named drafts, newest saved first; entries that cannot be read are left out. */
export function readVariants(projectId: string, place: string, store: Pick<Storage, "getItem"> = localStorage): BranchVariant[] {
  const read = rows(projectId, place, store);
  return "unreadable" in read ? [] : read.rows.flatMap((row) => variantOf(row) ?? []);
}

/** Why a new draft cannot be kept while MAX_VARIANTS are: nothing is ever dropped to make room. */
export const FULL = "This place keeps " + MAX_VARIANTS + " drafts, the most it holds. Remove one, or replace one with this setup.";

/** A draft name as kept: trimmed, inner spaces as one, at most MAX_NAME long. */
export const cleanName = (name: string): string => name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
/** Two names are the same draft when they match ignoring case and spacing. */
const sameName = (a: string, b: string): boolean => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
const isRef = (v: BranchVariant, ref: VariantRef): boolean => v.name === ref.name && v.rev === ref.rev;

/** Why a save is refused, with nothing written: `target` is the draft the user may confirm replacing instead. */
export interface SaveRefusal { code: "name" | "full" | "exists" | "conflict" | "stale" | "storage"; message: string; target?: VariantRef }

/** Why the record `ref` no longer stands as the user chose it: gone, or changed (or made again) under its name. */
export const staleText = (kept: readonly BranchVariant[], ref: VariantRef): string => kept.some((v) => v.name === ref.name)
  ? "The draft " + ref.name + " changed in another tab since you chose it, so nothing was replaced. Choose the draft to replace again."
  : "The draft " + ref.name + " is no longer kept here, so nothing was replaced. Choose the draft to replace again.";

/** Whether `name` can be kept beside the drafts `kept`, replacing only `replacing`, the exact record the user confirmed.
 *  A name another draft holds is refused unless that draft is the one confirmed. */
export function checkSave(kept: readonly BranchVariant[], name: string, replacing?: VariantRef): SaveRefusal | undefined {
  const clean = cleanName(name);
  if (!clean) return { code: "name", message: "Name the draft first." };
  const same = kept.find((v) => sameName(v.name, clean)), ref = (v: BranchVariant): VariantRef => ({ name: v.name, rev: v.rev });
  if (replacing !== undefined) {
    if (!kept.some((v) => isRef(v, replacing))) return { code: "stale", message: staleText(kept, replacing) };
    if (same && same.name !== replacing.name) return { code: "conflict", target: ref(same),
      message: "Another draft is named " + same.name + ". Rename this setup, or pick " + same.name + " to replace. Nothing was saved." };
    return undefined;
  }
  if (same) return { code: "exists", target: ref(same), message: "A draft named " + same.name + " is kept here. Replace it, or rename this setup." };
  const oldest = kept.at(-1);
  if (kept.length >= MAX_VARIANTS && oldest) return { code: "full", target: ref(oldest), message: FULL };
  return undefined;
}

const newRev = (): string => globalThis.crypto.randomUUID();

/** Reads, changes and writes the rows in one step: `change` gets the readable drafts and returns the rows to write or a
 *  refusal. The stored text is read again just before writing, so a write from another tab in between refuses. */
function update(projectId: string, place: string, store: Store, change: (kept: BranchVariant[], all: unknown[]) => unknown[] | SaveRefusal): SaveRefusal | undefined {
  const read = rows(projectId, place, store);
  if ("unreadable" in read) return { code: "storage", message: "The drafts kept here cannot be read, so nothing was written over them." };
  const next = change(read.rows.flatMap((row) => variantOf(row) ?? []), read.rows);
  if (!Array.isArray(next)) return next;
  if (store.getItem(whatifVariantsKey(projectId, place)) !== read.text) return { code: "stale", message: "The drafts changed in another tab just now, so nothing was written. Try again." };
  try {
    store.setItem(whatifVariantsKey(projectId, place), JSON.stringify(next));
    return undefined;
  } catch (error) {
    return { code: "storage", message: "The draft could not be kept in this browser (" + (error instanceof Error ? error.message : String(error)) + "). Nothing changed." };
  }
}

const sameRow = (row: unknown, ref: VariantRef): boolean => { const v = variantOf(row); return !!v && isRef(v, ref); };

/** Keeps `draft` under `name` as a new revision. Without `replacing` it only adds a new name; with it, it replaces exactly
 *  that record. Anything else is refused before any write, and every other row stays as it was. */
export function saveVariant(projectId: string, place: string, name: string, draft: BranchDraft, now = Date.now(),
  store: Store = localStorage, replacing?: VariantRef, rev = newRev()): SaveRefusal | undefined {
  return update(projectId, place, store, (kept, all) => checkSave(kept, name, replacing)
    ?? [{ name: cleanName(name), saved: now, rev, draft }, ...all.filter((row) => !replacing || !sameRow(row, replacing))]);
}

/** Forgets exactly the record `ref`; one changed since it was shown is left alone. Returns why nothing was removed. */
export function dropVariant(projectId: string, place: string, ref: VariantRef, store: Store = localStorage): SaveRefusal | undefined {
  return update(projectId, place, store, (kept, all) => (kept.some((v) => isRef(v, ref)) ? all.filter((row) => !sameRow(row, ref))
    : { code: "stale", message: staleText(kept, ref).replace("nothing was replaced", "nothing was removed").replace(" Choose the draft to replace again.", "") }));
}

/** Why nothing is written where the browser offers no lock shared by its tabs: two tabs could then each read the same
 *  drafts and the later write would erase the earlier one, both reporting success. */
export const NO_LOCK: SaveRefusal = { code: "storage",
  message: "This browser cannot stop two tabs from writing drafts over each other, so nothing was saved or removed. Your setup and the name you typed stay as they are." };

/** Runs `write` while no other tab of this browser writes drafts. Without a lock the tabs share, or when the browser
 *  refuses to grant it (a SecurityError, say), it writes nothing and returns NO_LOCK; an error from the write itself,
 *  once the lock is held, is said as it is. */
export async function withDraftLock(write: () => SaveRefusal | undefined, locks: LockManager | undefined = typeof navigator === "undefined" ? undefined : navigator.locks): Promise<SaveRefusal | undefined> {
  if (!locks || typeof locks.request !== "function") return NO_LOCK;
  let held = false;
  try {
    return await locks.request(LOCK, { mode: "exclusive" }, () => { held = true; return write(); });
  } catch (error) {
    if (!held) return NO_LOCK;
    return { code: "storage", message: "The draft could not be kept (" + (error instanceof Error ? error.message : String(error)) + "). Nothing changed." };
  }
}
