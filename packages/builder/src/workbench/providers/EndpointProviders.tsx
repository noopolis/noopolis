// Local and custom providers: any OpenAI-compatible endpoint (Ollama, LM Studio, llama.cpp server, vLLM) with a
// base URL and an optional key. Connect lists its models from /models; tick the ones agents may use.
import * as React from "react";
import { Kicker, updateProvider, type ProviderEntry, type ProvidersState } from "../shared/index.ts";
import { corsHint, discoverModels, normalizeBase, PRESETS, type Discovery } from "./endpoint-api.ts";
import { KeyField, ModelChecklist } from "./KeyField.tsx";

const RESERVED = new Set(["anthropic", "openai", "google", "openrouter", "groq", "mistral", "deepseek", "xai", "together", "cerebras", "fireworks", "transformers-js", "webllm", "faux"]);
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "endpoint";
const idFor = (name: string, taken: readonly string[]): string => {
  const base = RESERVED.has(slug(name)) ? "custom-" + slug(name) : slug(name);
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = base + "-" + n;
  return id;
};

function Failure({ result, baseUrl }: { result: Extract<Discovery, { ok: false }>; baseUrl: string }): React.JSX.Element {
  const preset = PRESETS.find((p) => normalizeBase(p.baseUrl) === normalizeBase(baseUrl));
  return (
    <div className="providers-error" role="alert" data-endpoint-error={result.cors ? "cors" : "http"}>
      <p>{result.reason}</p>
      {result.cors && <p className="providers-hint">If it is running: <code>{corsHint(preset, location.origin)}</code></p>}
    </div>
  );
}

function Endpoint({ entry }: { entry: ProviderEntry }): React.JSX.Element {
  const [result, setResult] = React.useState<Discovery | null>(null);
  const [key, setKey] = React.useState(entry.key ?? "");
  const refresh = React.useCallback(async () => setResult(await discoverModels(entry.baseUrl ?? "", entry.key ?? "")), [entry.baseUrl, entry.key]);
  React.useEffect(() => { void refresh(); }, [refresh]);
  const models = result?.ok ? result.models : entry.models;
  const base = { id: entry.id, type: entry.type, label: entry.label, baseUrl: entry.baseUrl, key: entry.key };
  return (
    <li className="providers-provider" data-endpoint={entry.id} data-endpoint-models={result?.ok ? result.models.length : ""}>
      <div className="providers-provider-head">
        <span className="providers-row-name"><b>{entry.label}</b><small className="t-clip">{entry.baseUrl}</small></span>
        <button type="button" className="button quiet" onClick={() => void refresh()}>Refresh</button>
        <button type="button" className="button quiet" aria-label={"Remove " + entry.label}
          onClick={() => updateProvider(base, () => ({ ...base, baseUrl: undefined, key: undefined, models: [] }))}>Remove</button>
      </div>
      <form className="providers-search" onSubmit={(event) => { event.preventDefault(); updateProvider(base, (old) => ({ ...old, key: key.trim() || undefined })); }}>
        <KeyField label={entry.label + " key"} value={key} onChange={setKey} placeholder="Key (optional)" />
        <button type="submit" className="button outline">Save key</button>
      </form>
      {result && !result.ok && <Failure result={result} baseUrl={entry.baseUrl ?? ""} />}
      <ModelChecklist provider={base} models={models} entry={entry} />
    </li>
  );
}

export function EndpointProviders({ state }: { state: ProvidersState }): React.JSX.Element {
  const [preset, setPreset] = React.useState(PRESETS[0]?.id ?? "custom");
  const chosen = PRESETS.find((p) => p.id === preset);
  const [name, setName] = React.useState(chosen?.label ?? "");
  const [baseUrl, setBaseUrl] = React.useState(chosen?.baseUrl ?? "");
  const [key, setKey] = React.useState("");
  const [failure, setFailure] = React.useState<Extract<Discovery, { ok: false }> | null>(null);
  const endpoints = state.providers.filter((provider) => provider.type === "endpoint");
  function pick(id: string): void {
    setPreset(id);
    const next = PRESETS.find((p) => p.id === id);
    setName(next?.label ?? "");
    setBaseUrl(next?.baseUrl ?? "");
  }
  async function connect(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const result = await discoverModels(baseUrl, key);
    if (!result.ok) { setFailure(result); return; }
    setFailure(null);
    const label = name.trim() || "Endpoint";
    const id = idFor(label, state.providers.map((provider) => provider.id));
    updateProvider({ id, type: "endpoint", label, baseUrl: normalizeBase(baseUrl), key: key.trim() || undefined }, (entry) => entry);
    setKey("");
  }
  return (
    <>
      <section className="app-settings-card" aria-label="Add an endpoint">
        <Kicker>Add an OpenAI-compatible endpoint</Kicker>
        <form className="providers-form" onSubmit={(event) => void connect(event)}>
          <select className="providers-select" aria-label="Server" value={preset} onChange={(event) => pick(event.target.value)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            <option value="custom">Other</option>
          </select>
          <input aria-label="Name" placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
          <input aria-label="Base URL" type="url" placeholder="http://localhost:11434/v1" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} required />
          <KeyField label="Endpoint key" value={key} onChange={setKey} placeholder="Key (optional)" />
          <button type="submit" className="button ink">Connect</button>
        </form>
        {failure && <Failure result={failure} baseUrl={baseUrl} />}
        <p className="app-settings-note">The page calls the endpoint directly, so the server must allow this page's origin (CORS).</p>
      </section>
      {endpoints.length > 0 && <ul className="providers-list">{endpoints.map((entry) => <Endpoint key={entry.id} entry={entry} />)}</ul>}
    </>
  );
}
