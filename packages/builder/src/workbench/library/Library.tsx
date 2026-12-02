// The Library page: its heading with search (Cmd+K), the sidebar of sources and categories,
// cross-category search matches, structured empty states, and standardized item cards & modals.
import * as React from "react";
import { useSearch } from "wouter/use-browser-location";
import type { Person, SkinDefinition, Society } from "@noopolis/model";
import { categories, categoryHelp, destinations, libraryGroups, type LibraryCategory, type LibraryItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Icon } from "../../ui/components.ts";
import { skins } from "../../worlds/contract/index.ts";
import { closeSkinPreview, libraryTabForUrl, libraryTabUrl, openSkinPreview, type ViewState, type WorldSlot } from "../shared/index.ts";
import { LibraryCard } from "./LibraryCard.tsx";
import { LibraryEntryDialog } from "./LibraryEntryDialog.tsx";
import { editLibraryAgent } from "./LibraryAgentForm.tsx";
import type { LibraryStore } from "./library-store.ts";
import { LibrarySources } from "./LibrarySources.tsx";
import { SkinWorldPreview } from "./SkinWorldPreview.tsx";

const sourceKey = "noopolis.library.source.v1";

export type LibraryAction = (name: string, id?: string) => unknown;

export interface CrossMatch {
  id: string;
  label: string;
  count: number;
}

export interface LibraryBrowser {
  source: string;
  groups: Record<string, LibraryItem[]>;
  types: LibraryCategory[];
  tab: string | undefined;
  label: string | undefined;
  items: LibraryItem[];
  otherMatches: CrossMatch[];
  query: string;
  setQuery: (query: string) => void;
  choose: (id: string, keepQuery?: boolean) => void;
  chooseSource: (id: string, category?: string) => void;
  preview: SkinDefinition | undefined;
  architecture: string | null;
}

function matchesSearch(item: LibraryItem, search: string): boolean {
  if (!search) return true;
  const root = item.teams?.find((t) => t.id === item.root);
  const endpoint = item.server?.url || item.server?.command || "";
  const tools = item.server?.tools?.join(" ") || "";
  return [item.name, item.description || root?.description, endpoint, tools].join(" ").toLowerCase().includes(search);
}

