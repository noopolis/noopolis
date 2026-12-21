import * as React from "react";
import { LinkButton } from "../../primitives/LinkButton/index.ts";

export interface DocRowProps {
  title: string;
  meta?: string;
  preview: string;
  // The muted label shown when there is no text yet.
  missing: string;
  hint?: string;
  onEdit: () => void;
}

// A long text as one row: a short preview with Edit, or, when there is none, a muted "No ..." label with Add.
export function DocRow({ title, meta, preview, missing, hint, onEdit }: DocRowProps): React.JSX.Element {
  const text = preview.trim();
  if (!text) return (
    <div className="ds-doc is-missing" title={hint}>
      <span>{missing}</span>
      <LinkButton icon="plus" aria-label={"Add " + title} onClick={onEdit}>Add</LinkButton>
    </div>
  );
  return (
    <div className="ds-doc">
      <div className="ds-doc-head">
        <b>{title}</b>
        {meta && <small>{meta}</small>}
        <LinkButton icon="edit" aria-label={"Edit " + title} onClick={onEdit}>Edit</LinkButton>
      </div>
      <p className="ds-doc-preview">{text}</p>
    </div>
  );
}
