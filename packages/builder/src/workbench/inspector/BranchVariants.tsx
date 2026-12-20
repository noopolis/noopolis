// A place's named What if drafts (Design-Board v33 draftaaa to draftccb): keep the setup as it stands under a name, so
// one shop can hold several variants, and reopen each with its change, measures, window and pairs.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { checkSave, cleanName, dropVariant, FULL, MAX_NAME, MAX_VARIANTS, readVariants, saveVariant, type BranchDraft, type BranchVariant } from "./branch-draft.ts";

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
  // Nothing is replaced unless the user confirms which draft: at the limit, or when the name is already taken.
  const [replacing, setReplacing] = React.useState<{ target: string; why: string } | null>(null);
  const reread = (): BranchVariant[] => { const now = readVariants(projectId, place); setList(now); return now; };
  const save = (): void => {
    const refused = saveVariant(projectId, place, name, draft, Date.now(), localStorage);
    reread();
    if (refused?.target !== undefined && (refused.code === "full" || refused.code === "exists")) { setError(undefined); setReplacing({ target: refused.target, why: refused.message }); return; }
    setError(refused?.message);
    if (!refused) setName("");
  };
  const confirm = (target: string): void => {
    const refused = saveVariant(projectId, place, name, draft, Date.now(), localStorage, target);
    const now = reread();
    setError(refused?.message);
    if (!refused) { setReplacing(null); setName(""); }
    else if (refused.code === "stale") setReplacing(now.length ? { target: now.at(-1)!.name, why: replacing?.why ?? FULL } : null);
  };
  // The confirmation is checked again on every edit, with the rule the save applies, so it never names the wrong draft.
  const blocked = replacing && checkSave(list, name, replacing.target);
  const renamed = replacing && cleanName(name) && cleanName(name) !== replacing.target ? " with " + cleanName(name) : "";
  const full = list.length >= MAX_VARIANTS && !list.some((v) => v.name === cleanName(name));
  return (
    <section className="v33-branch-saved" aria-label="Named drafts" data-v33-branch="variants">
      <small className="v33-visits-label">{"Drafts at this place · " + list.length + " of " + MAX_VARIANTS}</small>
      <div className="v33-branch-saved-row">
        <label className="v33-branch-field">
          <span>Draft name</span>
          <input type="text" value={name} maxLength={MAX_NAME} disabled={disabled} data-v33-branch="variant-name" onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="button" className="v33-row" disabled={disabled || !name.trim() || replacing !== null} data-v33-branch="variant-save" onClick={save}>
          <i><Icon name="plus" /></i><span><b>Save as draft</b></span>
        </button>
      </div>
      {full && replacing === null && <p className="v33-branch-note" data-v33-branch="variant-full">{FULL}</p>}
      {replacing !== null && (
        <div className="v33-branch-replace" role="group" aria-label="Replace a draft" data-v33-branch="variant-replace">
          <p className="v33-flow-note" role="alert">{replacing.why}</p>
          <label className="v33-branch-field">
            <span>Replace which draft</span>
            <select value={replacing.target} disabled={disabled} data-v33-branch="variant-replace-pick" onChange={(event) => setReplacing({ ...replacing, target: event.target.value })}>
              {list.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </select>
          </label>
          {blocked && <p className="v33-flow-note" role="status" data-v33-branch="variant-blocked">{blocked.message}</p>}
          <button type="button" className="v33-row" disabled={disabled || !!blocked} data-v33-branch="variant-replace-confirm" onClick={() => confirm(replacing.target)}>
            <span><b>{"Replace " + replacing.target + renamed}</b></span>
          </button>
          <button type="button" className="v33-row" disabled={disabled} data-v33-branch="variant-replace-cancel" onClick={() => { setReplacing(null); setError(undefined); }}><span><b>Cancel</b></span></button>
        </div>
      )}
      {error && <p className="v33-flow-note" role="alert" data-v33-branch="variant-error">{error}</p>}
      {list.length === 0 && <p className="v33-branch-note">No named draft yet. Name this setup to keep it beside others.</p>}
      {list.map((variant) => (
        <div key={variant.name} className="v33-branch-saved-row" data-v33-branch-variant={variant.name}>
          <button type="button" className="v33-row" disabled={disabled} onClick={() => onOpen(variant.draft)}>
            <i><Icon name="layers" /></i><span><b>{variant.name}</b><small>{day(variant.saved) + " · " + variantSummary(variant.draft)}</small></span>
          </button>
          <button type="button" className="v33-row" disabled={disabled} aria-label={"Remove the draft " + variant.name}
            onClick={() => { setError(dropVariant(projectId, place, variant.name)); reread(); }}><Icon name="x" /></button>
        </div>
      ))}
    </section>
  );
}
