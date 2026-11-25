import * as React from "react";
import { assetKinds } from "../catalog.js";
import { pageUrl } from "../routes.js";
import { Icon } from "./Controls.jsx";
import { exportLibrary } from "../library-actions.js";

export function LibrarySources({ data, libraries, source, onSource, onCreate, hasPersonalEntries }) {
  const [mode, setMode] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  const request = React.useRef(null);
  const file = React.useRef(null);
  const urlField = React.useRef(null);
  const toggle = React.useRef(null);
  const selected = data.libraries.find((lib) => lib.id === source);
  React.useEffect(() => () => request.current?.abort(), []);
  React.useEffect(() => { if (mode === "import") urlField.current?.focus(); }, [mode]);
  function close() {
    request.current?.abort();
    request.current = null;
    setMode(""); setError(""); setPending(false);
    toggle.current?.focus();
  }
  async function load(operation) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(""); setPending(true);
    try {
      const id = await operation(controller.signal);
      if (controller.signal.aborted) return;
      onSource(id); setUrl(""); close();
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally {
      if (request.current === controller) setPending(false);
    }
  }
  function selectSource(id) {
    close();
    onSource(id);
  }
  return (
    <>
      <div className="library-toolbar">
        <label className="library-source">
          <span>Source</span>
          <select aria-label="Library source" value={source} onChange={(e) => selectSource(e.target.value)}>
            <option value="official">Noopolis library</option>
            <option value="personal">My library</option>
            {data.libraries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button type="button" ref={toggle} className="button outline" aria-expanded={mode === "import"}
          onClick={() => { if (mode === "import") close(); else { setError(""); setMode("import"); } }}>
          <Icon name="plus" />Import library
        </button>
        {source === "personal" && <select className="library-create" aria-label="Create a library item" value="" onChange={(e) => onCreate(e.target.value)}>
          <option value="">New item…</option>
          {Object.entries(assetKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>}
        {source === "personal" && hasPersonalEntries && <button type="button" className="button outline" onClick={() => exportLibrary(data)}>
          <Icon name="export" />Export library
        </button>}
        {selected?.url && <a className="library-example" href={selected.url} target="_blank" rel="noopener noreferrer"
          aria-label={"Source JSON for " + selected.name}>{new URL(selected.url).host}</a>}
        {selected?.url && <button type="button" className="button quiet" disabled={pending}
          onClick={() => load((signal) => libraries.refresh(selected, signal))}>Refresh</button>}
        {selected && <button type="button" className="button quiet" onClick={() => { close(); setMode("remove"); }}>Remove library</button>}
      </div>
      {mode === "import" && (
        <form className="library-import" onSubmit={(e) => { e.preventDefault(); load((signal) => libraries.fromUrl(url, signal)); }}>
          <label htmlFor="library-url">Library JSON URL</label>
          <input id="library-url" ref={urlField} type="url" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.org/library.json" required autoComplete="off" />
          {location.protocol !== "file:" && <a className="library-example" href={new URL("library.json", pageUrl("home")).href}
            target="_blank" rel="noopener noreferrer">See an example JSON index</a>}
          <div className="library-form-actions">
            <button type="submit" className="button coral-action" disabled={pending}>{pending ? "Importing…" : "Import from URL"}</button>
            <button type="button" className="button outline" onClick={() => file.current.click()}>Choose JSON file</button>
            <input ref={file} type="file" hidden accept=".json,application/json" aria-label="Library JSON file" onChange={(e) => {
              const selectedFile = e.target.files[0]; e.target.value = "";
              if (selectedFile) load(async (signal) => {
                const raw = await selectedFile.text();
                if (signal.aborted) return;
                let json;
                try { json = JSON.parse(raw); } catch { throw Error("Choose a valid JSON file."); }
                return libraries.fromFile(json);
              });
            }} />
            <button type="button" className="button quiet" onClick={close}>Cancel</button>
          </div>
        </form>
      )}
      {mode === "remove" && selected && (
        <div className="library-import">
          <p>Remove {selected.name} from this browser? Your projects keep their copies.</p>
          <div className="library-form-actions">
            <button type="button" className="button outline" onClick={() => {
              try { libraries.remove(source); selectSource("official"); } catch (err) { setError(err.message); }
            }}>Remove from this browser</button>
            <button type="button" className="button quiet" onClick={close}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p className="library-error" role="alert">{error}</p>}
    </>
  );
}
