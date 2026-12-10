// The Add panel beside the canvas: searchable tabs of nodes, Library presets, tools, packages and skins.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { destinations, projectRoot, skinExample, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { streetOnMap } from "../../worlds/contract/index.ts";
import { Action, DockCard, Dropdown, Icon, SkyArt } from "../../ui/components.ts";
import { AppLink, ModelPortrait, SkinPreview, SkinPreviewLink, WorldCover, pageUrl, type ViewState } from "../shared/index.ts";
import { paletteSections, paletteTabs, type PaletteEntry, type PaletteSection } from "./palette-sections.ts";

function EntryPicture({ item }: { item: PaletteEntry }): React.JSX.Element {
  const { art } = item;
  const icon = <Icon name={item.symbol} />;
  if (art.kind === "skin") return <SkinPreview id={art.skin ?? item.id} layout={art.layout} findExample={skinExample} decorative />;
  if (art.kind === "world") return <WorldCover project={art.society} kind={art.skin} label="" />;
  if (art.kind === "sky") return <SkyArt kind={art.sky} />;
  if (art.kind === "model") return <ModelPortrait art={art.model} fallback={icon} />;
  return icon;
}

function PaletteButton({ item, target }: { item: PaletteEntry; target?: string | undefined }): React.JSX.Element {
  const drag = item.drag ? { draggable: true } : {};
  const data = { "data-action": item.action, "data-id": item.id, "data-match": item.match, ...target ? { "data-target": target } : {},
    ...item.drag ? { ["data-" + item.drag]: item.drag === "new" ? item.action : item.id } : {} };
  const wide = item.art.kind === "skin" || item.art.kind === "world";
  const button = <DockCard className={"palette-entry" + (item.art.kind === "icon" ? " icon-art" : "")} {...drag} data={data}
    art={<EntryPicture item={item} />} wide={wide} title={item.name} detail={item.detail}
    mark={item.action === "remove-world-package" ? "minus" : "plus"} />;
  const art = item.art;
  return art.kind === "skin"
    ? <div className="palette-skin-entry">{button}<SkinPreviewLink id={art.skin ?? item.id} name={item.name} layout={art.layout} /></div> : button;
}

interface Tab { id: string; name: string; icon: (typeof paletteTabs)[number]["icon"]; sections: string[]; found: PaletteSection[] }

export interface PaletteProps { data: LibraryWorkspace; project: Society; ui: ViewState }

