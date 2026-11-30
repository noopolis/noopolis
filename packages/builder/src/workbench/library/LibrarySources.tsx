// The Library's source picker (official, My library, imported libraries) with import, refresh, export and
// removal, around the category and destination controls.
import * as React from "react";
import { assetKinds } from "@noopolis/model";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Icon } from "../../ui/components.ts";
import { pageUrl } from "../shared/index.ts";
import { exportLibrary } from "./library-actions.tsx";
import type { LibraryStore } from "./library-store.ts";

type Mode = "" | "import" | "remove";

export interface LibrarySourcesProps {
  data: LibraryWorkspace;
  libraries: LibraryStore;
  source: string;
  onSource: (id: string) => void;
  onCreate: (kind: string) => void;
  hasPersonalEntries: boolean;
  children?: React.ReactNode;
}

export function LibrarySources({ data, libraries, source, onSource, onCreate, hasPersonalEntries, children }: LibrarySourcesProps): React.JSX.Element {
  const [mode, setMode] = React.useState<Mode>("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  const request = React.useRef<AbortController | null>(null);
  const dialog = React.useRef<HTMLDialogElement>(null);
  const file = React.useRef<HTMLInputElement>(null);
  const importButton = React.useRef<HTMLButtonElement>(null);
  const selected = data.libraries.find((lib) => lib.id === source);

  React.useEffect(() => () => request.current?.abort(), []);
  React.useEffect(() => {
    if (!mode) return;
    const box = dialog.current;
    if (!box) return;
    box.showModal();
    box.querySelector<HTMLElement>(mode === "import" ? 'input[type="url"]' : "[data-cancel]")?.focus();
    return () => box.close();
  }, [mode]);

  function reset(): void {
    if (dialog.current?.open) dialog.current.close();
    request.current?.abort();
    request.current = null;
    setMode("");
    setPending(false);
    setError("");
  }
  function open(next: Mode): void {
    reset();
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
      importButton.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }
  const alert = error && <p className="library-error" role="alert">{error}</p>;
  return (
    <>
      <div className="library-source-row">
        <label className="library-field">Source
          <select aria-label="Library source" value={source} onChange={(e) => choose(e.target.value)}>
            <option value="official">Noopolis library</option>
            <option value="personal">My library</option>
            {data.libraries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button type="button" className="button outline library-import-button" ref={importButton}
          aria-haspopup="dialog" onClick={() => open("import")}>
          <Icon name="plus" />Import library
        </button>
      </div>
      <div className="library-sidebar-body">
        {children}
        {(source === "personal" || selected) && (
          <div className="library-source-actions">
            {source === "personal" && (
              <select aria-label="Create a library item" value="" onChange={(e) => onCreate(e.target.value)}>
                <option value="">New item…</option>
                {Object.entries(assetKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
              </select>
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
      {mode && (
        <dialog ref={dialog} aria-labelledby="library-dialog-title" onCancel={(e) => { e.preventDefault(); reset(); }}>
          <form onSubmit={(e) => {
            e.preventDefault();
            if (mode === "remove") return remove();
            const field = e.currentTarget.elements.namedItem("url");
            const url = field instanceof HTMLInputElement ? field.value : "";
            void load((signal) => libraries.fromUrl(url, signal));
          }}>
            <div className="form-head">
              <h2 id="library-dialog-title">{mode === "import" ? "Import library" : "Remove library"}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={reset}><Icon name="x" /></button>
            </div>
            <div className="form-body">
              {mode === "import" ? (
                <>
                  <label className="field">Library JSON URL
                    <input type="url" name="url" placeholder="https://example.org/library.json" required autoComplete="off" />
                  </label>
                  {location.protocol !== "file:" && <a className="library-example" href={new URL("library.json", pageUrl("home")).href}
                    target="_blank" rel="noopener noreferrer">See an example JSON index</a>}
                  <input ref={file} type="file" hidden accept=".json,application/json" aria-label="Library JSON file" onChange={importFile} />
                </>
              ) : <p>Remove {selected?.name} from this browser? Your projects keep their copies.</p>}
              {alert}
            </div>
            <div className="form-foot library-dialog-actions">
              {mode === "import" && <button type="button" className="button outline" onClick={() => file.current?.click()}>Choose JSON file</button>}
              <button type="button" data-cancel className="button quiet" onClick={reset}>Cancel</button>
              <button type="submit" className="button coral-action" disabled={pending}>
                {mode === "remove" ? "Remove from this browser" : pending ? "Importing…" : "Import from URL"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
