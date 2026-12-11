// Finding browser models: search the Hugging Face Hub for Transformers.js models (choose a quantization, see its
// size) or WebLLM's prebuilt catalog (VRAM need and download size). Install downloads straight from Hugging Face
// into the browser cache with progress; an installed model joins the available list.
import * as React from "react";
import { DataTable, type TableColumn } from "@noopolis/ui/react";
import {
  BROWSER_PROVIDERS, InstallProgressBar, useInstall, type GpuSupport, type ModelKind, type ProvidersState,
} from "../shared/index.ts";
import { repoBytes, repoQuantizations, searchHub, sizeText, type HubModel, type Quantization } from "./hub-api.ts";
import catalog from "./webllm-catalog.json" with { type: "json" };

export type Finder = "hub" | "webllm";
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
  const [chosen, setChosen] = React.useState(false);
  const [selection, setDtype] = React.useState("");
  const [attempt, setAttempt] = React.useState(0);
  const [error, setError] = React.useState("");
  const { state, install } = useInstall();
  // 16-bit weights need WebGPU with shader-f16; on the CPU they cannot run.
  const usable = (q: Quantization): boolean => !q.dtype.includes("f16") || !!gpu?.f16;
  React.useEffect(() => {
    let current = true;
    setError("");
    void repoQuantizations(model.id).then((found) => {
      if (current) setOptions(found);
    }, () => { if (current) setError("Size unavailable."); });
    return () => { current = false; };
  }, [model.id, attempt]);
  const dtype = selection || (options?.find((q) => q.dtype === "q4") ?? options?.find(usable))?.dtype || "";
  const picked = options?.find((q) => q.dtype === dtype);
  return (
    <tr data-hub-model={model.id}>
      <td>
        <span className="providers-name t-clip" title={model.id}>{model.id}</span>
        <InstallProgressBar state={state} />
      </td>
      <td className="is-end is-optional providers-num">{sizeText(picked?.bytes) || error || (options ? "Unavailable" : "Checking…")}</td>
      <td className="is-end">{installed ? <span className="providers-tag">Installed</span>
        : error ? <button type="button" className="button quiet" onClick={() => setAttempt((n) => n + 1)}>Retry size</button>
        : options?.length === 0 ? <span className="providers-meta">No browser weights</span>
        : !chosen ? <button type="button" className="button quiet" disabled={!picked} onClick={() => setChosen(true)} aria-label={"Choose " + model.id}>Choose</button>
          : options && (
            <span className="providers-install">
              <select className="providers-select" aria-label={"Quantization of " + model.id} value={dtype} onChange={(event) => setDtype(event.target.value)}>
                {options.map((q) => <option key={q.dtype} value={q.dtype} disabled={!usable(q)}>{q.dtype} · {sizeText(q.bytes)}{usable(q) ? "" : " (needs WebGPU f16)"}</option>)}
              </select>
              <button type="button" className="button ink" disabled={!picked || state.phase === "installing"}
                onClick={() => void install({ engine: "transformers", model: model.id, kind, dtype }, picked?.bytes)}>{state.phase === "error" ? "Retry" : "Install"}</button>
            </span>
          )}</td>
    </tr>
  );
}

const HUB_COLUMNS: readonly TableColumn[] = [{ label: "Model" }, { label: "Download", width: "6.5rem", align: "end", optional: true }, { label: "Install", width: "13rem", align: "end", hidden: true }];

export function HubSearch({ state, gpu, source }: { state: ProvidersState; gpu: GpuSupport | null; source: React.ReactNode }): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [kind, setKind] = React.useState<ModelKind>("chat");
  const [results, setResults] = React.useState<HubModel[] | null>(null);
  const [error, setError] = React.useState("");
  const search = React.useCallback(async (text: string, task: ModelKind): Promise<void> => {
    setError("");
    try { setResults(await searchHub(text, task)); } catch (failure) { setResults([]); setError(failure instanceof Error ? failure.message : String(failure)); }
  }, []);
  React.useEffect(() => { void search("", kind); }, [kind, search]);
  const toolbar = (
    <form className="providers-search" role="search" onSubmit={(event) => { event.preventDefault(); void search(query, kind); }}>
      {source}
      <input type="search" aria-label="Search the Hugging Face Hub" placeholder="Search Transformers.js models, e.g. qwen" value={query} onChange={(event) => setQuery(event.target.value)} />
      <KindSelect value={kind} onChange={setKind} />
      <button type="submit" className="button outline">Search</button>
    </form>
  );
  return (
    <DataTable label="Hugging Face Hub models" columns={HUB_COLUMNS} toolbar={toolbar} attributes={{ "data-hub-search": results === null ? "loading" : results.length }}
      empty={error ? <span className="providers-error" role="alert">{error}</span> : results ? "No Transformers.js models match." : "Searching…"}>
      {results?.map((model) => <HubResult key={model.id + kind} model={model} kind={kind} gpu={gpu} installed={isInstalled(state, BROWSER_PROVIDERS.transformers.id, model.id)} />)}
    </DataTable>
  );
}

