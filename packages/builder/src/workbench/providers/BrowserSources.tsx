// Finding browser models: search the Hugging Face Hub for Transformers.js models (choose a quantization, see its
// size) or WebLLM's prebuilt catalog (VRAM need and download size). Install downloads straight from Hugging Face
// into the browser cache with progress; an installed model joins the available list.
import * as React from "react";
import {
  BROWSER_PROVIDERS, InstallProgressBar, useInstall, type GpuSupport, type ModelKind, type ProvidersState,
} from "../shared/index.ts";
import { repoBytes, repoQuantizations, searchHub, sizeText, type HubModel, type Quantization } from "./hub-api.ts";
import catalog from "./webllm-catalog.json" with { type: "json" };

const KINDS = [{ value: "chat", label: "Chat" }, { value: "embedding", label: "Embeddings" }] as const;
const isInstalled = (state: ProvidersState, provider: string, id: string): boolean =>
  state.providers.some((entry) => entry.id === provider && entry.models.some((model) => model.id === id));

function KindSelect({ value, onChange }: { value: ModelKind; onChange: (kind: ModelKind) => void }): React.JSX.Element {
  return (
    <select className="providers-select" aria-label="Model kind" value={value} onChange={(event) => onChange(event.target.value === "embedding" ? "embedding" : "chat")}>
      {KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
    </select>
  );
}

function HubResult({ model, kind, gpu, installed }: { model: HubModel; kind: ModelKind; gpu: GpuSupport | null; installed: boolean }): React.JSX.Element {
  const [options, setOptions] = React.useState<Quantization[] | null>(null);
  const [dtype, setDtype] = React.useState("");
  const [error, setError] = React.useState("");
  const { state, install } = useInstall();
  // 16-bit weights need WebGPU with shader-f16; on the CPU they cannot run.
  const usable = (q: Quantization): boolean => !q.dtype.includes("f16") || !!gpu?.f16;
  async function choose(): Promise<void> {
    try {
      const found = await repoQuantizations(model.id);
      setOptions(found);
      // q4 first: 16-bit math (q4f16, fp16) can overflow into garbage on some GPUs.
      setDtype((found.find((q) => q.dtype === "q4") ?? found.find(usable))?.dtype ?? "");
      if (!found.length) setError("This repo has no ONNX weights Transformers.js can load.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }
  const picked = options?.find((q) => q.dtype === dtype);
  return (
    <li className="providers-row" data-hub-model={model.id}>
      <span className="providers-row-name">
        <b className="t-clip">{model.id}</b>
        <small>{model.downloads.toLocaleString("en")} downloads · {model.likes} likes</small>
      </span>
      {installed ? <span className="providers-tag">Installed</span>
        : !options ? <button type="button" className="button quiet" onClick={() => void choose()} aria-label={"Choose " + model.id}>Choose</button>
          : options.length > 0 && (
            <span className="providers-install">
              <select className="providers-select" aria-label={"Quantization of " + model.id} value={dtype} onChange={(event) => setDtype(event.target.value)}>
                {options.map((q) => <option key={q.dtype} value={q.dtype} disabled={!usable(q)}>{q.dtype} · {sizeText(q.bytes)}{usable(q) ? "" : " (needs WebGPU f16)"}</option>)}
              </select>
              <button type="button" className="button ink" disabled={!picked || state.phase === "installing"}
                onClick={() => void install({ engine: "transformers", model: model.id, kind, dtype }, picked?.bytes)}>Install</button>
            </span>
          )}
      <InstallProgressBar state={state} />
      {error && <p className="providers-error" role="alert">{error}</p>}
    </li>
  );
}

export function HubSearch({ state, gpu }: { state: ProvidersState; gpu: GpuSupport | null }): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [kind, setKind] = React.useState<ModelKind>("chat");
  const [results, setResults] = React.useState<HubModel[] | null>(null);
  const [error, setError] = React.useState("");
  const search = React.useCallback(async (text: string, task: ModelKind): Promise<void> => {
    setError("");
    try { setResults(await searchHub(text, task)); } catch (failure) { setResults([]); setError(failure instanceof Error ? failure.message : String(failure)); }
  }, []);
  React.useEffect(() => { void search("", kind); }, [kind, search]);
  return (
    <div className="providers-finder" data-hub-search={results === null ? "loading" : results.length}>
      <form className="providers-search" role="search" onSubmit={(event) => { event.preventDefault(); void search(query, kind); }}>
        <input type="search" aria-label="Search the Hugging Face Hub" placeholder="Search Transformers.js models, e.g. qwen" value={query} onChange={(event) => setQuery(event.target.value)} />
        <KindSelect value={kind} onChange={setKind} />
        <button type="submit" className="button outline">Search</button>
      </form>
      {error && <p className="providers-error" role="alert">{error}</p>}
      <ul className="providers-list">
        {results?.map((model) => <HubResult key={model.id + kind} model={model} kind={kind} gpu={gpu} installed={isInstalled(state, BROWSER_PROVIDERS.transformers.id, model.id)} />)}
      </ul>
      {results?.length === 0 && !error && <p className="app-settings-note">No Transformers.js models match.</p>}
    </div>
  );
}

const sizes = new Map<string, Promise<number>>();
const sizeOf = (repo: string): Promise<number> => {
  let size = sizes.get(repo);
  if (!size) { size = repoBytes(repo).catch(() => 0); sizes.set(repo, size); }
  return size;
};

function CatalogRow({ entry, gpu, installed }: { entry: (typeof catalog)[number]; gpu: GpuSupport | null; installed: boolean }): React.JSX.Element {
  const [bytes, setBytes] = React.useState(0);
  const { state, install } = useInstall();
  React.useEffect(() => { void sizeOf(entry.repo).then(setBytes); }, [entry.repo]);
  const kind: ModelKind = entry.kind === "embedding" ? "embedding" : "chat";
  return (
    <li className="providers-row" data-webllm-model={entry.id}>
      <span className="providers-row-name">
        <b className="t-clip">{entry.id}</b>
        <small>{[kind === "embedding" ? "Embeddings" : "Chat", "needs " + sizeText(entry.vramMB * 1e6) + " of GPU memory", bytes ? sizeText(bytes) + " download" : "", entry.lowResource ? "fits small GPUs" : ""].filter(Boolean).join(" · ")}</small>
      </span>
      {installed ? <span className="providers-tag">Installed</span>
        : <button type="button" className="button ink" disabled={!gpu?.webgpu || state.phase === "installing"} title={gpu?.webgpu ? undefined : "WebLLM needs WebGPU"}
          onClick={() => void install({ engine: "webllm", model: entry.id, kind }, bytes || undefined)} aria-label={"Install " + entry.id}>Install</button>}
      <InstallProgressBar state={state} />
    </li>
  );
}

export function WebllmCatalog({ state, gpu }: { state: ProvidersState; gpu: GpuSupport | null }): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [kind, setKind] = React.useState<ModelKind>("chat");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = catalog.filter((entry) => entry.kind === kind && words.every((word) => entry.id.toLowerCase().includes(word)))
    .sort((a, b) => a.vramMB - b.vramMB);
  return (
    <div className="providers-finder" data-webllm-count={rows.length}>
      <div className="providers-search">
        <input type="search" aria-label="Search the WebLLM catalog" placeholder={"Search " + catalog.length + " WebLLM models, e.g. llama 1b"} value={query} onChange={(event) => setQuery(event.target.value)} />
        <KindSelect value={kind} onChange={setKind} />
      </div>
      <p className="app-settings-note">{rows.length} {rows.length === 1 ? "model" : "models"}, smallest first{rows.length > 25 ? "; showing 25" : ""}. WebLLM runs on WebGPU only.</p>
      <ul className="providers-list">
        {rows.slice(0, 25).map((entry) => <CatalogRow key={entry.id} entry={entry} gpu={gpu} installed={isInstalled(state, BROWSER_PROVIDERS.webllm.id, entry.id)} />)}
      </ul>
    </div>
  );
}
