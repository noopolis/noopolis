// The Library page: its heading with search, the sidebar of sources, categories and destination, and the
// cards of the chosen category.
import * as React from "react";
import { useSearch } from "wouter/use-browser-location";
import type { Person, SkinDefinition, Society } from "@noopolis/model";
import { categories, categoryHelp, destinations, libraryGroups, type LibraryCategory, type LibraryItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Dropdown, Icon } from "../../ui/components.ts";
import { skins } from "../../worlds/contract/index.ts";
import { closeSkinPreview, libraryTabForUrl, libraryTabUrl, openSkinPreview, type ViewState, type WorldSlot } from "../shared/index.ts";
import { LibraryCard } from "./LibraryCard.tsx";
import { LibraryEntryDialog } from "./LibraryEntryDialog.tsx";
import { editLibraryAgent } from "./LibraryAgentForm.tsx";
import type { LibraryStore } from "./library-store.ts";
import { LibrarySources } from "./LibrarySources.tsx";
import { SkinWorldPreview } from "./SkinWorldPreview.tsx";

const sourceKey = "noopolis.library.source.v1";

// The page's action dispatcher.
export type LibraryAction = (name: string, id?: string) => unknown;

export interface LibraryBrowser {
  source: string;
  groups: Record<string, LibraryItem[]>;
  types: LibraryCategory[];
  tab: string | undefined;
  label: string | undefined;
  items: LibraryItem[];
  query: string;
  setQuery: (query: string) => void;
  choose: (id: string) => void;
  chooseSource: (id: string, category?: string) => void;
  preview: SkinDefinition | undefined;
  architecture: string | null;
}

export function useLibraryBrowser(data: LibraryWorkspace, ui: ViewState, onAction: LibraryAction): LibraryBrowser | null {
  const params = new URLSearchParams(useSearch());
  const preview = skins.get(params.get("skin") ?? "");
  const [initialTab] = React.useState(() => {
    if (preview) return "skins";
    try { return libraryTabForUrl(new URL(location.href)) || "organizations"; } catch { return "organizations"; }
  });
  const [query, setQuery] = React.useState("");
  const [chosen, setChosen] = React.useState(() => {
    if (preview) return "official";
    try { return sessionStorage.getItem(sourceKey) || "official"; } catch { return "official"; }
  });
  if (ui.page !== "library") return null;
  const source = !preview && (["personal", "official"].includes(chosen) || data.libraries.some((l) => l.id === chosen)) ? chosen : "official";
  const groups = libraryGroups(data, source);
  const types = categories.filter(([id]) => groups[id]?.length);
  const category = preview ? "skins" : (ui.presetTab || initialTab);
  const [tab, label] = types.find(([id]) => id === category) || types[0] || [];
  const search = query.trim().toLowerCase();
  const items = (groups[tab ?? ""] || []).filter((item) => {
    const root = item.teams?.find((t) => t.id === item.root);
    return [item.name, item.description || root?.description].join(" ").toLowerCase().includes(search);
  });

  function choose(id: string): void {
    setQuery("");
    if (typeof location !== "undefined" && location.protocol !== "file:") {
      const next = libraryTabUrl(id, location.href);
      if (next !== location.href) history.replaceState(history.state, "", next);
    }
    onAction("preset-tab", id);
  }
  function chooseSource(id: string, next = "organizations"): void {
    try { sessionStorage.setItem(sourceKey, id); } catch { /* storage is optional */ }
    setChosen(id);
    choose(next);
  }
  return { source, groups, types, tab, label, items, query, setQuery, choose, chooseSource, preview, architecture: params.get("architecture") };
}

export function LibraryHeader({ library }: { library: LibraryBrowser }): React.JSX.Element {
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

function LibraryCategories({ library }: { library: LibraryBrowser }): React.JSX.Element | null {
  const { types, groups, tab, choose } = library;
  if (!types.length) return null;
  return (
    <nav className="library-types" aria-label="Library categories">
      <label className="library-type-picker">Object type
        <select aria-label="Library category" value={tab} onChange={(e) => choose(e.target.value)}>
          {types.map(([id, name]) => <option key={id} value={id}>{name} ({groups[id]?.length})</option>)}
        </select>
      </label>
      {types.map(([id, name, symbol]) => (
        <button key={id} type="button" aria-pressed={id === tab} onClick={() => choose(id)}>
          <Icon name={symbol} /><span>{name}</span><small>{groups[id]?.length}</small>
        </button>
      ))}
    </nav>
  );
}

interface PageProps { data: LibraryWorkspace; project: Society | null | undefined; ui: ViewState; onAction: LibraryAction }

function LibraryDestination({ data, project, ui, tab, onAction }: PageProps & { tab: string | undefined }): React.JSX.Element | null {
  if (!project && data.societies.length && tab)
    return (
      <div className="library-field">
        <span>Add to a project</span>
        <Dropdown
          label="Choose a project"
          value=""
          placeholder="Choose a project…"
          options={data.societies.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(id) => onAction("library-project", id)}
        />
      </div>
    );
  if (!project || !["agents", "organizations", "teams", "families", "skins"].includes(tab ?? "")) return null;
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

export function LibrarySidebar({ data, project, ui, libraries, library, onAction }: PageProps & { libraries: LibraryStore; library: LibraryBrowser }): React.JSX.Element {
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

interface ResultsProps {
  library: LibraryBrowser;
  project: Society | null | undefined;
  data: LibraryWorkspace;
  libraries: LibraryStore;
  // The world view the app hands in for skin previews.
  world: WorldSlot;
}

export function LibraryResults({ library, project, data, libraries, world }: ResultsProps): React.JSX.Element {
  const [entry, setEntry] = React.useState<LibraryItem | null>(null);
  const { items, tab = "", source, label } = library;
  function editor(profile: Person | null, item: LibraryItem | null): void {
    setEntry(null);
    // The form dialog renders synchronously, which React cannot do from inside an effect of this tree.
    queueMicrotask(() => editLibraryAgent({ data, libraries, profile, original: source === "personal" ? item : null,
      onSaved: () => library.chooseSource("personal", "agents") }));
  }
  function open(item: LibraryItem): void {
    if (tab === "skins") return openSkinPreview(item.id);
    const definition = item.definition || item.cached;
    const profile = definition && "agent" in definition ? definition.agent : undefined;
    if (item.kind === "agent" && profile) editor(profile, item);
    else setEntry(item);
  }
  const message = label ? "No matches. Try another search."
    : source === "personal" ? "Save an agent or group here to start your library." : "This library has no entries yet.";
  const help = categoryHelp[tab];
  return <>
    {help && <p className="category-help">{help}</p>}
    {(tab === "agents" || source === "personal") && <div className="library-results-actions">
      <button type="button" className="button outline" onClick={() => editor(null, null)}><Icon name="plus" />New agent</button>
    </div>}
    {items.length > 0 ? (
    <section className="library-grid" aria-label={label}>
      {items.map((item) => <LibraryCard key={item.id} item={item} tab={tab} project={project} personal={source === "personal"} onOpen={open} />)}
    </section>
    ) : <p className="library-empty" role="status">{message}</p>}
    {library.preview && <SkinWorldPreview key={library.preview.id} skin={library.preview} architecture={library.architecture} world={world} onClose={closeSkinPreview} />}
    {entry && <LibraryEntryDialog item={entry} tab={tab} data={source === "official" ? {} : data}
      libraries={libraries} onClose={() => setEntry(null)} onAgent={editor} />}
  </>;
}
