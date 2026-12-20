// The V33 Linked simulations sheet (Design-Board v33 buildbridge, buildbridgedone), opened from Add a system's Shared
// weather: this world sends its weather, one way, to another saved world that allows it. Setup chooses the receiver
// and the update speed; once active it shows the update sent last and next, read from the sender's real weather, and
// pauses or disconnects the link. News and two-way links stay listed with the reason this build has none.
import * as React from "react";
import { createPortal } from "react-dom";
import { cityEnvironment, type Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import type { LinkEvery, WorldLink } from "../../simulation/live/index.ts";
import {
  connectWeather, disconnectLink, getSessionStats, linkSchedule, linkWorlds, OPEN_LINKS_EVENT, setLinkState, subscribeSessionStats,
  useWorldLinks, type LinkSchedule,
} from "../shared/index.ts";
import { OPEN_ADD_SYSTEM_EVENT } from "./add-system-model.ts";
import { degrees, EVERY_LABEL, EVERY_SHORT, EVERY_WORD, linkMoment, windFrom } from "./link-sheet-model.ts";

const SPEEDS: readonly LinkEvery[] = [15, 60, 360];
// A world can receive weather when it plays a city with its weather on: teams and organizations have none.
const hasWeather = (world: Society): boolean => cityEnvironment(world) && world.liveSession?.weather !== false;

function useSchedule(source: Society, every: LinkEvery): LinkSchedule | null | undefined {
  const [schedule, setSchedule] = React.useState<LinkSchedule | null | undefined>(undefined);
  React.useEffect(() => {
    let open = true;
    setSchedule(undefined);
    void linkSchedule(source, every).then((value) => { if (open) setSchedule(value); }, () => { if (open) setSchedule(null); });
    return () => { open = false; };
  }, [source, every]);
  return schedule;
}

const useSenderTick = (project: Society): number =>
  React.useSyncExternalStore(subscribeSessionStats, () => getSessionStats(project).tick);

// The route as the board writes it. In setup the receiver is a choice among the other saved city worlds.
function Route({ from, every, to, choose }: { from: string; every: LinkEvery; to: string; choose?: { worlds: readonly Society[]; value: string; pick(id: string): void } }): React.JSX.Element {
  return <div className="v33-link-route" data-link-route>
    <span>{from}</span><i aria-hidden="true">→</i><span>Weather · {EVERY_SHORT[every]}</span><i aria-hidden="true">→</i>
    {choose && choose.worlds.length > 1
      ? <select aria-label="Send to" value={choose.value} onChange={(event) => choose.pick(event.target.value)}>
        {choose.worlds.map((world) => <option key={world.id} value={world.id}>{world.name}</option>)}
      </select>
      : <span>{to}</span>}
  </div>;
}

function Update({ project, every, target, schedule, label }: { project: Society; every: LinkEvery; target: string; schedule: LinkSchedule | null | undefined; label: "sample" | "sent" }): React.JSX.Element {
  const tick = useSenderTick(project);
  if (schedule === undefined) return <div className="v33-link-update" data-link-update="reading" aria-busy="true"><em>Reading {project.name} weather</em></div>;
  const moment = schedule && linkMoment(schedule.deliveries, schedule.start, tick);
  if (!moment) return <div className="v33-link-update" data-link-update="none"><em>No weather to send</em><small>{project.name} has no weather running.</small></div>;
  const { values } = moment.last, wind = windFrom(values), temperature = degrees(values);
  return <div className="v33-link-update" data-link-update={label} data-link-rule={moment.last.rule} data-source-tick={moment.last.sourceTick}>
    <div>
      <em>{label === "sample" ? "Sample update" : `Last sent · ${moment.lastAt}`}</em>
      <small>{label === "sample" ? `Reads weather · Does not edit ${target}` : `Reads ${project.name} weather · ${moment.nextAt ? `Next update ${moment.nextAt}` : `Link covers the first ${Math.round(schedule.deliveries.length * every / 1440) || 1} days`}`}</small>
      <b>{label === "sample" ? `${project.name} ${wind?.toLowerCase() ?? "calm"} wind → ${target}` : `${wind ?? "Calm"} wind sent to ${target}`}</b>
    </div>
    {temperature && <strong data-link-temperature>{temperature}</strong>}
  </div>;
}

function Segment<T extends string | number>({ label, options, value, pick, disabled }: { label: string; options: readonly { id: T; name: string; off?: string }[]; value: T; pick(id: T): void; disabled?: boolean }): React.JSX.Element {
  return <div className="v33-link-segment" role="group" aria-label={label}>
    {options.map((option) => <button key={option.id} type="button" aria-pressed={option.id === value} disabled={disabled || !!option.off}
      title={option.off} onClick={() => pick(option.id)}>{option.name}</button>)}
  </div>;
}

function Setup({ project, worlds }: { project: Society; worlds: readonly Society[] }): React.JSX.Element {
  const [target, setTarget] = React.useState(worlds[0]?.id ?? ""), [every, setEvery] = React.useState<LinkEvery>(60);
  const [problem, setProblem] = React.useState("");
  const schedule = useSchedule(project, every), receiver = worlds.find((world) => world.id === target);
  const activate = (): void => {
    const made = receiver && connectWeather(project.id, receiver.id, every);
    setProblem(typeof made === "string" ? made : made ? "" : "Choose a world to send weather to.");
  };
  return <>
    <Route from={project.name} every={every} to={receiver?.name ?? "No other world"} choose={{ worlds, value: target, pick: setTarget }} />
    {!worlds.length && <p className="v33-link-empty">Save another city world to link it. Links join saved city worlds with weather.</p>}
    <div className="v33-link-pair">
      <div className="v33-link-field"><small>What crosses over</small>
        <Segment label="What crosses over" options={[{ id: "weather", name: "Weather" }, { id: "news", name: "News", off: "This build has no newsroom model to send" }]} value="weather" pick={() => {}} /></div>
      <div className="v33-link-field"><small>Direction</small>
        <Segment label="Direction" options={[{ id: "one", name: "One-way" }, { id: "two", name: "Two-way", off: "Two-way weather would loop between the worlds" }]} value="one" pick={() => {}} /></div>
    </div>
    <div className="v33-link-field"><small>Update speed <span>Read from {project.name}</span></small>
      <Segment<LinkEvery> label="Update speed" options={SPEEDS.map((id) => ({ id, name: EVERY_LABEL[id] }))} value={every} pick={setEvery} /></div>
    <label className="v33-link-toggle"><span><b>Keep memories separate</b><small>Residents never share memories across cities</small></span>
      <input type="checkbox" role="switch" checked disabled readOnly title="Always separate: a link carries weather only" /></label>
    <label className="v33-link-toggle"><span><b>Separate city clocks</b><small>Each city runs on its own schedule</small></span>
      <input type="checkbox" role="switch" checked disabled readOnly title="Always separate: each world keeps its own clock" /></label>
    <Update project={project} every={every} target={receiver?.name ?? "the other world"} schedule={schedule} label="sample" />
    {problem && <p className="v33-link-problem" role="alert">{problem}</p>}
    <footer data-end><button type="button" className="v33-link-activate" disabled={!receiver || !schedule?.deliveries.length} onClick={activate}>Activate link <Icon name="check" /></button></footer>
  </>;
}

function Active({ project, link, target }: { project: Society; link: WorldLink; target: string }): React.JSX.Element {
  const schedule = useSchedule(project, link.every), paused = link.state === "paused";
  return <>
    <div className="v33-link-status" data-link-state={link.state}><Icon name={paused ? "clock" : "check"} />
      <span>{paused ? `Link paused · ${target} keeps its own weather` : `Link active · Sending ${EVERY_WORD[link.every]} weather to ${target}`}</span></div>
    <Route from={project.name} every={link.every} to={target} />
    <Update project={project} every={link.every} target={target} schedule={schedule} label="sent" />
    <div className="v33-link-row"><Icon name="check" /><span><b>One-way weather only</b><small>{target} cannot change anything in {project.name}</small></span></div>
    <div className="v33-link-row"><Icon name="check" /><span><b>Separate memories & clocks</b><small>Each city runs on its own schedule</small></span></div>
    <footer>
      <button type="button" className="v33-sys-primary" onClick={() => setLinkState(link.id, paused ? "active" : "paused")}>{paused ? "Resume link" : "Pause link"}</button>
      <button type="button" className="v33-sys-primary" onClick={() => disconnectLink(link.id)}>Disconnect</button>
    </footer>
  </>;
}

function Receiving({ project, link, source }: { project: Society; link: WorldLink; source: string }): React.JSX.Element {
  const paused = link.state === "paused";
  return <>
    <div className="v33-link-status" data-link-state={link.state}><Icon name={paused ? "clock" : "check"} />
      <span>{paused ? `Link paused · ${project.name} keeps its own weather` : `Receiving ${EVERY_WORD[link.every]} weather from ${source}`}</span></div>
    <Route from={source} every={link.every} to={project.name} />
    <div className="v33-link-row"><Icon name="check" /><span><b>Weather only</b><small>{project.name} cannot change anything in {source}. Each update shows in Events.</small></span></div>
    <div className="v33-link-row"><Icon name="check" /><span><b>Separate memories & clocks</b><small>Each city runs on its own schedule</small></span></div>
    <footer>
      <button type="button" className="v33-sys-primary" onClick={() => setLinkState(link.id, paused ? "active" : "paused")}>{paused ? "Resume link" : "Pause link"}</button>
      <button type="button" className="v33-sys-primary" onClick={() => disconnectLink(link.id)}>Disconnect</button>
    </footer>
  </>;
}

function LinkSheet({ project, close }: { project: Society; close(): void }): React.JSX.Element {
  const sentinel = React.useRef<HTMLSpanElement>(null);
  const [host, setHost] = React.useState<Element | null>(null);
  React.useLayoutEffect(() => setHost(sentinel.current?.closest(".map-panel") ?? null), []);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") { event.preventDefault(); close(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  const { links } = useWorldLinks(), worlds = linkWorlds();
  const name = (id: string): string => worlds.find((world) => world.id === id)?.name ?? "A removed world";
  const sending = links.find((link) => link.source === project.id), receiving = links.find((link) => link.target === project.id);
  const state = sending ? (sending.state === "paused" ? "Paused" : "Active") : receiving ? "Receiving" : "Setup";
  const panel = (
    <section className="v33-systems-panel v33-link-sheet" role="region" aria-label="Linked simulations" data-link-sheet={state.toLowerCase()}>
      <header>
        <button type="button" className="v33-sys-icon" aria-label="Back to Add a system"
          onClick={() => { close(); window.dispatchEvent(new Event(OPEN_ADD_SYSTEM_EVENT)); }}><Icon name="left" /></button>
        <div><strong>Linked simulations</strong><small>Linked worlds · {state}</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Linked simulations" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">
        {sending ? <Active project={project} link={sending} target={name(sending.target)} />
          : receiving ? <Receiving project={project} link={receiving} source={name(receiving.source)} />
          : <Setup project={project} worlds={worlds.filter((world) => world.id !== project.id && hasWeather(world))} />}
      </div>
    </section>
  );
  return <><span ref={sentinel} hidden />{host && createPortal(panel, host)}</>;
}

/** Mounts the sheet while it is open: Add a system's Shared weather opens it through one window event. */
export function LinkSheetHost({ project }: { project: Society }): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_LINKS_EVENT, show);
    return () => window.removeEventListener(OPEN_LINKS_EVENT, show);
  }, []);
  const close = React.useCallback(() => setOpen(false), []);
  return open ? <LinkSheet project={project} close={close} /> : null;
}
