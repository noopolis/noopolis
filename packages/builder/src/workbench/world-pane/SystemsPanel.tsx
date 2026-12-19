// The V33 Systems overview (Design-Board v33 systems, services, intervene): a panel at the top right of the world
// with a back chevron, the three role cards and, one level down, Services and Interventions. Every control reaches
// something this build has: Instruments opens the Measure library, the weather office opens the run's Weather
// settings, Edit street and Edit world press the world's own controls. Board entries with no source stay listed
// as unavailable, with the reason.
import * as React from "react";
import { createPortal } from "react-dom";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { SystemsArt, type SystemsArtKind } from "./SystemsArt.tsx";
import { OPEN_MEASURE_EVENT } from "./MeasureDock.tsx";
import { interventionCards, OPEN_SYSTEMS_EVENT, roleCards, serviceCards, type PanelCard, type SystemsPanelPage } from "./systems-panel-model.ts";

export interface SystemsPanelProps {
  project: Society;
  close(): void;
}

const MAP = ".map-panel";
const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
const ART: Record<string, SystemsArtKind> = { instruments: "instruments", services: "services", interventions: "tv", station: "services", weather: "weather", news: "tv", broadcast: "tv", message: "message" };
const TITLES: Record<SystemsPanelPage, [string, string]> = {
  overview: ["Systems overview", "Choose a tool · Three separate roles"],
  services: ["Organization services", "In-world services"],
  interventions: ["Interventions", "External · Changes the simulated world"],
};

async function press(selector: string): Promise<boolean> {
  const target = document.querySelector<HTMLElement>(`${MAP} ${selector}`);
  target?.click();
  await frame();
  return !!target;
}

/** Session activity on its Systems tab and Services page, where the run's Weather settings are. */
export async function openWeather(): Promise<void> {
  if (!document.querySelector(`${MAP} .live-panel[data-view="activity"]`)) await press(".live-clock");
  const tab = [...document.querySelectorAll<HTMLElement>(`${MAP} [role="tab"]`)].find((el) => el.textContent?.trim() === "Systems");
  tab?.click();
  await frame();
  await press('[data-role="services"]');
}

export function SystemsPanel({ project, close }: SystemsPanelProps): React.JSX.Element | null {
  const [page, setPage] = React.useState<SystemsPanelPage>("overview");
  const sentinel = React.useRef<HTMLSpanElement>(null);
  const [host, setHost] = React.useState<Element | null>(null);
  const [street, setStreet] = React.useState(false);
  React.useLayoutEffect(() => {
    const pane = sentinel.current?.closest(MAP) ?? null;
    setHost(pane);
    setStreet(!!pane?.querySelector(".city-intervene-toggle"));
  }, []);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (page === "overview") close(); else setPage("overview");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [page, close]);

  const act = (id: string): void => {
    if (id === "services" || id === "interventions") return setPage(id);
    close();
    if (id === "instruments") window.dispatchEvent(new CustomEvent(OPEN_MEASURE_EVENT, { detail: { view: "library" } }));
    else if (id === "weather") void openWeather();
    else if (id === "edit-street") void press(".city-intervene-toggle");
    else if (id === "edit-world") void press('[data-action="world-mode"][data-id="edit"]');
  };
  const card = (item: PanelCard): React.JSX.Element => (
    <button key={item.id} type="button" className="v33-sys-card" data-sys-card={item.id} disabled={!!item.unavailable} onClick={() => act(item.id)}>
      <SystemsArt kind={ART[item.id] ?? "services"} off={!!item.unavailable} />
      <span><b>{item.name}</b><small>{item.unavailable ?? item.detail}</small></span>
      {!item.unavailable && <Icon name="right" />}
    </button>
  );
  const fact = (item: PanelCard): React.JSX.Element => (
    <div key={item.id} className="v33-sys-field" data-sys-field={item.id}><small>{item.name}</small><b>{item.detail}</b></div>
  );
  const [title, subtitle] = TITLES[page];
  const services = serviceCards(project), interventions = interventionCards(street);
  const body = page === "overview" ? roleCards().map(card)
    : page === "services" ? <>{services.cards.map(card)}{services.facts.map(fact)}</>
    : <>{interventions.cards.map(card)}{interventions.actions.map((action) => (
      <button key={action.id} type="button" className="v33-sys-field" data-sys-field={action.id} disabled={!!action.unavailable} onClick={() => act(action.id)}>
        <small>{action.name}</small><b>{action.unavailable ?? action.detail}</b>{!action.unavailable && <Icon name="right" />}
      </button>))}</>;
  const panel = (
    <section className="v33-systems-panel" role="region" aria-label="Systems overview" data-sys-page={page}>
      <header>
        <button type="button" className="v33-sys-icon" aria-label={page === "overview" ? "Back to Measure" : "Back to Systems overview"}
          onClick={() => { if (page !== "overview") return setPage("overview"); close(); window.dispatchEvent(new CustomEvent(OPEN_MEASURE_EVENT, { detail: { view: "readings" } })); }}><Icon name="left" /></button>
        <div><strong>{title}</strong><small>{subtitle}</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Systems overview" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">{body}</div>
    </section>
  );
  return <><span ref={sentinel} hidden />{host && createPortal(panel, host)}</>;
}

/** Mounts the panel while it is open: the Measure panel's Systems pill opens it through one window event. */
export function SystemsHost({ project }: { project: Society }): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_SYSTEMS_EVENT, show);
    return () => window.removeEventListener(OPEN_SYSTEMS_EVENT, show);
  }, []);
  return open ? <SystemsPanel project={project} close={() => setOpen(false)} /> : null;
}
