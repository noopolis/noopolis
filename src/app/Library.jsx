import * as React from "react";
import { categories, libraryGroups } from "../library-items.js";
import { destinations } from "../preset-panel.js";
import { Icon } from "./Controls.jsx";
import { LibraryCard } from "./LibraryCard.jsx";
import { LibrarySources } from "./LibrarySources.jsx";

const sourceKey = "noopolis.library.source.v1";

export function useLibraryBrowser(data, ui, onAction) {
  const [query, setQuery] = React.useState("");
  const [chosen, setChosen] = React.useState(() => {
    try { return sessionStorage.getItem(sourceKey) || "official"; } catch { return "official"; }
  });
  if (ui.page !== "library") return null;
  const source = ["personal", "official"].includes(chosen) || data.libraries.some((l) => l.id === chosen) ? chosen : "official";
  const groups = libraryGroups(data, source);
  const types = categories.filter(([id]) => groups[id].length);
  const [tab, label] = types.find(([id]) => id === (ui.presetTab || "organizations")) || types[0] || [];
  const search = query.trim().toLowerCase();
  const items = (groups[tab] || []).filter((item) => {
    const root = item.teams?.find((t) => t.id === item.root);
    return [item.name, item.description || root?.description].join(" ").toLowerCase().includes(search);
  });

  function choose(id) {
    setQuery("");
    onAction("preset-tab", id);
  }
  function chooseSource(id) {
    try { sessionStorage.setItem(sourceKey, id); } catch {}
    setChosen(id);
    choose("organizations");
  }
  return { source, groups, types, tab, label, items, query, setQuery, choose, chooseSource };
}

export function LibraryHeader({ library }) {
  const { label, query, setQuery } = library;
  return (
    <div className="library-heading">
      <h1>Library</h1>
      {label && <span className="library-current-type">{label}</span>}
      {label && (
        <label className="project-search library-search">
          <Icon name="search" />
          <input type="search" value={query} aria-label={"Search " + label.toLowerCase()}
            placeholder={"Search " + label.toLowerCase()} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
    </div>
  );
}

function LibraryCategories({ library }) {
  const { types, groups, tab, choose } = library;
  if (!types.length) return null;
  return (
    <nav className="library-types" aria-label="Library categories">
      <label className="library-type-picker">Object type
        <select aria-label="Library category" value={tab} onChange={(e) => choose(e.target.value)}>
          {types.map(([id, name]) => <option key={id} value={id}>{name} ({groups[id].length})</option>)}
        </select>
      </label>
      {types.map(([id, name, symbol]) => (
        <button key={id} type="button" aria-pressed={id === tab} onClick={() => choose(id)}>
          <Icon name={symbol} /><span>{name}</span><small>{groups[id].length}</small>
        </button>
      ))}
    </nav>
  );
}

function LibraryDestination({ data, project, ui, tab, onAction }) {
  if (!project && data.societies.length && tab)
    return (
      <label className="library-field">Add to a project
        <select aria-label="Choose a project" value="" onChange={(e) => onAction("library-project", e.target.value)}>
          <option value="">Choose a project…</option>
          {data.societies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    );
  if (!project || !["agents", "organizations", "teams", "families", "skins"].includes(tab)) return null;
  const target = ui.presetParent ?? ui.focus;
  return (
    <label className="library-field">{tab === "skins" ? "Apply skin to" : "Add inside"}
      <select key={project.id} id="preset-parent" defaultValue={target === project.id ? "" : target || ""}>
        {destinations(project).filter(([id]) => !project.rootGroupId || id !== project.id)
          .map(([id, name]) => <option key={id} value={id === project.id ? "" : id}>{name}</option>)}
      </select>
    </label>
  );
}

export function LibrarySidebar({ data, project, ui, libraries, library, onAction }) {
  return (
    <LibrarySources
      data={data}
      libraries={libraries}
      source={library.source}
      onSource={library.chooseSource}
      hasPersonalEntries={!!library.types.length}
      onCreate={(kind) => { library.choose(kind); onAction("create-asset", kind); }}
    >
      <LibraryCategories library={library} />
      <LibraryDestination data={data} project={project} ui={ui} tab={library.tab} onAction={onAction} />
    </LibrarySources>
  );
}

export function LibraryResults({ library, project }) {
  const { items, tab, source, label } = library;
  if (!items.length) {
    const message = label ? "No matches. Try another search."
      : source === "personal" ? "Save an agent or group from its editor to start your library."
      : "This library has no entries yet.";
    return <p className="library-empty" role="status">{message}</p>;
  }
  return (
    <section className="library-grid" aria-label={label}>
      {items.map((item) => <LibraryCard key={item.id} item={item} tab={tab} project={project} personal={source === "personal"} />)}
    </section>
  );
}
