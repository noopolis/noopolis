// Settings > Providers: what agents may run on. Three sources (this browser, local and custom endpoints, hosted
// providers) feed one list of available models; chat models go to the agent pickers, embedding models only to
// the memory search setting under Settings > Memory. The browser source fills the dialog's height so only its model
// table scrolls.
import * as React from "react";
import { SegmentedTabs } from "@noopolis/ui/react";
import { BrowserModels } from "./BrowserModels.tsx";
import { EndpointProviders } from "./EndpointProviders.tsx";
import { HostedProviders } from "./HostedProviders.tsx";
import { takeProvidersSource } from "../shared/index.ts";
import { useProviders } from "./use-providers.ts";

// Local / Browser runs in this browser, Custom / Endpoint reaches a local server or any OpenAI-compatible URL.
const SOURCES = [
  { value: "browser", label: "Local / Browser" },
  { value: "endpoints", label: "Custom / Endpoint" },
  { value: "hosted", label: "Hosted" },
] as const;
type Source = (typeof SOURCES)[number]["value"];

export function ProvidersPanel(): React.JSX.Element {
  const [source, setSource] = React.useState<Source>(() => takeProvidersSource() ?? "browser");
  const state = useProviders();
  const chat = state.providers.reduce((sum, provider) => sum + provider.models.filter((model) => model.kind === "chat").length, 0);
  const embedding = state.providers.reduce((sum, provider) => sum + provider.models.filter((model) => model.kind === "embedding").length, 0);
  return (
    <div className="providers-panel" data-providers-chat={chat} data-providers-embedding={embedding} data-source={source}>
      <div className="providers-bar">
        <SegmentedTabs label="Model source" className="providers-sources" value={source} options={SOURCES}
          onChange={(next) => setSource(SOURCES.find((option) => option.value === next)?.value ?? "browser")} />
        <p className="providers-summary" title="Agents pick only from these models.">
          <b>{chat}</b> chat · <b>{embedding}</b> embedding {chat + embedding === 1 ? "model" : "models"} available
        </p>
      </div>
      {source === "browser" && <BrowserModels state={state} />}
      {source === "endpoints" && <EndpointProviders state={state} />}
      {source === "hosted" && <HostedProviders state={state} />}
    </div>
  );
}
