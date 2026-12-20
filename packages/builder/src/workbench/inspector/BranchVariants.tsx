// A place's named What if drafts (Design-Board v33 draftaaa to draftccb): keep the setup as it stands under a name, so
// one shop can hold several variants, and reopen each with its change, measures, window and pairs.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { dropVariant, FULL, MAX_NAME, MAX_VARIANTS, readVariants, saveVariant, type BranchDraft, type BranchVariant } from "./branch-draft.ts";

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
  // At the limit nothing is dropped: the user picks a draft to replace, or cancels and keeps every one.
  const [replacing, setReplacing] = React.useState<string | null>(null);
  const reread = (failed: string | undefined): void => { setError(failed); setList(readVariants(projectId, place)); };
  const save = (over?: string): void => {
    const failed = saveVariant(projectId, place, name, draft, Date.now(), localStorage, over);
    reread(failed === FULL ? undefined : failed);
    if (failed === FULL) setReplacing(list[list.length - 1]?.name ?? "");
    else { setReplacing(null); if (!failed) setName(""); }
  };
  const full = list.length >= MAX_VARIANTS && !list.some((v) => v.name === name.trim());
  return (
    <section className="v33-branch-saved" aria-label="Named drafts" data-v33-branch="variants">
      <small className="v33-visits-label">{"Drafts at this place · " + list.length + " of " + MAX_VARIANTS}</small>
      <div className="v33-branch-saved-row">
        <label className="v33-branch-field">
          <span>Draft name</span>
          <input type="text" value={name} maxLength={MAX_NAME} disabled={disabled} data-v33-branch="variant-name" onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="button" className="v33-row" disabled={disabled || !name.trim() || replacing !== null} data-v33-branch="variant-save" onClick={() => save()}>
          <i><Icon name="plus" /></i><span><b>Save as draft</b></span>
        </button>
      </div>
      {full && replacing === null && <p className="v33-branch-note" data-v33-branch="variant-full">{FULL}</p>}
      {replacing !== null && (
        <div className="v33-branch-replace" role="group" aria-label="Replace a draft" data-v33-branch="variant-replace">
          <p className="v33-flow-note" role="alert">{FULL}</p>
          <label className="v33-branch-field">
            <span>Replace which draft</span>
            <select value={replacing} disabled={disabled} data-v33-branch="variant-replace-pick" onChange={(event) => setReplacing(event.target.value)}>
              {list.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </select>
          </label>
          <button type="button" className="v33-row" disabled={disabled || !replacing} data-v33-branch="variant-replace-confirm" onClick={() => save(replacing)}>
            <span><b>{"Replace " + replacing}</b></span>
          </button>
          <button type="button" className="v33-row" disabled={disabled} data-v33-branch="variant-replace-cancel" onClick={() => setReplacing(null)}><span><b>Cancel</b></span></button>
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
            onClick={() => reread(dropVariant(projectId, place, variant.name))}><Icon name="x" /></button>
        </div>
      ))}
    </section>
  );
}
