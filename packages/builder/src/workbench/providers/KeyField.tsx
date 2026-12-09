// A provider key and a list of models to make available, shared by endpoints and hosted providers. The key field
// is a password field that can be shown; it never autocompletes into another site's form.
import * as React from "react";
import type { ModelKind, ProviderEntry } from "../shared/index.ts";
import { updateProvider } from "../shared/index.ts";

export function KeyField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (key: string) => void; placeholder: string }): React.JSX.Element {
  const [shown, setShown] = React.useState(false);
  return (
    <span className="providers-key">
      <input type={shown ? "text" : "password"} aria-label={label} autoComplete="off" spellCheck={false} placeholder={placeholder}
        value={value} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className="button quiet" onClick={() => setShown((was) => !was)} aria-pressed={shown}>{shown ? "Hide" : "Show"}</button>
    </span>
  );
}

/** Ticks a model in or out of a provider's available list. */
export function toggleModel(provider: Omit<ProviderEntry, "models">, id: string, kind: ModelKind, on: boolean): void {
  updateProvider(provider, (entry) => ({
    ...entry,
    models: on ? [...entry.models.filter((model) => model.id !== id), { id, kind }] : entry.models.filter((model) => model.id !== id),
  }));
}

export function ModelChecklist({ provider, models, entry }: { provider: Omit<ProviderEntry, "models">; models: readonly { id: string; kind: ModelKind }[]; entry: ProviderEntry | undefined }): React.JSX.Element {
  const [filter, setFilter] = React.useState("");
  const shown = models.filter((model) => model.id.toLowerCase().includes(filter.toLowerCase()));
  const on = new Set(entry?.models.map((model) => model.id));
  return (
    <div className="providers-checklist" data-model-checklist={provider.id}>
      {models.length > 8 && <input type="search" aria-label={"Filter " + provider.label + " models"} placeholder="Filter models" value={filter} onChange={(event) => setFilter(event.target.value)} />}
      <ul>
        {shown.slice(0, 60).map((model) => (
          <li key={model.kind + model.id}>
            <label>
              <input type="checkbox" checked={on.has(model.id)} onChange={(event) => toggleModel(provider, model.id, model.kind, event.target.checked)} />
              <span className="t-clip">{model.id}</span>
              {model.kind === "embedding" && <small className="providers-tag">Embeddings</small>}
            </label>
          </li>
        ))}
      </ul>
      {shown.length > 60 && <p className="app-settings-note">{shown.length - 60} more; filter to find them.</p>}
    </div>
  );
}
