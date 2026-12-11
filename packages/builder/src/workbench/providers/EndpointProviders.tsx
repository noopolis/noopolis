// Local and custom providers: any OpenAI-compatible endpoint (Ollama, LM Studio, llama.cpp server, vLLM) with a
// base URL and an optional key. Connect lists its models from /models; tick the ones agents may use.
import * as React from "react";
import { SettingsSection } from "@noopolis/ui/react";
import { updateProvider, type ProviderEntry, type ProvidersState } from "../shared/index.ts";
import { corsHint, discoverModels, normalizeBase, PRESETS, testChat, type ChatTest, type Discovery } from "./endpoint-api.ts";
import { KeyField, ModelChecklist } from "./KeyField.tsx";

const RESERVED = new Set(["anthropic", "openai", "google", "openrouter", "groq", "mistral", "deepseek", "xai", "together", "cerebras", "fireworks", "transformers-js", "webllm", "faux"]);
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "endpoint";
const idFor = (name: string, taken: readonly string[]): string => {
  const base = RESERVED.has(slug(name)) ? "custom-" + slug(name) : slug(name);
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = base + "-" + n;
  return id;
};

function CertificateHint({ origin }: { origin: string }): React.JSX.Element {
  return <span> Your browser may not trust the gateway certificate. Open <a href={origin} target="_blank" rel="noreferrer">{origin}</a> once
    to check and trust its certificate, or install the gateway’s CA certificate.</span>;
}

function Failure({ result, baseUrl }: { result: Extract<Discovery, { ok: false }>; baseUrl: string }): React.JSX.Element {
  const preset = PRESETS.find((p) => normalizeBase(p.baseUrl) === normalizeBase(baseUrl));
  return (
    <div className="providers-error" role="alert" data-endpoint-error={result.cors ? "cors" : "http"}>
      <p>{result.reason}{result.trustOrigin && <CertificateHint origin={result.trustOrigin} />}</p>
      {result.cors && <p className="providers-hint">If it is running: <code>{corsHint(preset, location.origin)}</code></p>}
    </div>
  );
}

function TestChat({ baseUrl, apiKey, model }: { baseUrl: string; apiKey: string; model: string }): React.JSX.Element {
  const [result, setResult] = React.useState<ChatTest | "busy" | null>(null);
  const revision = React.useRef(0);
  React.useEffect(() => {
    setResult(null);
    return () => { revision.current++; };
  }, [baseUrl, apiKey, model]);
  async function run(): Promise<void> {
    const version = revision.current;
    setResult("busy");
    const next = await testChat(baseUrl, apiKey.trim(), model);
    if (version === revision.current) setResult(next);
  }
  return <>
    <button type="button" className="button outline" disabled={!baseUrl.trim() || result === "busy"} onClick={() => void run()}>
      {result === "busy" ? "Testing…" : "Test"}
    </button>
    {result && result !== "busy" && <p role="status" data-chat-test={result.ok ? "ok" : "error"}
      className={result.ok ? "providers-ok" : "providers-error"}>{result.message}{result.trustOrigin && <CertificateHint origin={result.trustOrigin} />}</p>}
  </>;
}

