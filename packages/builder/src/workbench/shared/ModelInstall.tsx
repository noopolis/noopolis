// Installing a browser model, and the model choice every mind picker shares: only models configured in
// Settings > Providers, and with none configured, an offer to install the recommended small browser model.
import * as React from "react";
import { Action } from "@noopolis/ui/react";
import { MODELS_UNAVAILABLE } from "./models-unavailable.ts";
import { gpuSupport, installModel, type InstallProgress, type LocalModel } from "./local-models.ts";
import { BROWSER_PROVIDERS, configuredModels, onProvidersChange, RECOMMENDED_MODEL, updateProvider, type ConfiguredModel } from "./model-providers.ts";

/** Adds an installed browser model to the configured list. */
export function addBrowserModel(model: LocalModel, bytes?: number): void {
  const provider = BROWSER_PROVIDERS[model.engine];
  updateProvider({ id: provider.id, type: "browser", label: provider.label }, (entry) => ({
    ...entry,
    models: [...entry.models.filter((old) => old.id !== model.model), { id: model.model, kind: model.kind, dtype: model.dtype, bytes }],
  }));
}

export type InstallState = { phase: "idle" | "installing" | "error"; progress: InstallProgress | null; error: string };

const percent = (progress: InstallProgress | null): number =>
  progress && progress.total > 0 ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : 0;

/** Install with progress; the model joins the configured list when it has downloaded and loaded once. */
export function useInstall(): { state: InstallState; install: (model: LocalModel, bytes?: number) => Promise<boolean> } {
  const [state, setState] = React.useState<InstallState>({ phase: "idle", progress: null, error: "" });
  const install = React.useCallback(async (model: LocalModel, bytes?: number): Promise<boolean> => {
    setState({ phase: "installing", progress: null, error: "" });
    try {
      await installModel(model, (progress) => setState((old) => ({ ...old, progress })));
      addBrowserModel(model, bytes);
      setState({ phase: "idle", progress: null, error: "" });
      return true;
    } catch (failure) {
      const unavailable = failure instanceof Error && failure.message === MODELS_UNAVAILABLE;
      setState({ phase: "error", progress: null, error: unavailable ? MODELS_UNAVAILABLE : "Install stopped. Check your connection and free storage, then retry. Files already cached can be reused." });
      return false;
    }
  }, []);
  return { state, install };
}

export function InstallProgressBar({ state }: { state: InstallState }): React.JSX.Element | null {
  if (state.phase === "error") return <p className="providers-error" role="alert">{state.error}</p>;
  if (state.phase !== "installing") return null;
  const value = percent(state.progress);
  return (
    <div className="providers-progress" data-install-progress={value}>
      <progress max={100} value={value} aria-label="Download progress" />
      <small className="t-clip">{value}%{state.progress?.text ? " · " + state.progress.text : ""}</small>
    </div>
  );
}

/** The recommended small chat model, installed in one click. Picks the 4-bit GPU build when WebGPU is there. */
export function RecommendedModel(): React.JSX.Element {
  const { state, install } = useInstall();
  async function start(): Promise<void> {
    const gpu = await gpuSupport();
    const device = gpu.webgpu ? "webgpu" : "wasm";
    await install({ engine: RECOMMENDED_MODEL.engine, model: RECOMMENDED_MODEL.id, kind: "chat", dtype: RECOMMENDED_MODEL.dtype[device] }, RECOMMENDED_MODEL.bytes[device]);
  }
  return (
    <div className="providers-recommended" data-recommended-model>
      <button type="button" className="button ink" disabled={state.phase === "installing"} onClick={() => void start()}>
        {state.phase === "installing" ? "Installing " + RECOMMENDED_MODEL.label : (state.phase === "error" ? "Retry " : "Install ") + RECOMMENDED_MODEL.label + " (under 1 GB)"}
      </button>
      <InstallProgressBar state={state} />
    </div>
  );
}

export function useConfiguredModels(): ConfiguredModel[] {
  const [models, setModels] = React.useState(() => configuredModels("chat"));
  React.useEffect(() => onProvidersChange(() => setModels(configuredModels("chat"))), []);
  return models;
}

export interface ModelChoiceProps {
  id: string;
  name: string;
  label: string;
  value: string;
  /** The first option, such as "Runtime default"; omitted, the first configured model is the default. */
  none?: string | undefined;
  onChange: (ref: string) => void;
}

/** A select of the configured chat models; with none, the recommended install and a way to Providers. */
export function ModelChoice({ id, name, label, value, none, onChange }: ModelChoiceProps): React.JSX.Element {
  const models = useConfiguredModels();
  if (!models.length) {
    return (
      <div className="providers-empty" data-no-models>
        <p>No models are set up in this browser.</p>
        <RecommendedModel />
        <Action action="app-settings" id="providers" label="Open Providers" className="button quiet" />
      </div>
    );
  }
  const known = !value || models.some((model) => model.ref === value);
  return (
    <select id={id} name={name} className="ds-inline" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {none !== undefined && <option value="">{none}</option>}
      {!known && <option value={value}>{value} (not set up here)</option>}
      {models.map((model) => <option key={model.ref} value={model.ref}>{model.label}</option>)}
    </select>
  );
}
