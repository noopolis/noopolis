// The V33 Add a system sheet (Design-Board v33 addsystem), opened by Build's Systems: the systems this world can take,
// each card opening what this build really has (the run's Weather settings, the Measure library, the World builder's
// transit and population), Banking installed in place, and board systems with no model listed with the reason. The
// sheet starts build mode: the Building bar and the playback lock stay while a card's sheet is open (shared build-mode.ts).
import * as React from "react";
import { createPortal } from "react-dom";
import { fillWallets, installBanking, type Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { editProject, endBuilding, holdBuilding, OPEN_LINKS_EVENT, startBuilding, useBuildSurface } from "../shared/index.ts";
import { addSystemRows, OPEN_ADD_SYSTEM_EVENT, type SystemRow } from "./add-system-model.ts";
import { OPEN_MEASURE_EVENT } from "./measure-request.ts";
import { SystemsArt, type SystemsArtKind } from "./SystemsArt.tsx";
import { openWeather } from "./open-weather-panel.ts";
import { worldSupport } from "./build-support.ts";

const ART: Record<string, SystemsArtKind> = { weather: "weather", bulletin: "tv", visits: "instruments", linked: "weather", transit: "services" };
/** World builder sections the cards open through the app's own world-mode action. */
const BUILDER: Partial<Record<string, string>> = { transit: "transit", population: "population" };

/** Opens a card's sheet in place of this one, keeping build mode until it is open. Banking installs in place. */
function act(row: SystemRow, close: () => void): void {
  if (row.action === "banking") {
    editProject((project) => { installBanking(project); fillWallets(project.people); return "Banking installed: every adult now has a debit card and some cash."; });
    return;
  }
  const release = holdBuilding();
  close();
  if (row.action === "weather") { void openWeather().finally(release); return; }
  if (row.action === "measure") window.dispatchEvent(new CustomEvent(OPEN_MEASURE_EVENT, { detail: { view: "library" } }));
  else if (row.action === "linked") window.dispatchEvent(new Event(OPEN_LINKS_EVENT));
  // The World builder and the Add panel are editors of their own; build mode ends when they take over.
  requestAnimationFrame(() => requestAnimationFrame(release));
}

function AddSystemSheet({ project, close }: { project: Society; close(): void }): React.JSX.Element {
  const sentinel = React.useRef<HTMLSpanElement>(null);
  const [host, setHost] = React.useState<Element | null>(null);
  React.useLayoutEffect(() => setHost(sentinel.current?.closest(".map-panel") ?? null), []);
  useBuildSurface(true, close);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") { event.preventDefault(); endBuilding(); close(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  // Street worlds have a World builder; other worlds set their population in the Simulation settings.
  const street = worldSupport(project);
  const { cards, packages } = addSystemRows(project, street.transit);
  const builder = (row: SystemRow) => !BUILDER[row.id] ? {}
    : street.transit || street.houses ? { "data-action": "world-mode", "data-id": "edit", "data-tab": BUILDER[row.id] }
    : { "data-action": "shelf", "data-tab": "simulation" };
  const done = (row: SystemRow): boolean => row.id === "banking" && row.detail.endsWith("Active");
  const panel = (
    <section className="v33-systems-panel v33-add-system" role="region" aria-label="Add a system">
      <header>
        <button type="button" className="v33-sys-icon" aria-label="Back to Build"
          onClick={() => { endBuilding(); close(); requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-v33-tool="build"]')?.click()); }}><Icon name="left" /></button>
        <div><strong>Add a system</strong><small>{project.name} · City systems</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Add a system" onClick={() => { endBuilding(); close(); }}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">
        {cards.map((row) => (
          <button key={row.id} type="button" className="v33-sys-card" data-sys-card={row.id} disabled={!!row.unavailable} {...builder(row)} onClick={() => act(row, close)}>
            <SystemsArt kind={ART[row.id] ?? "services"} off={!!row.unavailable} />
            <span><em>{row.kind}</em><b>{row.name}</b><small>{row.unavailable ?? row.detail}</small></span>
            {!row.unavailable && <Icon name="right" />}
          </button>
        ))}
        <div className="v33-add-system-packages">
          {packages.map((row) => done(row)
            ? <div key={row.id} className="v33-sys-field" data-sys-field={row.id}><small>{row.name}</small><b>{row.detail}</b></div>
            : <button key={row.id} type="button" className="v33-sys-field" data-sys-field={row.id} {...builder(row)} onClick={() => act(row, close)}>
              <small>{row.name}</small><b>{row.detail}</b>
            </button>)}
        </div>
      </div>
    </section>
  );
  return <><span ref={sentinel} hidden />{host && createPortal(panel, host)}</>;
}

/** Mounts the sheet while it is open: Build's Systems opens it through one window event. */
export function AddSystemHost({ project }: { project: Society }): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const show = (): void => { startBuilding("systems"); setOpen(true); };
    window.addEventListener(OPEN_ADD_SYSTEM_EVENT, show);
    return () => window.removeEventListener(OPEN_ADD_SYSTEM_EVENT, show);
  }, []);
  const close = React.useCallback(() => setOpen(false), []);
  return open ? <AddSystemSheet project={project} close={close} /> : null;
}
