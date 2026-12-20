// A place's named What if drafts (Design-Board v33 draftaaa to draftccb): keep the setup as it stands under a name, so
// one shop can hold several variants, and reopen each with its change, measures, window and pairs.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { dropVariant, MAX_NAME, readVariants, saveVariant, type BranchDraft, type BranchVariant } from "./branch-draft.ts";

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
  const reread = (failed: string | undefined): void => { setError(failed); setList(readVariants(projectId, place)); };
  return (
    <section className="v33-branch-saved" aria-label="Named drafts" data-v33-branch="variants">
      <small className="v33-visits-label">Drafts at this place</small>
      <div className="v33-branch-saved-row">
        <label className="v33-branch-field">
          <span>Draft name</span>
          <input type="text" value={name} maxLength={MAX_NAME} disabled={disabled} data-v33-branch="variant-name" onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="button" className="v33-row" disabled={disabled || !name.trim()} data-v33-branch="variant-save"
          onClick={() => { reread(saveVariant(projectId, place, name, draft)); setName(""); }}>
          <i><Icon name="plus" /></i><span><b>Save as draft</b></span>
        </button>
      </div>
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
