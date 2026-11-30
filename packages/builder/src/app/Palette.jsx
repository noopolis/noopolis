import { AppLink, SkinPreview, SkinPreviewLink } from "../workbench/shared/index.ts";
import * as React from "react";
import { paletteSections, paletteTabs } from "../editor/index.js";
import { destinations, skinExample } from "../simulation/catalog/index.ts";
import { projectRoot } from "../simulation/catalog/index.ts";
import { pageUrl } from "../workbench/shared/index.ts";
import { SocietyPreview } from "../workbench/shared/index.ts";
import { Action, Icon } from "../ui/components.ts";

function PaletteEntry({ item }) {
  const drag = item.drag
    ? { draggable: true, ["data-" + item.drag]: item.drag === "new" ? item.action : item.id }
    : {};
  const isSkin = item.action === "apply-skin";
  const button = (
    <button
      type="button"
      className="palette-entry"
      data-action={item.action}
      data-id={item.id}
      data-match={item.match}
      {...drag}
    >
      {isSkin ? <SkinPreview id={item.id} findExample={skinExample} decorative /> : item.society ? (
        <span className="diagram-slot"><SocietyPreview society={item.society} /></span>
      ) : (
        <i>
          <Icon name={item.symbol} />
        </i>
      )}
      <span>
        <strong>{item.name}</strong>
        <small>{item.detail}</small>
      </span>
      <Icon name={item.action === "remove-world-package" ? "minus" : "plus"} />
    </button>
  );
  return isSkin ? <div className="palette-skin-entry">{button}<SkinPreviewLink id={item.id} name={item.name} /></div> : button;
}

export function Palette({ data, project, ui }) {
  const [query, setQuery] = React.useState("");
  const [, refresh] = React.useReducer((n) => n + 1, 0);
  const parent = ui.presetParent ?? ui.focus;
  const [target, setTarget] = React.useState(
    !parent || parent === project.id ? projectRoot(project).id : parent,
  );
  const sections = React.useMemo(() => paletteSections(data, project, target), [data, project, target]);
  const needle = query.trim().toLowerCase();
  const found = sections.map(([name, items]) => [name, items.filter((item) => item.match.includes(needle))]);
  const tabs = paletteTabs
    .map((tab) => ({ ...tab, found: found.filter(([name]) => tab.sections.includes(name)) }))
    .filter((tab) => sections.some(([name]) => tab.sections.includes(name)));
  // The open tab lives on the shared UI state so other actions, such as picking a tool, can choose it.
  const hits = (t) => t.found.reduce((sum, [, items]) => sum + items.length, 0);
  const chosen = tabs.find((t) => t.id === ui.paletteTab) || tabs[0];
  // A search filters the open tab and shows each tab's match count. When the open
  // tab has none, the first tab that does takes its place.
  const tab = needle && chosen && !hits(chosen) ? tabs.find(hits) || chosen : chosen;
  const choose = (id) => { ui.paletteTab = id; refresh(); };
  // Tabs holding several kinds offer pills that narrow the list to one of them.
  const kinds = (tab?.found || []).filter(([, items]) => items.length);
  const kind = kinds.some(([name]) => name === ui.paletteSection?.[tab.id]) ? ui.paletteSection[tab.id] : null;
  const pick = (name) => { ui.paletteSection = { ...ui.paletteSection, [tab.id]: name }; refresh(); };
  const matches = kinds.filter(([name]) => !kind || name === kind);
  function navigate(event) {
    if (event.target.getAttribute("role") === "tab") {
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      const next = tabs.findIndex((t) => t.id === tab.id) + (event.key === "ArrowDown" ? 1 : -1);
      const chosen = tabs[(next + tabs.length) % tabs.length];
      choose(chosen.id);
      event.currentTarget.querySelector('[data-tab="' + chosen.id + '"]')?.focus();
      return;
    }
    if (event.target.tagName === "SELECT") return;
    const entries = [...event.currentTarget.querySelectorAll(".palette-entry")];
    if (!entries.length) return;
    if (event.key === "Enter" && event.target.id === "component-search") {
      event.preventDefault();
      entries[0].click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = entries.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1);
      entries[Math.max(0, Math.min(entries.length - 1, next))].focus();
    }
  }
  return (
    <aside className="inspector component-palette" aria-label="Component palette" onKeyDown={navigate}>
      <header className="inspect-bar">
        <div>
          <Icon name="plus" />
          <b>Add to canvas</b>
        </div>
        <Action action="shelf" label="Close palette" icon="x" only />
      </header>
      <div className="palette-filters">
        <label className="palette-search">
          <Icon name="search" />
          <input
            id="component-search"
            type="search"
            aria-label="Search components"
            placeholder="Search components…"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="palette-body">
        <nav className="palette-tabs" role="tablist" aria-label="Component types" aria-orientation="vertical">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" data-tab={t.id} aria-selected={t.id === tab.id}
              tabIndex={t.id === tab.id ? 0 : -1} aria-controls="palette-results" onClick={() => choose(t.id)}>
              <Icon name={t.icon} />
              <span>{t.name}</span>
              {needle && hits(t) > 0 && <small aria-label={hits(t) + " matches"}>{hits(t)}</small>}
            </button>
          ))}
        </nav>
      <div className="palette-results" id="palette-results" role="tabpanel" aria-label={tab?.name}>
        {kinds.length > 1 && (
          <div className="palette-kinds" role="group" aria-label={"Filter " + tab.name}>
            {[[null, "All"], ...kinds.map(([name]) => [name, name])].map(([name, label]) => (
              <button key={label} type="button" aria-pressed={kind === name} onClick={() => pick(name)}>{label}</button>
            ))}
          </div>
        )}
        {matches.map(([name, items]) => (
          <section key={name} data-section={name}>
            <h3>{name}</h3>
            {items.map((item) => (
              <PaletteEntry key={item.action + "/" + item.id} item={item} />
            ))}
          </section>
        ))}
        <p className="no-matches" hidden={matches.length > 0}>
          No matching components.
        </p>
      </div>
      </div>
      <footer className="palette-footer">
        <label>
          <span data-palette-target>
            {tab?.id === "skins" ? "Apply skin to" : "Add groups inside"}
          </span>
          <select
            id="preset-parent"
            value={target}
            onChange={(e) => {
              ui.presetParent = e.target.value;
              setTarget(e.target.value);
            }}
          >
            {destinations(project)
              .filter(([id]) => !project.rootGroupId || id !== project.id)
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
        <AppLink href={pageUrl("library")}>
          Browse Library <Icon name="arrow" />
        </AppLink>
      </footer>
    </aside>
  );
}
