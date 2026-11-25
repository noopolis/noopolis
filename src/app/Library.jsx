import * as React from "react";
import { categories, libraryGroups } from "../library-items.js";
import { destinations } from "../preset-panel.js";
import { Icon } from "./Controls.jsx";
import { LibraryCard } from "./LibraryCard.jsx";
import { LibrarySources } from "./LibrarySources.jsx";

const sourceKey = "noopolis.library.source.v1";

export function Library({ data, project, ui, libraries, onAction }) {
  const [query, setQuery] = React.useState("");
  const [chosen, setChosen] = React.useState(() => {
    try { return sessionStorage.getItem(sourceKey) || "official"; } catch { return "official"; }
  });
  const source = ["personal", "official"].includes(chosen) || data.libraries.some((l) => l.id === chosen) ? chosen : "official";
  const groups = libraryGroups(data, source);
  const available = categories.filter(([id]) => groups[id].length);
  const [tab, label] = available.find(([id]) => id === (ui.presetTab || "organizations")) || available[0] || [];
  const normalized = query.trim().toLowerCase();
  const items = (groups[tab] || []).filter((item) => {
    const root = item.teams?.find((t) => t.id === item.root);
    return [item.name, item.description || root?.description].join(" ").toLowerCase().includes(normalized);
  });
  function choose(id) { setQuery(""); onAction("preset-tab", id); }
  function chooseSource(id) {
    try { sessionStorage.setItem(sourceKey, id); } catch {}
    setChosen(id); setQuery("");
    onAction("preset-tab", "organizations");
  }
  const target = ui.presetParent ?? ui.focus;
  const personalCount = source === "personal" && Object.values(groups).some((items) => items.length);
  const showGroups = project && ["agents", "organizations", "teams", "families", "skins"].includes(tab);
  return (
    <section className="marketplace-page">
      <header className="marketplace-head">
        <div><Icon name="library" /><h1>Library</h1></div>
        <p>Start a project from a preset, or bring agents and tools into one you’re building.</p>
        <LibrarySources data={data} libraries={libraries} source={source} onSource={chooseSource} hasPersonalEntries={personalCount}
          onCreate={(kind) => { choose(kind); onAction("create-asset", kind); }} />
      </header>
      {available.length > 0 && <div className="collection-layout">
        <label className="market-category-select">Category
          <select aria-label="Library category" value={tab} onChange={(e) => choose(e.target.value)}>
            {available.map(([id, name]) => <option key={id} value={id}>{name} ({groups[id].length})</option>)}
          </select>
        </label>
        <nav aria-label="Library categories" className="collection-tabs">
          {available.map(([id, name, symbol]) => (
            <button key={id} type="button" data-id={id} aria-pressed={tab === id}
              className={tab === id ? "chosen" : ""} onClick={() => choose(id)}>
              <Icon name={symbol} /><span>{name}</span><small>{groups[id].length}</small>
            </button>
          ))}
        </nav>
        <div className="collection-content">
          <header><h2>{label}</h2></header>
          <label className="market-search project-search">
            <Icon name="search" /><input type="search" value={query} aria-label={"Search " + label.toLowerCase()}
              placeholder={"Search " + label.toLowerCase()} onChange={(e) => setQuery(e.target.value)} />
          </label>
          {!project && data.societies.length > 0 && (
            <label className="marketplace-target">Add to a project
              <select aria-label="Choose a project" value="" onChange={(e) => onAction("library-project", e.target.value)}>
                <option value="">Choose a project…</option>
                {data.societies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {showGroups && <label className="marketplace-target">{tab === "skins" ? "Apply skin to" : "Add inside"}
            <select key={project.id} id="preset-parent" defaultValue={target === project.id ? "" : target || ""}>
              {destinations(project).filter(([id]) => !project.rootGroupId || id !== project.id)
                .map(([id, name]) => <option key={id} value={id === project.id ? "" : id}>{name}</option>)}
            </select>
          </label>}
          <div className="collection-grid">
            {items.map((item) => <LibraryCard key={item.id} item={item} tab={tab} project={project} personal={source === "personal"} />)}
            {!items.length && <p>{normalized ? "No matches. Try another search." : "No entries in this category yet."}</p>}
          </div>
        </div>
      </div>}
      {source === "personal" && !personalCount && <p className="library-empty">Save an agent or group from its editor to start your library.</p>}
      {!available.length && source !== "personal" && <p className="library-empty">This library has no entries yet.</p>}
    </section>
  );
}