const sizes = new Map<string, Promise<number>>();
const sizeOf = (repo: string): Promise<number> => {
  let size = sizes.get(repo);
  if (!size) { size = repoBytes(repo).catch(() => { sizes.delete(repo); return 0; }); sizes.set(repo, size); }
  return size;
};

function CatalogRow({ entry, gpu, installed }: { entry: (typeof catalog)[number]; gpu: GpuSupport | null; installed: boolean }): React.JSX.Element {
  const [bytes, setBytes] = React.useState<number | null>(null);
  const { state, install } = useInstall();
  React.useEffect(() => { void sizeOf(entry.repo).then(setBytes); }, [entry.repo]);
  const kind: ModelKind = entry.kind === "embedding" ? "embedding" : "chat";
  return (
    <tr data-webllm-model={entry.id}>
      <td>
        <span className="providers-name t-clip" title={entry.id}>{entry.id}</span>
        {entry.lowResource && <small className="providers-meta">Fits small GPUs</small>}
        <InstallProgressBar state={state} />
      </td>
      <td className="is-end providers-num" title="GPU memory it needs">{sizeText(entry.vramMB * 1e6)}</td>
      <td className="is-end is-optional providers-num">{bytes ? sizeText(bytes) + " download" : bytes === null ? "Checking…" : "Unavailable"}</td>
      <td className="is-end">{installed ? <span className="providers-tag">Installed</span>
        : <button type="button" className="button ink" disabled={!gpu?.webgpu || state.phase === "installing"} title={gpu?.webgpu ? undefined : "WebLLM needs WebGPU"}
          onClick={() => void install({ engine: "webllm", model: entry.id, kind }, bytes || undefined)} aria-label={"Install " + entry.id}>{state.phase === "error" ? "Retry" : "Install"}</button>}</td>
    </tr>
  );
}

const WEBLLM_COLUMNS: readonly TableColumn[] = [
  { label: "Model" }, { label: "GPU memory", width: "6.5rem", align: "end" }, { label: "Size", width: "7.5rem", align: "end", optional: true },
  { label: "Install", width: "5.5rem", align: "end", hidden: true },
];
const SHOWN = 60;

export function WebllmCatalog({ state, gpu, source }: { state: ProvidersState; gpu: GpuSupport | null; source: React.ReactNode }): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [kind, setKind] = React.useState<ModelKind>("chat");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = catalog.filter((entry) => entry.kind === kind && words.every((word) => entry.id.toLowerCase().includes(word)))
    .sort((a, b) => a.vramMB - b.vramMB);
  const toolbar = (
    <div className="providers-search">
      {source}
      <input type="search" aria-label="Search the WebLLM catalog" placeholder={"Search " + catalog.length + " WebLLM models, e.g. llama 1b"} value={query} onChange={(event) => setQuery(event.target.value)} />
      <KindSelect value={kind} onChange={setKind} />
    </div>
  );
  return (
    <DataTable label="WebLLM catalog" columns={WEBLLM_COLUMNS} toolbar={toolbar} attributes={{ "data-webllm-count": rows.length }} empty="No WebLLM models match."
      footer={rows.length + " " + (rows.length === 1 ? "model" : "models") + ", smallest first" + (rows.length > SHOWN ? "; search to see the other " + (rows.length - SHOWN) : "") + ". WebLLM needs WebGPU."}>
      {rows.slice(0, SHOWN).map((entry) => <CatalogRow key={entry.id} entry={entry} gpu={gpu} installed={isInstalled(state, BROWSER_PROVIDERS.webllm.id, entry.id)} />)}
    </DataTable>
  );
}
