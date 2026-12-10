// Hosted providers: paste a key, test it with one cheap request, and tick the chat and embedding models agents
// may use. Runs reach these through Daimon's own provider catalog.
import * as React from "react";
import { SettingsRow, SettingsSection } from "../../ui/components.ts";
import { updateProvider, type ProviderEntry, type ProvidersState } from "../shared/index.ts";
import { HOSTED, hostedModels, testKey, type HostedProvider, type TestResult } from "./hosted-catalog.ts";
import { KeyField, ModelChecklist } from "./KeyField.tsx";

function Hosted({ provider, entry }: { provider: HostedProvider; entry: ProviderEntry | undefined }): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const [key, setKey] = React.useState(entry?.key ?? "");
  const [test, setTest] = React.useState<TestResult | "testing" | null>(null);
  const base = { id: provider.id, type: "hosted" as const, label: provider.label, key: entry?.key };
  const models = [
    ...hostedModels(provider, "chat").map((id) => ({ id, kind: "chat" as const })),
    ...hostedModels(provider, "embedding").map((id) => ({ id, kind: "embedding" as const })),
  ];
  function save(next: string): void {
    if (next.trim() !== (entry?.key ?? "")) setTest(null);
    updateProvider(base, (old) => ({ ...old, key: next.trim() || undefined }));
  }
  async function run(): Promise<void> {
    setTest("testing");
    setTest(await testKey(provider, key.trim()));
  }
  const status = entry?.key ? (entry.models.length ? entry.models.length + " available" : "Key saved, no models ticked") : "No key";
  return (
    <SettingsRow label={provider.label} description={status} attributes={{ "data-hosted": provider.id, "data-has-key": !!entry?.key }} className="providers-provider"
      control={<button type="button" className="button quiet providers-toggle" aria-expanded={open} aria-label={(open ? "Close " : "Set up ") + provider.label}
        onClick={() => setOpen((was) => !was)}>{open ? "Close" : entry?.key ? "Edit" : "Set up"}</button>}>
      {open && (
        <>
          <form className="providers-search" onSubmit={(event) => { event.preventDefault(); save(key); }}>
            <KeyField label={provider.label + " key"} value={key} onChange={setKey} placeholder="Paste a key" />
            <button type="submit" className="button outline">Save</button>
            <button type="button" className="button quiet" disabled={!key.trim() || test === "testing"} onClick={() => void run()}>Test</button>
            {entry?.key && <button type="button" className="button quiet" onClick={() => { setKey(""); save(""); }}>Remove key</button>}
          </form>
          {test && test !== "testing" && (
            <p className={test.ok ? "providers-ok" : "providers-error"} role="status" data-key-test={test.ok ? "ok" : "failed"}>
              {test.ok ? "The key works." : test.reason}
            </p>
          )}
          {entry?.key && <ModelChecklist provider={base} models={models} entry={entry} />}
        </>
      )}
    </SettingsRow>
  );
}

export function HostedProviders({ state }: { state: ProvidersState }): React.JSX.Element {
  return (
    <SettingsSection title="Hosted providers" description="Each key goes only to its own provider, straight from this browser. Keys are never exported or logged; a project keeps only each agent's model id.">
      {HOSTED.map((provider) => <Hosted key={provider.id} provider={provider} entry={state.providers.find((entry) => entry.id === provider.id)} />)}
    </SettingsSection>
  );
}
