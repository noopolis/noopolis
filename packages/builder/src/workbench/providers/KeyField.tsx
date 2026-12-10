// A provider key and a list of models to make available, shared by endpoints and hosted providers. The key field
// is a password field that can be shown; it never autocompletes into another site's form.
import * as React from "react";
import { DataTable, type TableColumn } from "../../ui/components.ts";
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

const CHECK_COLUMNS: readonly TableColumn[] = [{ label: "Model" }, { label: "Kind", width: "6.5rem", align: "end" }];
const SHOWN = 60;

export function ModelChecklist({ provider, models, entry }: { provider: Omit<ProviderEntry, "models">; models: readonly { id: string; kind: ModelKind }[]; entry: ProviderEntry | undefined }): React.JSX.Element {
  const [filter, setFilter] = React.useState("");
  const shown = models.filter((model) => model.id.toLowerCase().includes(filter.toLowerCase()));
  const on = new Set(entry?.models.map((model) => model.id));
  const toolbar = models.length > 8
    ? <input type="search" aria-label={"Filter " + provider.label + " models"} placeholder={"Filter " + models.length + " models"} value={filter} onChange={(event) => setFilter(event.target.value)} />
    : null;
  return (
    <DataTable label={provider.label + " models"} columns={CHECK_COLUMNS} toolbar={toolbar} className="providers-checklist" attributes={{ "data-model-checklist": provider.id }}
      empty={models.length ? "No models match." : "No models listed yet."}
      footer={shown.length > SHOWN ? shown.length - SHOWN + " more; filter to find them." : null}>
      {shown.slice(0, SHOWN).map((model) => (
        <tr key={model.kind + model.id}>
          <td>
            <label className="providers-check">
              <input type="checkbox" checked={on.has(model.id)} onChange={(event) => toggleModel(provider, model.id, model.kind, event.target.checked)} />
              <span className="t-clip">{model.id}</span>
            </label>
          </td>
          <td className="is-end providers-num">{model.kind === "embedding" ? "Embeddings" : "Chat"}</td>
        </tr>
      ))}
    </DataTable>
  );
}
