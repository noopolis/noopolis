// The V33 Team graph side sheet (board graphnode, graphplace, graphcity and the place sheets): the node's name and
// summary, a picture, its ties as rows and Show in world. A row with a chevron opens that node's sheet. Show in world
// selects the node through the app's select action, then opens the World view on it with the view picker.
import * as React from "react";
import type { IconName } from "@noopolis/ui";
import { CanvasIcon } from "@noopolis/ui/react";
import type { RowIcon, TeamSheet as Sheet } from "./team-sheet.ts";

export interface TeamSheetProps {
  sheet: Sheet;
  onOpen(id: string): void;
  onClose(): void;
}

const ICONS: Record<RowIcon, IconName> = { home: "home", person: "person", globe: "globe", bank: "bank", org: "org", desk: "desk" };

// The view picker's World button: the same control a person presses, so the app's view action runs as usual.
function showWorld(): void {
  document.querySelector<HTMLButtonElement>('[data-action="view"][data-id="3d"]')?.click();
}

export function TeamSheet({ sheet, onOpen, onClose }: TeamSheetProps): React.JSX.Element {
  const close = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => { close.current?.focus({ preventScroll: true }); }, [sheet.id]);
  return <aside className="v33g-sheet" aria-label={sheet.title} data-sheet-kind={sheet.kind}
    onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <header>
      <div><h2>{sheet.title}</h2><p>{sheet.subtitle}</p></div>
      <button ref={close} type="button" className="v33g-sheet-close" aria-label={"Close " + sheet.title} title="Close" onClick={onClose}>
        <CanvasIcon name="x" /></button>
    </header>
    <span className="v33g-sheet-art" data-art={sheet.art} />
    <ul>{sheet.rows.map((row) => {
      const body = <><CanvasIcon name={ICONS[row.icon]} /><span><b>{row.title}</b><small>{row.detail}</small></span></>;
      return <li key={row.key}>{row.open
        ? <button type="button" className="v33g-sheet-row" aria-label={"Open " + row.title + ", " + row.detail} onClick={() => onOpen(row.open ?? row.key)}>
          {body}<CanvasIcon name="right" /></button>
        : <div className="v33g-sheet-row">{body}</div>}</li>;
    })}</ul>
    <footer>
      <button type="button" className="v33g-sheet-world" data-action="select" data-id={sheet.id}
        aria-label={"Show " + sheet.title + " in world"} onClick={() => setTimeout(showWorld)}>
        <CanvasIcon name="target" />Show in world</button>
    </footer>
  </aside>;
}
