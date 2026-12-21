// The V33 Systems overview (Design-Board v33 systems, services, intervene): a panel at the top right of the world
// with a back chevron, the three role cards and, one level down, Services and Interventions. Every control reaches
// something this build has: Instruments opens the Measure library, the weather office opens the run's Weather
// settings, Edit street and Edit world press the world's own controls. Board entries with no source stay listed
// as unavailable, with the reason.
import * as React from "react";
import { createPortal } from "react-dom";
import { cameraRoleNames, type Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { SystemsArt, type SystemsArtKind } from "./SystemsArt.tsx";
import { CameraPages } from "./CameraPages.tsx";
import { InterventionPages, interventionTitles, useRunMinute } from "./InterventionPages.tsx";
import { INTERVENTION_PARENT, isInterventionPage, type IssueSeed } from "./intervention-model.ts";
import { CAMERA_PARENT, cameraTitles, watcherLabel, DESIGNER, isCameraPage, type CameraPage, type Watching } from "./camera-model.ts";
import { editProject, type ProjectChange } from "../shared/index.ts";
import { OPEN_BRIDGE_EVENT } from "./linked-worlds-model.ts";
import { OPEN_MEASURE_EVENT } from "./MeasureDock.tsx";
import { ForecastPanel, type ForecastPage } from "./ForecastPanel.tsx";
import { ForecastLog } from "./forecast-log.ts";
import { useForecastLog, useShownLog } from "./forecast-log-store.ts";
import { interventionCards, OPEN_SYSTEMS_EVENT, roleCards, serviceCards, type PanelCard, type SystemsPanelPage } from "./systems-panel-model.ts";

export interface SystemsPanelProps {
  project: Society;
  close(): void;
  /** The weather office's log of the run, kept while the panel is closed. */
  log?: ForecastLog;
}

const MAP = ".map-panel";
const EMPTY_LOG = new ForecastLog();
const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
const ART: Record<string, SystemsArtKind> = { instruments: "instruments", services: "services", interventions: "tv", station: "services", feeds: "services", access: "services", weather: "weather", news: "tv", broadcast: "tv", message: "message" };
const TITLES: Record<"overview" | "services" | "interventions", [string, string]> = {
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

export function SystemsPanel({ project, close, log }: SystemsPanelProps): React.JSX.Element | null {
  const [page, setPage] = React.useState<SystemsPanelPage>("overview");
  const [forecast, setForecast] = React.useState<ForecastPage | null>(null);
  // The issued report the newsroom handed to the forms; dropped once the designer leaves the forms.
  const [seed, setSeed] = React.useState<IssueSeed | undefined>(undefined);
  React.useEffect(() => { if (!isInterventionPage(page)) setSeed(undefined); }, [page]);
  const [cameraId, setCameraId] = React.useState<string | null>(null);
  const [watching, setWatchingNow] = React.useState<Watching>(DESIGNER);
  // The last resident watched, so the designer can edit duty and return to them in one press.
  const [lastResident, setLastResident] = React.useState<string | null>(null);
  const setWatching = (next: Watching): void => { if (next.kind === "resident" && next.personId) setLastResident(next.personId); setWatchingNow(next); };
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const edit = (change: ProjectChange): void => { editProject(change); redraw(); };
  const goCamera = (next: CameraPage, id?: string): void => { setCameraId(id ?? null); setPage(next); };
  const back = (): SystemsPanelPage => (isCameraPage(page) ? CAMERA_PARENT[page] : isInterventionPage(page) ? INTERVENTION_PARENT[page] : "overview");
  const now = useRunMinute(project.id);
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
      if (page === "overview") close(); else setPage(back());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [page, close]);

  const act = (id: string): void => {
    if (id === "services" || id === "interventions" || id === "broadcast" || id === "message") return setPage(id);
    if (id === "station" || id === "feeds" || id === "access") return goCamera(id);
    if ((id === "weather" || id === "news") && log) return setForecast(id);
    close();
    if (id === "instruments") window.dispatchEvent(new CustomEvent(OPEN_MEASURE_EVENT, { detail: { view: "library" } }));
    else if (id === "bridge") window.dispatchEvent(new Event(OPEN_BRIDGE_EVENT));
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
  const [title, subtitle] = isInterventionPage(page) ? interventionTitles(page, project, now)
    : isCameraPage(page) ? cameraTitles(page, project, cameraId, watcherLabel(project, watching, cameraRoleNames)) : TITLES[page];
  const services = serviceCards(project), interventions = interventionCards(street);
  const body = isInterventionPage(page) ? <InterventionPages project={project} page={page} go={setPage} edit={edit} seed={seed} />
    : isCameraPage(page) ? <CameraPages project={project} page={page} cameraId={cameraId} watching={watching} setWatching={setWatching} lastResident={lastResident} go={goCamera} edit={edit} />
    : page === "overview" ? <>{roleCards().map(card)}
      <button type="button" className="v33-sys-field" data-sys-field="bridge" onClick={() => act("bridge")}><small>Linked worlds</small><b>Linked simulations</b><Icon name="right" /></button></>
    : page === "services" ? <>{services.cards.map(card)}{services.facts.map(fact)}</>
    : <>{interventions.cards.map(card)}{interventions.actions.map((action) => (
      <button key={action.id} type="button" className="v33-sys-field" data-sys-field={action.id} disabled={!!action.unavailable} onClick={() => act(action.id)}>
        <small>{action.name}</small><b>{action.unavailable ?? action.detail}</b>{!action.unavailable && <Icon name="right" />}
      </button>))}</>;
  const panel = (
    <section className="v33-systems-panel" role="region" aria-label="Systems overview" data-sys-page={page}>
      <header>
        <button type="button" className="v33-sys-icon" aria-label={page === "overview" ? "Back to Measure" : page === "services" || page === "interventions" ? "Back to Systems overview" : "Back"}
          onClick={() => { if (page !== "overview") return setPage(back()); close(); window.dispatchEvent(new CustomEvent(OPEN_MEASURE_EVENT, { detail: { view: "readings" } })); }}><Icon name="left" /></button>
        <div><strong>{title}</strong><small>{subtitle}</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Systems overview" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">{body}</div>
    </section>
  );
  const shownLog = useShownLog(log ?? EMPTY_LOG, project.id);
  const shown = forecast && log
    ? <ForecastPanel project={project} log={shownLog} start={forecast} close={close} leave={(to, issue) => { setForecast(null); setSeed(issue); setPage(to); }} settings={() => { close(); void openWeather(); }} />
    : panel;
  return <><span ref={sentinel} hidden />{host && createPortal(shown, host)}</>;
}

/** Mounts the panel while it is open: the Measure panel's Systems pill opens it through one window event. */
export function SystemsHost({ project, inspectorOpen, selected, dismissNonce = 0 }: {
  project: Society;
  inspectorOpen?: boolean | undefined;
  selected?: string | undefined;
  dismissNonce?: number | undefined;
}): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  const { log } = useForecastLog(project.id);
  const prev = React.useRef({ inspectorOpen: !!inspectorOpen, selected, dismissNonce });
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_SYSTEMS_EVENT, show);
    return () => window.removeEventListener(OPEN_SYSTEMS_EVENT, show);
  }, []);
  React.useEffect(() => {
    const was = prev.current;
    prev.current = { inspectorOpen: !!inspectorOpen, selected, dismissNonce };
    if (!open) return;
    const inspectorActivated = !!inspectorOpen && (!was.inspectorOpen || was.selected !== selected);
    const dismissed = dismissNonce !== was.dismissNonce;
    if (inspectorActivated || dismissed) setOpen(false);
  }, [open, inspectorOpen, selected, dismissNonce]);
  return open ? <SystemsPanel project={project} close={() => setOpen(false)} log={log} /> : null;
}