export function Palette({ data, project, ui }: PaletteProps): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);
  const parent = ui.presetParent ?? ui.focus;
  const [target, setTarget] = React.useState(!parent || parent === project.id ? projectRoot(project).id : parent);
  const sections = React.useMemo(() => paletteSections(data, project, target), [data, project, target]);
  const needle = query.trim().toLowerCase();
  const found = sections.map(([name, items]): PaletteSection => [name, items.filter((item) => item.match.includes(needle))]);
  const tabs: Tab[] = paletteTabs
    .map((tab) => ({ ...tab, found: found.filter(([name]) => tab.sections.includes(name)) }))
    .filter((tab) => sections.some(([name]) => tab.sections.includes(name)));
  // The open tab lives on the shared UI state so other actions, such as picking a tool, can choose it.
  const hits = (t: Tab): number => t.found.reduce((sum, [, items]) => sum + items.length, 0);
  const chosen = tabs.find((t) => t.id === ui.paletteTab) || tabs[0];
  // A search filters the open tab and shows each tab's match count. When the open
  // tab has none, the first tab that does takes its place.
  const tab = needle && chosen && !hits(chosen) ? tabs.find((t) => hits(t) > 0) || chosen : chosen;
  const choose = (id: string): void => { ui.paletteTab = id; refresh(); };
  // Tabs holding several kinds offer pills that narrow the list to one of them.
  const kinds = (tab?.found || []).filter(([, items]) => items.length);
  const narrowed = tab ? ui.paletteSection?.[tab.id] : undefined;
  const kind = kinds.some(([name]) => name === narrowed) ? narrowed ?? null : null;
  const pick = (name: string | null): void => {
    if (tab) ui.paletteSection = { ...ui.paletteSection, [tab.id]: name };
    refresh();
  };
  const matches = kinds.filter(([name]) => !kind || name === kind);
  function navigate(event: React.KeyboardEvent<HTMLElement>): void {
    const element = event.target instanceof HTMLElement ? event.target : null;
    if (element?.getAttribute("role") === "tab") {
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      const next = tabs.findIndex((t) => t.id === tab?.id) + (event.key === "ArrowDown" ? 1 : -1);
      const picked = tabs[(next + tabs.length) % tabs.length];
      if (!picked) return;
      choose(picked.id);
      event.currentTarget.querySelector<HTMLElement>('[data-tab="' + picked.id + '"]')?.focus();
      return;
    }
    const entries = [...event.currentTarget.querySelectorAll<HTMLElement>(".palette-entry")];
    if (!entries.length) return;
    if (event.key === "Enter" && element?.id === "component-search") {
      event.preventDefault();
      entries[0]?.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = (element ? entries.indexOf(element) : -1) + (event.key === "ArrowDown" ? 1 : -1);
      entries[Math.max(0, Math.min(entries.length - 1, next))]?.focus();
    }
  }
  // Where new groups go (or which group a world applies to): the canvas focus by default, changed from the chip.
  const places = destinations(project).filter(([id]) => !project.rootGroupId || id !== project.id)
    .map(([id, name]) => { const cut = name.lastIndexOf(" / "); return { value: id, label: cut < 0 ? name : name.slice(cut + 3), meta: cut < 0 ? undefined : name.slice(0, cut) }; });
  const retarget = (id: string): void => { ui.presetParent = id; setTarget(id); };
  // A world on a real city's map draws every district on that one map in one look, so its worlds apply to the whole city.
  const wholeCity = tab?.id === "skins" && streetOnMap(project);
  return (
    <aside className="inspector component-palette" aria-label="Component palette" onKeyDown={navigate}>
      <header className="inspect-bar palette-head">
        <div className="inspect-who">
          <span className="inspect-avatar inspect-avatar-glyph" aria-hidden="true"><Icon name="plus" /></span>
          <div className="inspect-titles">
            <h2 className="t-clip">Add to canvas</h2>
            <p className="t-clip">Click, or drag onto the canvas</p>
          </div>
        </div>
        <div className="inspect-actions">
          <AppLink href={pageUrl("library")} className="icon-btn" aria-label="Browse Library" title="Browse Library"><Icon name="library" /></AppLink>
          <Action action="shelf" label="Close palette" icon="x" only />
        </div>
      </header>
      <div className="palette-filters">
        <label className="palette-search">
          <Icon name="search" />
          <input
            id="component-search"
            type="search"
            aria-label="Search components"
            placeholder="Search"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="palette-target">
          <span data-palette-target>{tab?.id === "skins" ? "Apply to" : "Into"}</span>
          {wholeCity ? <b className="palette-target-fixed t-clip" title="Worlds apply to the whole city">{project.name}</b>
            : <Dropdown label={tab?.id === "skins" ? "Apply world to" : "Add groups inside"} value={target} options={places} onChange={retarget} />}
        </div>
      </div>
      <div className="palette-body">
        <nav className="palette-rail" role="tablist" aria-orientation="vertical" aria-label="Component types">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" data-tab={t.id} aria-selected={t.id === tab?.id} className={t.id === tab?.id ? "current" : ""}
              tabIndex={t.id === tab?.id ? 0 : -1} aria-controls="palette-results" onClick={() => choose(t.id)}>
              <Icon name={t.icon} />
              <span>{t.name}</span>
              {needle && hits(t) > 0 && <small aria-label={hits(t) + " matches"}>{hits(t)}</small>}
            </button>
          ))}
        </nav>
        <div className="palette-results" id="palette-results" role="tabpanel" aria-label={tab?.name}>
          {kinds.length > 1 && tab && (
            <div className="palette-kinds" role="group" aria-label={"Filter " + tab.name}>
              {[[null, "All"] as const, ...kinds.map(([name]) => [name, name] as const)].map(([name, label]) => (
                <button key={label} type="button" aria-pressed={kind === name} onClick={() => pick(name)}>{label}</button>
              ))}
            </div>
          )}
          {matches.map(([name, items]) => (
            <section key={name} data-section={name}>
              {matches.length > 1 && <h3 className="t-caption">{name}</h3>}
              {items.map((item) => (
                <PaletteButton key={item.action + "/" + item.id} item={item} target={wholeCity ? project.id : undefined} />
              ))}
            </section>
          ))}
          <p className="no-matches" hidden={matches.length > 0}>
            No matching components.
          </p>
        </div>
      </div>
    </aside>
  );
}
