// Settings > Memory: the embedding model agents' memories are searched with. Only embedding models added under
// Providers are offered; Off keeps word search.
import * as React from "react";
import { configuredModels, setMemorySearch, Kicker } from "../shared/index.ts";
import { useProviders } from "./use-providers.ts";

export function MemorySettings({ onFindModels }: { onFindModels: () => void }): React.JSX.Element {
  const state = useProviders();
  const embeddings = configuredModels("embedding");
  return (
    <section className="app-settings-card" aria-label="Memory search model" data-memory-search={state.memorySearch || "off"}>
      <Kicker>Memory search model</Kicker>
      <select className="providers-select" aria-label="Memory search model" value={state.memorySearch}
        onChange={(event) => setMemorySearch(event.target.value)} disabled={!embeddings.length}>
        <option value="">Off: word search</option>
        {embeddings.map((model) => <option key={model.ref} value={model.ref}>{model.label}</option>)}
      </select>
      <p className="app-settings-note">
        {embeddings.length
          ? "An embedding model for searching agent memories by meaning. Saved for Mneme recall; runs keep word search until Daimon's browser memory takes an embedding model."
          : "No embedding model yet. Add one under Providers (in this browser, a local server or a hosted provider) to choose it here."}
      </p>
      {!embeddings.length && <button type="button" className="button outline app-settings-action" onClick={onFindModels}>Find an embedding model</button>}
    </section>
  );
}
