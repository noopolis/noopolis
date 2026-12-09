// Models that run inside this browser: what is installed (and still cached), the recommended small model, and
// the two places to find more: the Hugging Face Hub for Transformers.js and WebLLM's prebuilt catalog.
import * as React from "react";
import { SegmentedTabs } from "../../ui/components.ts";
import {
  engineOf, gpuSupport, isModelCached, Kicker, RecommendedModel, removeModel, updateProvider, type GpuSupport, type LocalModel,
  type ProviderEntry, type ProviderModel, type ProvidersState,
} from "../shared/index.ts";
import { HubSearch, WebllmCatalog } from "./BrowserSources.tsx";
import { sizeText } from "./hub-api.ts";

export function useGpu(): GpuSupport | null {
  const [gpu, setGpu] = React.useState<GpuSupport | null>(null);
  React.useEffect(() => { void gpuSupport().then(setGpu); }, []);
  return gpu;
}

function GpuLine({ gpu }: { gpu: GpuSupport | null }): React.JSX.Element {
  const text = !gpu ? "Checking WebGPU…"
    : gpu.webgpu ? "WebGPU is ready" + (gpu.f16 ? " with 16-bit shaders." : ". 16-bit models (q4f16) need shader-f16, which this GPU lacks.")
      : "No WebGPU here: " + gpu.reason + " Transformers.js models still run on the CPU (slower); WebLLM models need WebGPU.";
  return <p className="providers-gpu" data-webgpu={gpu ? String(gpu.webgpu) : "checking"} role="status">{text}</p>;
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
  const [cached, setCached] = React.useState<boolean | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    const local = localOf(provider, model);
    if (local) void isModelCached(local).then(setCached, () => setCached(null));
  }, [provider, model]);
  async function remove(): Promise<void> {
    setBusy(true);
    try { await uninstall(provider, model); } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); setBusy(false); }
  }
  return (
    <li className="providers-row" data-installed-model={model.id} data-cached={cached === null ? "checking" : String(cached)}>
      <span className="providers-row-name">
        <b className="t-clip">{model.id}</b>
        <small>{[provider.label, model.kind === "embedding" ? "Embeddings" : "Chat", model.dtype, sizeText(model.bytes), cached === false ? "not in the cache: install again" : cached ? "cached" : ""].filter(Boolean).join(" · ")}</small>
      </span>
      <button type="button" className="button quiet" disabled={busy} onClick={() => void remove()} aria-label={"Remove " + model.id}>{busy ? "Removing…" : "Remove"}</button>
      {error && <p className="providers-error" role="alert">{error}</p>}
    </li>
  );
}

const FINDERS = [{ value: "hub", label: "Hugging Face Hub" }, { value: "webllm", label: "WebLLM catalog" }] as const;

export function BrowserModels({ state }: { state: ProvidersState }): React.JSX.Element {
  const gpu = useGpu();
  const [finder, setFinder] = React.useState<"hub" | "webllm">("hub");
  const browser = state.providers.filter((provider) => provider.type === "browser");
  const installed = browser.flatMap((provider) => provider.models.map((model) => ({ provider, model })));
  return (
    <>
      <section className="app-settings-card" aria-label="Installed browser models">
        <Kicker>Installed in this browser</Kicker>
        <GpuLine gpu={gpu} />
        {installed.length
          ? <ul className="providers-list">{installed.map(({ provider, model }) => <Installed key={provider.id + model.id} provider={provider} model={model} />)}</ul>
          : <><p className="app-settings-note">Nothing installed yet. The recommended model is small and needs no key.</p><RecommendedModel /></>}
      </section>
      <section className="app-settings-card" aria-label="Find browser models">
        <Kicker>Find models</Kicker>
        <SegmentedTabs label="Browser model source" value={finder} options={FINDERS} onChange={(next) => setFinder(next === "webllm" ? "webllm" : "hub")} />
        {finder === "hub" ? <HubSearch state={state} gpu={gpu} /> : <WebllmCatalog state={state} gpu={gpu} />}
      </section>
    </>
  );
}