function Endpoint({ entry }: { entry: ProviderEntry }): React.JSX.Element {
  const [result, setResult] = React.useState<Discovery | null>(null);
  const [key, setKey] = React.useState(entry.key ?? "");
  const refresh = React.useCallback(async () => setResult(await discoverModels(entry.baseUrl ?? "", entry.key ?? "")), [entry.baseUrl, entry.key]);
  React.useEffect(() => { void refresh(); }, [refresh]);
  const models = result?.ok ? result.models : entry.models;
  const [picked, setPicked] = React.useState("");
  const chats = models.filter((m) => m.kind === "chat");
  const model = chats.find((m) => m.id === picked)?.id ?? entry.models.find((m) => m.kind === "chat")?.id ?? chats[0]?.id ?? "";
  const base = { id: entry.id, type: entry.type, label: entry.label, baseUrl: entry.baseUrl, key: entry.key };
  return (
    <SettingsSection title={entry.label} attributes={{ "data-endpoint": entry.id, "data-endpoint-models": result?.ok ? result.models.length : "" }} description={<span className="t-clip">{entry.baseUrl}</span>} actions={<>
      <button type="button" className="button quiet" onClick={() => void refresh()}>Refresh</button>
      <button type="button" className="button quiet" aria-label={"Remove " + entry.label}
        onClick={() => updateProvider(base, () => ({ ...base, baseUrl: undefined, key: undefined, models: [] }))}>Remove</button>
    </>}>
      <form className="providers-search" onSubmit={(event) => { event.preventDefault(); updateProvider(base, (old) => ({ ...old, key: key.trim() || undefined })); }}>
        <KeyField label={entry.label + " key"} value={key} onChange={setKey} placeholder="Key (optional)" />
        <button type="submit" className="button outline">Save key</button>
      </form>
      <div className="providers-test">
        <label className="providers-field">Test model
          <select className="providers-select" aria-label="Test model" value={model} onChange={(event) => setPicked(event.target.value)}>
            {chats.map((m) => <option key={m.id}>{m.id}</option>)}
          </select>
        </label>
        <TestChat baseUrl={entry.baseUrl ?? ""} apiKey={key} model={model} />
      </div>
      {result && !result.ok && <Failure result={result} baseUrl={entry.baseUrl ?? ""} />}
      <ModelChecklist provider={base} models={models} entry={entry} />
    </SettingsSection>
  );
}

export function EndpointProviders({ state }: { state: ProvidersState }): React.JSX.Element {
  const [preset, setPreset] = React.useState(PRESETS[0]?.id ?? "custom");
  const chosen = PRESETS.find((p) => p.id === preset);
  const [name, setName] = React.useState(chosen?.label ?? "");
  const [baseUrl, setBaseUrl] = React.useState(chosen?.baseUrl ?? "");
  const [key, setKey] = React.useState("");
  const [model, setModel] = React.useState("");
  const [failure, setFailure] = React.useState<Extract<Discovery, { ok: false }> | null>(null);
  const endpoints = state.providers.filter((provider) => provider.type === "endpoint");
  function pick(id: string): void {
    setPreset(id);
    setKey("");
    setModel(id === "openrouter" ? "openrouter/free" : "");
    setFailure(null);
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
      {endpoints.map((entry) => <Endpoint key={entry.id} entry={entry} />)}
      <SettingsSection title="Add an OpenAI-compatible endpoint" description="The page calls the endpoint directly, so the server must allow this page's origin (CORS).">
        <form className="providers-form" onSubmit={(event) => void connect(event)}>
          <label className="providers-field">Server<select className="providers-select" aria-label="Server" value={preset} onChange={(event) => pick(event.target.value)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            <option value="custom">Other</option>
          </select></label>
          <label className="providers-field">Name<input placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="providers-field">Base URL<input type="url" placeholder="http://localhost:11434/v1" value={baseUrl} onChange={(event) => { setBaseUrl(event.target.value); setKey(""); setFailure(null); }} required /></label>
          <KeyField label="Endpoint key" value={key} onChange={setKey} placeholder={preset === "openrouter" ? "Paste your gateway key" : "Key (optional)"} />
          {preset === "openrouter" && <p className="providers-note">Create a key in your <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">OpenRouter key settings</a>.</p>}
          <label className="providers-field">Test model<input value={model} placeholder="First available chat model" onChange={(event) => setModel(event.target.value)} /></label>
          <div className="providers-actions"><button type="submit" className="button ink">Connect</button>
            <TestChat baseUrl={baseUrl} apiKey={key} model={model} />
          </div>
        </form>
        {failure && <Failure result={failure} baseUrl={baseUrl} />}
      </SettingsSection>
    </>
  );
}
