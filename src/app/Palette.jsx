import { AppLink } from "./AppLink.jsx";
import * as React from "react";
import { paletteSections } from "../palette.js";
import { destinations } from "../preset-panel.js";
import { projectRoot } from "../projects.js";
import { pageUrl } from "../routes.js";
import { societyPreview } from "../society-preview.js";
import { Action, Icon } from "./Controls.jsx";
import { SkinPreview, SkinPreviewLink } from "./WorldCover.jsx";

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
      {isSkin ? <SkinPreview id={item.id} decorative /> : item.society ? (
        <span className="diagram-slot" dangerouslySetInnerHTML={{ __html: societyPreview(item.society) }} />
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
  const [category, setCategory] = React.useState("All components");
  const parent = ui.presetParent ?? ui.focus;
  const [target, setTarget] = React.useState(
    !parent || parent === project.id ? projectRoot(project).id : parent,
  );
  const sections = React.useMemo(() => paletteSections(data, project, target), [data, project, target]);
  const matches = sections
    .filter(([name]) => category === "All components" || name === category)
    .map(([name, items]) => [name, items.filter((item) => item.match.includes(query.trim().toLowerCase()))])
    .filter(([, items]) => items.length);
  function navigate(event) {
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
        <select
          id="component-category"
          aria-label="Component category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option>All components</option>
          {sections.map(([name]) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div className="palette-results">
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
      <footer className="palette-footer">
        <label>
          <span data-palette-target>
            {category === "Visual skins" ? "Apply skin to" : "Add groups inside"}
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
