// Models that run inside this browser: what is installed (and still cached), the recommended small model, and
// the two places to find more: the Hugging Face Hub for Transformers.js and WebLLM's prebuilt catalog.
import * as React from "react";
import { SettingsRow, SettingsSection } from "@noopolis/ui/react";
import {
  engineOf, gpuSupport, isModelCached, RecommendedModel, removeModel, updateProvider, type GpuSupport, type LocalModel,
  type ProviderEntry, type ProviderModel, type ProvidersState,
} from "../shared/index.ts";
import { HubSearch, WebllmCatalog, type Finder } from "./BrowserSources.tsx";
import { sizeText } from "./hub-api.ts";

export function useGpu(): GpuSupport | null {
  const [gpu, setGpu] = React.useState<GpuSupport | null>(null);
  React.useEffect(() => { void gpuSupport().then(setGpu); }, []);
  return gpu;
}

function GpuLine({ gpu }: { gpu: GpuSupport | null }): React.JSX.Element {
  const short = !gpu ? "Checking WebGPU…" : gpu.webgpu ? (gpu.f16 ? "WebGPU ready" : "WebGPU, no 16-bit") : "No WebGPU: CPU only";
  const text = !gpu ? short
    : gpu.webgpu ? "WebGPU is ready" + (gpu.f16 ? " with 16-bit shaders." : ". 16-bit models (q4f16) need shader-f16, which this GPU lacks.")
      : "No WebGPU here: " + gpu.reason + " Transformers.js models still run on the CPU (slower); WebLLM models need WebGPU.";
  return <span className="providers-gpu" data-webgpu={gpu ? String(gpu.webgpu) : "checking"} role="status" title={text}>{short}</span>;
}

const localOf = (provider: ProviderEntry, model: ProviderModel): LocalModel | null => {
  const engine = engineOf(provider.id);
  return engine ? { engine, model: model.id, kind: model.kind, dtype: model.dtype } : null;
};

/** Forgets a browser model and deletes its files from the browser cache. */
export async function uninstall(provider: ProviderEntry, model: ProviderModel): Promise<void> {
  const local = localOf(provider, model);
  if (local) await removeModel(local);
  updateProvider(provider, (entry) => ({ ...entry, models: entry.models.filter((old) => old.id !== model.id) }));
}

function Installed({ provider, model }: { provider: ProviderEntry; model: ProviderModel }): React.JSX.Element {
  const [cached, setCached] = React.useState<boolean | "unavailable" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    const local = localOf(provider, model);
    if (local) void isModelCached(local).then(setCached, (failure: unknown) => {
      setCached("unavailable");
      setError(failure instanceof Error ? failure.message : String(failure));
    });
  }, [provider, model]);
  async function remove(): Promise<void> {
    setBusy(true);
    try { await uninstall(provider, model); } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); setBusy(false); }
  }
  return (
    <SettingsRow label={<span className="t-clip">{model.id}</span>} attributes={{ "data-installed-model": model.id, "data-cached": cached === null ? "checking" : String(cached) }}
      description={[provider.label, model.kind === "embedding" ? "Embeddings" : "Chat", model.dtype, sizeText(model.bytes), cached === false ? "not in the cache: install again" : cached === "unavailable" ? "unavailable" : cached ? "cached" : ""].filter(Boolean).join(" · ")}
      control={<button type="button" className="button quiet" disabled={busy} onClick={() => void remove()} aria-label={"Remove " + model.id}>{busy ? "Removing…" : "Remove"}</button>}>
      {error && <p className="providers-error" role="alert">{error}</p>}
    </SettingsRow>
  );
}

const FINDERS = [{ id: "hub", label: "Hugging Face Hub" }, { id: "webllm", label: "WebLLM catalog" }] as const;

export function BrowserModels({ state }: { state: ProvidersState }): React.JSX.Element {
  const gpu = useGpu();
  const [finder, setFinder] = React.useState<Finder>("hub");
  const browser = state.providers.filter((provider) => provider.type === "browser");
  const installed = browser.flatMap((provider) => provider.models.map((model) => ({ provider, model })));
  const source = (
    <select className="providers-select" aria-label="Catalog" value={finder} onChange={(event) => setFinder(event.target.value === "webllm" ? "webllm" : "hub")}>
      {FINDERS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  );
  return (
    <>
      <SettingsSection title="Installed" actions={<GpuLine gpu={gpu} />} className="providers-installed">
        {installed.length
          ? installed.map(({ provider, model }) => <Installed key={provider.id + model.id} provider={provider} model={model} />)
          : <SettingsRow label="Nothing installed yet" description="The recommended model is small and needs no key." control={<RecommendedModel />} />}
      </SettingsSection>
      <SettingsSection title="Find models" description="Sizes are approximate. Smaller models usually run faster. Larger models often give better answers." fill>
        {finder === "hub" ? <HubSearch state={state} gpu={gpu} source={source} /> : <WebllmCatalog state={state} gpu={gpu} source={source} />}
      </SettingsSection>
    </>
  );
}
