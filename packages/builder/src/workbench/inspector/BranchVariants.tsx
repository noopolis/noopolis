// A place's named What if drafts (Design-Board v33 draftaaa to draftccb): keep the setup as it stands under a name, so
// one shop can hold several variants, and reopen each with its change, measures, window and pairs.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { whatifVariantsKey } from "../shared/index.ts";
import type { BranchDraft } from "./branch-draft.ts";
import { checkSave, cleanName, dropVariant, FULL, MAX_NAME, MAX_VARIANTS, readVariants, saveVariant, staleText, withDraftLock, type BranchVariant, type SaveRefusal,
  type VariantRef } from "./branch-variants.ts";

const day = (ms: number): string => new Date(ms).toLocaleDateString("en", { day: "numeric", month: "short" });
const KINDS: Record<string, string> = { staff: "Extra worker", close: "Closes early", home: "Everyone home", credit: "Credit limit", message: "Message", weather: "Rain", withhold: "Withheld message" };
/** What a kept draft compares, in a few words: its change, window and pairs. */
export function variantSummary(raw: unknown): string {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const window = typeof d["window"] === "number" ? (d["window"] === 1440 ? "1 day" : d["window"] < 60 ? d["window"] + " min" : d["window"] / 60 + (d["window"] === 60 ? " hour" : " hours")) : "";
  const pairs = typeof d["trials"] === "number" ? (d["trials"] === 1 ? "1 pair" : d["trials"] + " pairs") : "";
  return [KINDS[String(d["kind"])] ?? "A change", window, pairs].filter(Boolean).join(" · ");
}

export function BranchVariants({ projectId, place, draft, disabled, onOpen }: {
  projectId: string; place: string; draft: BranchDraft; disabled: boolean; onOpen(raw: unknown): void;
}): React.JSX.Element {
  const [list, setList] = React.useState<BranchVariant[]>(() => readVariants(projectId, place));
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | undefined>();
  // Nothing is replaced unless the user confirms which record: at the limit, or when the name is already taken. The
  // choice is the record's name and revision, so one changed in another tab is never the one confirmed.
  const [replacing, setReplacing] = React.useState<{ target: VariantRef | null; why: string } | null>(null);
  const [writing, setWriting] = React.useState(false);
  const reread = React.useCallback((): BranchVariant[] => { const now = readVariants(projectId, place); setList(now); return now; }, [projectId, place]);
  // Another tab's save or removal shows here at once; a chosen record it changed must be chosen again.
  React.useEffect(() => {
    const changed = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== whatifVariantsKey(projectId, place)) return;
      const now = reread();
      setReplacing((was) => {
        const target = was?.target;
        if (!was || !target || now.some((v) => v.name === target.name && v.rev === target.rev)) return was;
        setError(staleText(now, target));
        return { ...was, target: null };
      });
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [projectId, place, reread]);
  const write = (run: () => SaveRefusal | undefined, done: (refused: SaveRefusal | undefined, now: BranchVariant[]) => void): void => {
    setWriting(true);
    void withDraftLock(run).then((refused) => done(refused, reread()), (failure: unknown) => done({ code: "storage", message: String(failure) }, reread()))
      .finally(() => setWriting(false));
  };
  // A name typed while a save is still writing stays: only the name that was saved is cleared.
  const clear = (saved: string): void => setName((now) => (now === saved ? "" : now));
  const save = (): void => write(() => saveVariant(projectId, place, name, draft, Date.now(), localStorage), (refused) => {
    if (refused?.target && (refused.code === "full" || refused.code === "exists")) { setError(undefined); setReplacing({ target: refused.target, why: refused.message }); return; }
    setError(refused?.message);
    if (!refused) clear(name);
  });
  const confirm = (target: VariantRef): void => write(() => saveVariant(projectId, place, name, draft, Date.now(), localStorage, target), (refused) => {
    setError(refused?.message);
    if (!refused) { setReplacing(null); clear(name); }
    else if (refused.code === "stale") setReplacing((was) => was && { ...was, target: null });
  });
  // The confirmation is checked again on every edit, with the rule the save applies, so it never names the wrong draft.
  const target = replacing?.target ?? null;
  const blocked = target && checkSave(list, name, target);
  const renamed = target && cleanName(name) && cleanName(name) !== target.name ? " with " + cleanName(name) : "";
  const full = list.length >= MAX_VARIANTS && !list.some((v) => v.name === cleanName(name));
  const busy = disabled || writing;
  return (
    <section className="v33-branch-saved" aria-label="Named drafts" aria-busy={writing} data-v33-branch="variants">
      <small className="v33-visits-label">{"Drafts at this place · " + list.length + " of " + MAX_VARIANTS}</small>
      <div className="v33-branch-saved-row">
        <label className="v33-branch-field">
          <span>Draft name</span>
          <input type="text" value={name} maxLength={MAX_NAME} disabled={disabled} data-v33-branch="variant-name" onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="button" className="v33-row" disabled={busy || !name.trim() || replacing !== null} data-v33-branch="variant-save" onClick={save}>
          <i><Icon name="plus" /></i><span><b>Save as draft</b></span>
        </button>
      </div>
      {full && replacing === null && <p className="v33-branch-note" data-v33-branch="variant-full">{FULL}</p>}
      {replacing !== null && (
        <div className="v33-branch-replace" role="group" aria-label="Replace a draft" data-v33-branch="variant-replace">
          <p className="v33-flow-note" role="alert">{replacing.why}</p>
          <label className="v33-branch-field">
            <span>Replace which draft</span>
            <select value={target?.name ?? ""} disabled={busy} data-v33-branch="variant-replace-pick"
              onChange={(event) => { const v = list.find((x) => x.name === event.target.value); setError(undefined); setReplacing({ ...replacing, target: v ? { name: v.name, rev: v.rev } : null }); }}>
              {!target && <option value="">Choose a draft</option>}
              {list.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </select>
          </label>
          {blocked && <p className="v33-flow-note" role="status" data-v33-branch="variant-blocked">{blocked.message}</p>}
          <button type="button" className="v33-row" disabled={busy || !target || !!blocked} data-v33-branch="variant-replace-confirm" onClick={() => target && confirm(target)}>
            <span><b>{target ? "Replace " + target.name + renamed : "Choose a draft to replace"}</b></span>
          </button>
          <button type="button" className="v33-row" disabled={busy} data-v33-branch="variant-replace-cancel" onClick={() => { setReplacing(null); setError(undefined); }}><span><b>Cancel</b></span></button>
        </div>
      )}
      {error && <p className="v33-flow-note" role="alert" data-v33-branch="variant-error">{error}</p>}
      {list.length === 0 && <p className="v33-branch-note">No named draft yet. Name this setup to keep it beside others.</p>}
      {list.map((variant) => (
        <div key={variant.name} className="v33-branch-saved-row" data-v33-branch-variant={variant.name}>
          <button type="button" className="v33-row" disabled={disabled} onClick={() => onOpen(variant.draft)}>
            <i><Icon name="layers" /></i><span><b>{variant.name}</b><small>{day(variant.saved) + " · " + variantSummary(variant.draft)}</small></span>
          </button>
          <button type="button" className="v33-row" disabled={busy} aria-label={"Remove the draft " + variant.name}
            onClick={() => write(() => dropVariant(projectId, place, { name: variant.name, rev: variant.rev }), (refused) => setError(refused?.message))}><Icon name="x" /></button>
        </div>
      ))}
    </section>
  );
}
