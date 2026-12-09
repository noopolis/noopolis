// Settings > Providers: what agents may run on. Three sources (this browser, local and custom endpoints, hosted
// providers) feed one list of available models; chat models go to the agent pickers, embedding models only to
// the memory search setting.
import * as React from "react";
import { SegmentedTabs } from "../../ui/components.ts";
import { configuredModels, setMemorySearch, Kicker } from "../shared/index.ts";
import { BrowserModels } from "./BrowserModels.tsx";
import { EndpointProviders } from "./EndpointProviders.tsx";
import { HostedProviders } from "./HostedProviders.tsx";
import { useProviders } from "./use-providers.ts";

const SOURCES = [
  { value: "browser", label: "In this browser" },
  { value: "endpoints", label: "Local and custom" },
  { value: "hosted", label: "Hosted" },
] as const;
type Source = (typeof SOURCES)[number]["value"];

function MemorySearch(): React.JSX.Element {
  const state = useProviders();
  const embeddings = configuredModels("embedding");
  return (
    <section className="app-settings-card" aria-label="Memory search model" data-memory-search={state.memorySearch || "off"}>
      <Kicker>Memory search model</Kicker>
      <select className="providers-select" aria-label="Memory search model" value={state.memorySearch}
        onChange={(event) => setMemorySearch(event.target.value)} disabled={!embeddings.length}>
        <option value="">Off</option>
        {embeddings.map((model) => <option key={model.ref} value={model.ref}>{model.label}</option>)}
      </select>
      <p className="app-settings-note">
        {embeddings.length
          ? "An embedding model for searching agent memories by meaning. Saved for Mneme recall; runs keep word search until Daimon's browser memory takes an embedding model."
          : "Add an embedding model above to choose one. Off keeps word search."}
      </p>
    </section>
  );
}

export function ProvidersPanel(): React.JSX.Element {
  const [source, setSource] = React.useState<Source>("browser");
  const state = useProviders();
  const chat = state.providers.reduce((sum, provider) => sum + provider.models.filter((model) => model.kind === "chat").length, 0);
  const embedding = state.providers.reduce((sum, provider) => sum + provider.models.filter((model) => model.kind === "embedding").length, 0);
  return (
    <div className="providers-panel" data-providers-chat={chat} data-providers-embedding={embedding}>
      <p className="app-settings-note providers-summary">
        <b>{chat} chat {chat === 1 ? "model" : "models"}</b> and <b>{embedding} embedding {embedding === 1 ? "model" : "models"}</b> available to agents.
        Agents pick only from this list. Keys and endpoints stay in this browser: they are never exported or logged; a project keeps only each agent's model id.
      </p>
      <SegmentedTabs label="Model source" className="providers-sources" value={source} options={SOURCES}
        onChange={(next) => setSource(SOURCES.find((option) => option.value === next)?.value ?? "browser")} />
      {source === "browser" && <BrowserModels state={state} />}
      {source === "endpoints" && <EndpointProviders state={state} />}
      {source === "hosted" && <HostedProviders state={state} />}
      <MemorySearch />
    </div>
  );
}
