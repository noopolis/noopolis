// Settings > Memory: how agents' memories are saved and found. A card shows the save and recall steps, two cards
// compare word search with meaning search, and the select picks the embedding model meaning search uses. Only
// embedding models added under Providers are offered; Off keeps word search.
import * as React from "react";
import { Icon, SettingsRow, SettingsSection } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";
import { configuredModels, setMemorySearch } from "../shared/index.ts";
import { useProviders } from "./use-providers.ts";

const STEPS: readonly [IconName, string, string][] = [
  ["calendar", "Their day", "A moment happens"],
  ["memory", "Saved", "Kept in private memory"],
  ["search", "Recalled", "Found when it matters"],
];

export function MemorySettings({ onFindModels }: { onFindModels: () => void }): React.JSX.Element {
  const state = useProviders();
  const embeddings = configuredModels("embedding");
  const meaning = !!state.memorySearch;
  const chooseMeaning = (): void => {
    const first = embeddings[0];
    if (!meaning && first) setMemorySearch(first.ref);
    else if (!first) onFindModels();
  };
  return (
    <>
      <section className="v33-memory-how" aria-labelledby="memory-how-title">
        <div className="v33-memory-head">
          <i aria-hidden="true"><Icon name="memory" /></i>
          <span><b id="memory-how-title">How agent memory works</b><small>Moments from each agent's day are saved so they can recall them later.</small></span>
        </div>
        <ol className="v33-memory-steps">
          {STEPS.map(([icon, title, detail], index) => (
            <li key={title}><Icon name={icon} /><b>{index + 1}. {title}</b><small>{detail}</small></li>
          ))}
        </ol>
      </section>
      <SettingsSection title="How agents find memories" className="v33-memory-modes"
        actions={<span className="v33-ready-chip" data-connected="true">{meaning ? "Meaning" : "Words"}</span>}>
        <div className="v33-memory-cards" role="group" aria-label="Memory search method">
          <button type="button" className="v33-memory-card" aria-pressed={!meaning} data-memory-mode="words" onClick={() => setMemorySearch("")}>
            <b>Words</b><small>Exact words · Works now</small><em>No model needed</em>
          </button>
          <button type="button" className="v33-memory-card" aria-pressed={meaning} data-memory-mode="meaning" onClick={chooseMeaning}>
            <b>Meaning</b><small>Related ideas · Needs a model</small>
            <em>{embeddings.length ? embeddings.length + " embedding " + (embeddings.length === 1 ? "model" : "models") + " ready" : "Find a model under Providers"}</em>
          </button>
        </div>
      </SettingsSection>
      <SettingsSection title="Memory search">
        <SettingsRow label="Search model" htmlFor="settings-memory-search" attributes={{ "data-memory-search": state.memorySearch || "off" }}
          description={embeddings.length
            ? "An embedding model for searching agent memories by meaning. Saved for Mneme recall; runs keep word search until Daimon's browser memory takes an embedding model."
            : "No embedding model yet. Add one under Providers (in this browser, a local server or a hosted provider) to choose it here."}
          control={
            <select id="settings-memory-search" className="providers-select" aria-label="Memory search model" value={state.memorySearch}
              onChange={(event) => setMemorySearch(event.target.value)} disabled={!embeddings.length}>
              <option value="">Off: word search</option>
              {embeddings.map((model) => <option key={model.ref} value={model.ref}>{model.label}</option>)}
            </select>
          }>
          {!embeddings.length && <button type="button" className="button outline" onClick={onFindModels}>Find an embedding model</button>}
        </SettingsRow>
      </SettingsSection>
    </>
  );
}
