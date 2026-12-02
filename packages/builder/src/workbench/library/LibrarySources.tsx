// The Library's source picker (official, My library, imported libraries) with import, refresh, export and
// removal, powered by Base UI Menu, Modal and SegmentedTabs.
import * as React from "react";
import { assetKinds } from "@noopolis/model";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Dropdown, Icon, Modal, SegmentedTabs } from "../../ui/components.ts";
import { pageUrl } from "../shared/index.ts";
import { exportLibrary } from "./library-actions.tsx";
import type { LibraryStore } from "./library-store.ts";

type Mode = "" | "import" | "remove";
type ImportTab = "url" | "file";

export interface LibrarySourcesProps {
  data: LibraryWorkspace;
  libraries: LibraryStore;
  source: string;
  onSource: (id: string) => void;
  onCreate: (kind: string) => void;
  onCreateAgent: () => void;
  hasPersonalEntries: boolean;
  children?: React.ReactNode;
}

export function LibrarySources({
  data, libraries, source, onSource, onCreate, onCreateAgent, hasPersonalEntries, children,
}: LibrarySourcesProps): React.JSX.Element {
  const [mode, setMode] = React.useState<Mode>("");
  const [importTab, setImportTab] = React.useState<ImportTab>("url");
  const [urlValue, setUrlValue] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  const request = React.useRef<AbortController | null>(null);
  const file = React.useRef<HTMLInputElement>(null);
  const selected = data.libraries.find((lib) => lib.id === source);

  React.useEffect(() => () => request.current?.abort(), []);

  function reset(): void {
    request.current?.abort();
    request.current = null;
    setMode("");
    setUrlValue("");
    setPending(false);
    setError("");
  }
  function open(next: Mode): void {
    reset();
    setImportTab("url");
    setMode(next);
  }
  function choose(id: string): void {
    reset();
    onSource(id);
  }
  async function load(operation: (signal: AbortSignal) => Promise<string> | string): Promise<void> {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setPending(true);
    try {
      const id = await operation(controller.signal);
      if (!controller.signal.aborted) choose(id);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (request.current === controller) setPending(false);
    }
  }
  function importFile(event: React.ChangeEvent<HTMLInputElement>): void {
    const selectedFile = event.target.files?.[0];
    event.target.value = "";
    if (!selectedFile) return;
    void load(async (signal) => {
      const raw = await selectedFile.text();
      signal.throwIfAborted();
      let json: unknown;
      try { json = JSON.parse(raw); } catch { throw Error("Choose a valid JSON file."); }
      return libraries.fromFile(json);
    });
  }
  function remove(): void {
    try {
      libraries.remove(source);
      choose("official");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const alert = error && <p className="library-error" role="alert">{error}</p>;
  return (
    <>
      <div className="library-source-row">
        <div className="library-field">
          <span>Source</span>
          <Dropdown
            label="Library source"
            value={source}
            options={[
              { value: "official", label: "Noopolis library", icon: "library" },
              { value: "personal", label: "My library", icon: "star" },
              ...data.libraries.map((item) => ({ value: item.id, label: item.name, icon: "globe" as const })),
            ]}
            onChange={choose}
            action={{ label: "Import library…", icon: "plus", onSelect: () => open("import") }}
          />
        </div>
      </div>
      <div className="library-sidebar-body">
        {children}
        {(source === "personal" || selected) && (
          <div className="library-source-actions">
            {source === "personal" && (
              <>
                <button type="button" className="sidebar-action" onClick={onCreateAgent}>
                  <Icon name="plus" />New agent
                </button>
                <Dropdown
                  label="Create a library item"
                  value=""
                  placeholder="New item…"
                  options={Object.entries(assetKinds).map(([kind, label]) => ({ value: kind, label }))}
                  onChange={onCreate}
                />
              </>
            )}
            {source === "personal" && hasPersonalEntries && (
              <button type="button" className="sidebar-action" onClick={() => exportLibrary(data)}>
                <Icon name="export" />Export library
              </button>
            )}
            {selected?.url && (
              <>
                <a className="library-example" href={selected.url} target="_blank" rel="noopener noreferrer"
                  aria-label={"Source JSON for " + selected.name}>{new URL(selected.url).host}</a>
                <button type="button" className="sidebar-action" disabled={pending}
                  onClick={() => void load((signal) => libraries.refresh(selected, signal))}>Refresh</button>
              </>
            )}
            {selected && <button type="button" className="sidebar-action" onClick={() => open("remove")}>Remove library</button>}
            {!mode && alert}
          </div>
        )}
      </div>
      {mode === "import" && (
        <Modal
          open
          onOpenChange={(next) => { if (!next) reset(); }}
          title="Import library"
          subtitle="Add a shared collection of agents, presets, or toolsets from a URL or JSON file."
          footer={
            <>
              <button type="button" className="button outline" disabled={pending} onClick={reset}>Cancel</button>
              {importTab === "url" ? (
                <button type="submit" form="library-import-form" className="button ink" disabled={pending}>
                  {pending ? "Importing…" : "Import from URL"}
                </button>
              ) : (
                <button type="button" className="button ink" disabled={pending} onClick={() => file.current?.click()}>
                  <Icon name="open" />Choose JSON file
                </button>
              )}
            </>
          }
        >
          <SegmentedTabs
            label="Import method"
            value={importTab}
            onChange={(next) => { setError(""); setImportTab(next as ImportTab); }}
            options={[{ value: "url", label: "From URL" }, { value: "file", label: "JSON file" }]}
          />
          {importTab === "url" ? (
            <form
              id="library-import-form"
              className="detail-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void load((signal) => libraries.fromUrl(urlValue, signal));
              }}
            >
              <label className="field">
                <span>Library JSON URL</span>
                <input
                  name="url"
                  type="url"
                  required
                  autoFocus
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  placeholder="https://example.org/library.json"
                />
              </label>
              <p className="field-hint">
                Point to any hosted <code>noopolis.library.v1</code> index.
                {typeof location !== "undefined" && location.protocol !== "file:" && (
                  <>
                    {" "}
                    <a className="library-example" href={new URL("library.json", pageUrl("home")).href} target="_blank" rel="noopener noreferrer">
                      See an example JSON index
                    </a>
                  </>
                )}
              </p>
            </form>
          ) : (
            <div className="import-dropzone">
              <Icon name="open" />
              <p>Choose a local <code>.json</code> library file exported from Noopolis.</p>
              <button type="button" className="button outline" disabled={pending} onClick={() => file.current?.click()}>
                Browse files
              </button>
              <input ref={file} type="file" accept=".json,application/json" hidden onChange={importFile} />
            </div>
          )}
          {alert}
        </Modal>
      )}
      {mode === "remove" && (
        <Modal
          open
          onOpenChange={(next) => { if (!next) reset(); }}
          title="Remove library?"
          footer={
            <>
              <button type="button" className="button outline" onClick={reset}>Cancel</button>
              <button type="button" className="button ink" onClick={remove}>Remove library</button>
            </>
          }
        >
          <p className="detail-summary">
            Remove <strong>{selected?.name}</strong> from your saved libraries? Items already added to your projects stay in those projects.
          </p>
          {alert}
        </Modal>
      )}
    </>
  );
}
