import { skins } from "../worlds/contract/index.ts";
import * as React from "react";
import { useSearch } from "wouter/use-browser-location";
import { closeSkinPreview, openSkinPreview } from "../editor/index.js";

import { categories, categoryHelp, libraryGroups, destinations, editLibraryAgent } from "../library/index.js";
import { Icon } from "../ui/components.ts";
import { LibraryCard } from "./LibraryCard.jsx";
import { LibrarySources } from "./LibrarySources.jsx";
import { LibraryEntryDialog } from "./LibraryEntryDialog.jsx";
import { SkinWorldPreview } from "./SkinWorldPreview.jsx";

const sourceKey = "noopolis.library.source.v1";

export function useLibraryBrowser(data, ui, onAction) {
  const params = new URLSearchParams(useSearch());
  const preview = skins.get(params.get("skin"));
  const [initialTab] = React.useState(preview ? "skins" : "organizations");
  const [query, setQuery] = React.useState("");
  const [chosen, setChosen] = React.useState(() => {
    if (preview) return "official";
    try { return sessionStorage.getItem(sourceKey) || "official"; } catch { return "official"; }
  });
  if (ui.page !== "library") return null;
  const source = !preview && (["personal", "official"].includes(chosen) || data.libraries.some((l) => l.id === chosen)) ? chosen : "official";
  const groups = libraryGroups(data, source);
  const types = categories.filter(([id]) => groups[id].length);
  const category = preview ? "skins" : (ui.presetTab || initialTab);
  const [tab, label] = types.find(([id]) => id === category) || types[0] || [];
  const search = query.trim().toLowerCase();
  const items = (groups[tab] || []).filter((item) => {
    const root = item.teams?.find((t) => t.id === item.root);
    return [item.name, item.description || root?.description].join(" ").toLowerCase().includes(search);
  });

  function choose(id) {
    setQuery("");
    onAction("preset-tab", id);
  }
  function chooseSource(id, category = "organizations") {
    try { sessionStorage.setItem(sourceKey, id); } catch {}
    setChosen(id);
    choose(category);
  }
  return { source, groups, types, tab, label, items, query, setQuery, choose, chooseSource, preview, architecture: params.get("architecture") };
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

export function LibraryResults({ library, project, data, libraries }) {
  const [entry, setEntry] = React.useState(null);
  const { items, tab, source, label } = library;
  function editor(profile, item) {
    setEntry(null);
    // The form dialog renders synchronously, which React cannot do from inside an effect of this tree.
    queueMicrotask(() => editLibraryAgent({ data, libraries, profile, original: source === "personal" ? item : null,
      onSaved: () => library.chooseSource("personal", "agents") }));
  }
  function open(item) {
    if (tab === "skins") return openSkinPreview(item.id);
    const profile = (item.definition || item.cached)?.agent;
    if (item.kind === "agent" && profile) editor(profile, item);
    else setEntry(item);
  }
  const message = label ? "No matches. Try another search."
    : source === "personal" ? "Save an agent or group here to start your library." : "This library has no entries yet.";
  return <>
    {categoryHelp[tab] && <p className="category-help">{categoryHelp[tab]}</p>}
    {(tab === "agents" || source === "personal") && <div className="library-results-actions">
      <button type="button" className="button outline" onClick={() => editor(null, null)}><Icon name="plus" />New agent</button>
    </div>}
    {items.length > 0 ? (
    <section className="library-grid" aria-label={label}>
      {items.map((item) => <LibraryCard key={item.id} item={item} tab={tab} project={project} personal={source === "personal"} onOpen={open} />)}
    </section>
    ) : <p className="library-empty" role="status">{message}</p>}
    {library.preview && <SkinWorldPreview key={library.preview.id} skin={library.preview} architecture={library.architecture} onClose={closeSkinPreview} />}
    {entry && <LibraryEntryDialog item={entry} tab={tab} data={source === "official" ? {} : data}
      libraries={libraries} onClose={() => setEntry(null)} onAgent={editor} />}
  </>;
}