export function useLibraryBrowser(data: LibraryWorkspace, ui: ViewState, onAction: LibraryAction): LibraryBrowser | null {
  const params = new URLSearchParams(useSearch());
  const preview = skins.get(params.get("skin") ?? "");
  const [initialTab] = React.useState(() => {
    if (preview) return "skins";
    try { return libraryTabForUrl(new URL(location.href)) || "societies"; } catch { return "societies"; }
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
  const items = (groups[tab ?? ""] || []).filter((item) => matchesSearch(item, search));
  const otherMatches: CrossMatch[] = search
    ? types
      .filter(([id]) => id !== tab)
      .map(([id, name]) => ({ id, label: name, count: (groups[id] || []).filter((item) => matchesSearch(item, search)).length }))
      .filter((m) => m.count > 0)
    : [];

  function choose(id: string, keepQuery = false): void {
    if (!keepQuery) setQuery("");
    if (typeof location !== "undefined" && location.protocol !== "file:") {
      const next = libraryTabUrl(id, location.href);
      if (next !== location.href) history.replaceState(history.state, "", next);
    }
    onAction("preset-tab", id);
  }
  function chooseSource(id: string, next = "societies"): void {
    try { sessionStorage.setItem(sourceKey, id); } catch { /* storage is optional */ }
    setChosen(id);
    choose(next);
  }
  return { source, groups, types, tab, label, items, otherMatches, query, setQuery, choose, chooseSource, preview, architecture: params.get("architecture") };
}

export function LibraryHeader({ library }: { library: LibraryBrowser }): React.JSX.Element {
  const { label, query, setQuery } = library;
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const searchLabel = label ? (label.startsWith("MCP") ? label : label.toLowerCase()) : "";
  return (
    <div className="library-heading">
      <h1>Library</h1>
      <label className="project-search library-search">
        <Icon name="search" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          disabled={!label}
          aria-label={searchLabel ? "Search " + searchLabel : "Search library"}
          placeholder={searchLabel ? "Search " + searchLabel + "…" : "Search library…"}
          onChange={(e) => setQuery(e.target.value)}
        />
        <kbd className="search-kbd" aria-hidden="true">⌘K</kbd>
      </label>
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

function LibraryDestination({ project, ui, tab }: Pick<PageProps, "project" | "ui"> & { tab: string | undefined }): React.JSX.Element | null {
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
      onCreateAgent={() => editLibraryAgent({ data, libraries, profile: null, original: null, onSaved: () => library.chooseSource("personal", "agents") })}
    >
      <LibraryCategories library={library} />
      <LibraryDestination project={project} ui={ui} tab={library.tab} />
    </LibrarySources>
  );
}

interface ResultsProps {
  library: LibraryBrowser;
  project: Society | null | undefined;
  data: LibraryWorkspace;
  libraries: LibraryStore;
  world: WorldSlot;
  onAction: LibraryAction;
}

export function LibraryResults({ library, project, data, libraries, world, onAction }: ResultsProps): React.JSX.Element {
  const [entry, setEntry] = React.useState<LibraryItem | null>(null);
  const { items, otherMatches, tab = "", source, label, query, setQuery, choose, chooseSource } = library;

  function editor(profile: Person | null, item: LibraryItem | null): void {
    setEntry(null);
    queueMicrotask(() => editLibraryAgent({ data, libraries, profile, original: source === "personal" ? item : null,
      onSaved: () => library.chooseSource("personal", "agents") }));
  }

  function open(item: LibraryItem): void {
    if (tab === "skins") return openSkinPreview(item.id);
    setEntry(item);
  }

  const help = categoryHelp[tab];
  const emptyPersonal = !label && source === "personal";
  return <>
    {label && (
      <header className="library-page-head">
        <h2>{label}</h2>
        {help && <p className="category-help">{help}</p>}
      </header>
    )}
    {otherMatches.length > 0 && (
      <div className="library-cross-matches" role="status">
        <span>Also matches in:</span>
        {otherMatches.map((m) => (
          <button key={m.id} type="button" className="cross-match-chip" onClick={() => choose(m.id, true)}>
            {m.label} <small>{m.count}</small>
          </button>
        ))}
      </div>
    )}
    {items.length > 0 ? (
      <section className="library-grid" aria-label={label}>
        {items.map((item) => <LibraryCard key={item.id} item={item} tab={tab} project={project} personal={source === "personal"} onOpen={open} />)}
      </section>
    ) : emptyPersonal ? (
      <section className="library-empty-state" role="status">
        <div className="empty-state-icon"><Icon name="star" /></div>
        <h2>Your library is empty</h2>
        <p>Save custom agents, teams, voice presets, or toolsets here to reuse across projects. Customizing any built-in item automatically saves a copy in My library.</p>
        <div className="empty-state-actions">
          <button type="button" className="button ink" onClick={() => editor(null, null)}><Icon name="plus" />New agent</button>
          <button type="button" className="button outline" onClick={() => chooseSource("official", "societies")}>
            <Icon name="library" />Browse Noopolis library
          </button>
        </div>
      </section>
    ) : query ? (
      <section className="library-empty-state" role="status">
        <div className="empty-state-icon"><Icon name="search" /></div>
        <h2>No matches in {label}</h2>
        <p>No items matched “{query}” in this category.{otherMatches.length > 0 ? " Try one of the matching categories above." : ""}</p>
        <div className="empty-state-actions">
          <button type="button" className="button outline" onClick={() => setQuery("")}>Clear search</button>
        </div>
      </section>
    ) : (
      <p className="library-empty" role="status">This library has no entries yet.</p>
    )}
    {library.preview && <SkinWorldPreview key={library.preview.id} skin={library.preview} architecture={library.architecture} world={world} onClose={closeSkinPreview} />}
    {entry && <LibraryEntryDialog item={entry} tab={tab} data={source === "official" ? {} : data} personal={source === "personal"}
      libraries={libraries} onClose={() => setEntry(null)} onAgent={editor} onAction={onAction} />}
  </>;
}
