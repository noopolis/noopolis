// The outline's rows: one per organization, group, agent, place or transport system. A row focuses its node on the
// canvas and opens the inspector through the page's data-action delegation; groups and agents rename in place and
// organizations offer removal.
import * as React from "react";
import type { OutlineItem, OutlineKind } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";

const icons: Readonly<Record<OutlineKind, IconName>> = {
  organization: "org", team: "team", household: "home", agent: "person", place: "park", transport: "bus",
};

// Which workspace action a row sends: agents are selected (and followed in the world), groups and a place's
// district are focused, transport opens the simulation settings.
function rowAction(item: OutlineItem): { action: string; id: string } {
  if (item.kind === "transport") return { action: "simulation-settings", id: "" };
  return { action: item.kind === "agent" ? "select" : "focus", id: item.focus };
}

export interface OutlineRowsProps {
  items: readonly OutlineItem[];
  selected: string | null | undefined;
  depth?: number;
  onRename(id: string, name: string): boolean;
  onRemove(item: OutlineItem): void;
}

function RenameField({ item, onDone }: { item: OutlineItem; onDone(name: string | null): void }): React.JSX.Element {
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { input.current?.select(); }, []);
  return <input ref={input} className="outline-rename" aria-label={"New name for " + item.name} defaultValue={item.name} maxLength={120}
    onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); onDone(event.currentTarget.value); }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onDone(null); }
    }}
    onBlur={(event) => onDone(event.currentTarget.value)} />;
}

function OutlineRow({ item, selected, depth, onRename, onRemove }: Omit<OutlineRowsProps, "items"> & { item: OutlineItem; depth: number }): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const [renaming, setRenaming] = React.useState(false);
  const { action, id } = rowAction(item), nested = item.children.length > 0;
  const renamable = item.kind !== "place" && item.kind !== "transport";
  const done = (name: string | null): void => {
    if (!renaming) return;
    if (name === null || name.trim() === item.name || onRename(item.id, name)) setRenaming(false);
  };
  return <li className="outline-item" data-outline-id={item.id} data-kind={item.kind}>
    <div className={"outline-row" + (selected === item.id ? " current" : "")} style={{ paddingLeft: 6 + depth * 14 }}>
      {nested ? <button type="button" className="outline-disclose" aria-expanded={open} aria-label={(open ? "Collapse " : "Expand ") + item.name}
        onClick={() => setOpen(!open)}><Icon name={open ? "down" : "right"} /></button> : <span className="outline-disclose" aria-hidden="true" />}
      {renaming ? <RenameField item={item} onDone={done} /> : (
        <button type="button" className="outline-name" data-action={action} data-id={id} aria-current={selected === item.id ? "true" : undefined}
          title={item.name + (item.detail ? ", " + item.detail : "")}>
          <Icon name={icons[item.kind]} />
          <span><strong>{item.name}</strong>{item.detail && <small>{item.detail}</small>}</span>
        </button>
      )}
      {renamable && !renaming && <button type="button" className="icon-btn outline-tool" aria-label={"Rename " + item.name} title="Rename"
        onClick={() => setRenaming(true)}><Icon name="edit" /></button>}
      {item.kind === "organization" && !renaming && <button type="button" className="icon-btn outline-tool danger" aria-label={"Remove " + item.name}
        title="Remove from the simulation" onClick={() => onRemove(item)}><Icon name="trash" /></button>}
    </div>
    {nested && open && <OutlineRows items={item.children} selected={selected} depth={depth + 1} onRename={onRename} onRemove={onRemove} />}
  </li>;
}

// Long lists (two hundred residents) show their first rows and a button for the rest.
const page = 40;

export function OutlineRows({ items, selected, depth = 0, onRename, onRemove }: OutlineRowsProps): React.JSX.Element {
  const [shown, setShown] = React.useState(page);
  return <ul className="outline-rows" role="list">
    {items.slice(0, shown).map((item) =>
      <OutlineRow key={item.id} item={item} selected={selected} depth={depth} onRename={onRename} onRemove={onRemove} />)}
    {items.length > shown && <li><button type="button" className="outline-more" onClick={() => setShown(shown + page * 5)}>
      Show {Math.min(page * 5, items.length - shown)} more</button></li>}
  </ul>;
}
