// The V33 Linked simulations sheet (Design-Board v33 buildbridge, buildbridgedone), opened from Add a system's Shared
// weather: this world sends its weather, one way, to another saved world that allows it. Setup chooses the receiver
// and the update speed; once active it shows the update sent last and next, read from the sender's real weather, and
// pauses or disconnects the link. News and two-way links stay listed with the reason this build has none.
import * as React from "react";
import { createPortal } from "react-dom";
import { cityEnvironment, type Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { linkAllowed, type LinkEvery, type LinkReceipt, type WorldLink } from "../../simulation/live/index.ts";
import {
  acceptLink, connectWeather, disconnectLink, formatSimClock, getSessionStats, linkSchedule, linkWorlds, OPEN_LINKS_EVENT, setLinkState, stopReceiving,
  subscribeSessionStats, useBuildSurface, usePublishReceipts, useWorldLinks, type LinkSchedule,
} from "../shared/index.ts";
import { OPEN_ADD_SYSTEM_EVENT } from "./add-system-model.ts";
import type { WorldLinkMarks } from "../../worlds/contract/index.ts";
import { linkWhere, useLinkMarks } from "./link-map.ts";
import { degrees, EVERY_LABEL, EVERY_SHORT, EVERY_WORD, linkMoment, windFrom } from "./link-sheet-model.ts";

const SPEEDS: readonly LinkEvery[] = [15, 60, 360];
// A world can receive weather when it plays a city with its weather on: teams and organizations have none.
const hasWeather = (world: Society): boolean => cityEnvironment(world) && world.liveSession?.weather !== false;

function useSchedule(source: Society | undefined, every: LinkEvery): LinkSchedule | null | undefined {
  const [schedule, setSchedule] = React.useState<LinkSchedule | null | undefined>(undefined);
  React.useEffect(() => {
    let open = true;
    setSchedule(undefined);
    if (!source) { setSchedule(null); return; }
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

// The sender's weather as it reads now on its own clock: a sample of what a link would carry, not a receipt.
function Sample({ project, target, schedule }: { project: Society; target: string; schedule: LinkSchedule | null | undefined }): React.JSX.Element {
  const tick = useSenderTick(project);
  if (schedule === undefined) return <div className="v33-link-update" data-link-update="reading" aria-busy="true"><em>Reading {project.name} weather</em></div>;
  const moment = schedule && linkMoment(schedule.deliveries, schedule.start, tick);
  if (!moment) return <div className="v33-link-update" data-link-update="none"><em>No weather to send</em><small>{project.name} has no weather running.</small></div>;
  const { values } = moment.last, wind = windFrom(values), temperature = degrees(values);
  return <div className="v33-link-update" data-link-update="sample">
    <div>
      <em>Sample update</em>
      <small>Reads weather · Does not edit {target}</small>
      <b>{project.name} {wind?.toLowerCase() ?? "calm"} wind → {target}</b>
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
    <Sample project={project} target={receiver?.name ?? "the other world"} schedule={schedule} />
    {problem && <p className="v33-link-problem" role="alert">{problem}</p>}
    <footer data-end><button type="button" className="v33-link-activate" disabled={!receiver || !schedule?.deliveries.length} onClick={activate}>Activate link <Icon name="check" /></button></footer>
  </>;
}

// The update the receiver applied last and the next one due, read from what the receiver published. The link computes
// the sender's weather from its weather schedule on the receiver's clock: the sender's live run plays apart and may
// stand paused, so the sender's own clock time is said apart from the reading's.
function Applied({ sender, link, receiver, schedule, receipt, here }: { sender: Society | undefined; link: WorldLink; receiver: string;
  schedule: LinkSchedule | null | undefined; receipt: LinkReceipt | undefined; here: "sender" | "receiver" }): React.JSX.Element {
  const live = React.useSyncExternalStore(subscribeSessionStats, () => (sender ? getSessionStats(sender).simTime : "--:--"));
  const name = sender?.name ?? "The sender";
  if (schedule === undefined) return <div className="v33-link-update" data-link-update="reading" aria-busy="true"><em>Reading {name} weather schedule</em></div>;
  const index = receipt && schedule ? schedule.deliveries.findIndex((delivery) => delivery.sourceTick === receipt.sourceTick) : -1;
  const last = schedule?.deliveries[index], next = schedule?.deliveries[index + 1];
  if (!schedule || !receipt || !last) {
    return <div className="v33-link-update" data-link-update="waiting"><div><em>No update applied yet</em>
      <small>{receiver} applies the first one on its own clock once it plays with the link allowed</small></div></div>;
  }
  const wind = windFrom(last.values), temperature = degrees(last.values), at = (minute: number): string => formatSimClock(schedule.start + minute);
  return <div className="v33-link-update" data-link-update="applied" data-link-rule={receipt.rule} data-source-tick={receipt.sourceTick}>
    <div>
      <em data-link-applied>Applied in {receiver} · {formatSimClock(receipt.appliedAt)} {receiver} time</em>
      <small data-link-computed>Computed {name} weather for {at(last.minute)} · {next ? `Next computed for ${at(next.minute)}` : `Schedule covers the first ${Math.round(schedule.deliveries.length * link.every / 1440) || 1} days`}</small>
      <b>{wind ?? "Calm"} wind · {here === "sender" ? `${name} live clock ${live}, not read by the link` : `From ${name} weather schedule, not its live run`}</b>
    </div>
    {temperature && <strong data-link-temperature>{temperature}</strong>}
  </div>;
}

function Active({ project, link, target, where, allowed, receipt }: { project: Society; link: WorldLink; target: string; where?: string | undefined; allowed: boolean;
  receipt: LinkReceipt | undefined }): React.JSX.Element {
  const schedule = useSchedule(project, link.every), paused = link.state === "paused";
  return <>
    <div className="v33-link-status" data-link-state={allowed ? link.state : "waiting"}><Icon name={paused || !allowed ? "clock" : "check"} />
      <span>{paused ? `Link paused · ${target} keeps its own weather` : allowed ? `Link active · Sending ${EVERY_WORD[link.every]} weather to ${target}`
        : `Waiting for ${target} to accept · No weather crosses yet`}</span></div>
    <Route from={project.name} every={link.every} to={where ? `${target} · ${where}` : target} />
    <Applied sender={project} link={link} receiver={target} schedule={schedule} receipt={allowed ? receipt : undefined} here="sender" />
    <div className="v33-link-row"><Icon name="check" /><span><b>One-way weather only</b><small>{target} cannot change anything in {project.name}</small></span></div>
    <div className="v33-link-row"><Icon name="check" /><span><b>{target} decides</b><small>Only {target} can allow or stop receiving</small></span></div>
    <footer>
      <button type="button" className="v33-sys-primary" onClick={() => setLinkState(link.id, paused ? "active" : "paused")}>{paused ? "Resume link" : "Pause link"}</button>
      <button type="button" className="v33-sys-primary" onClick={() => disconnectLink(link.id)}>Disconnect</button>
    </footer>
  </>;
}

function Receiving({ project, link, source, sender, where, allowed, receipt }: { project: Society; link: WorldLink; source: string; sender: Society | undefined;
  where?: string | undefined; allowed: boolean; receipt: LinkReceipt | undefined }): React.JSX.Element {
  const paused = link.state === "paused", schedule = useSchedule(allowed ? sender : undefined, link.every);
  if (!allowed) {
    return <>
      <div className="v33-link-status" data-link-state="request"><Icon name="clock" />
        <span>{source} asks to send {EVERY_WORD[link.every]} weather · Nothing crosses until you accept</span></div>
      <Route from={where ? `${source} · ${where}` : source} every={link.every} to={project.name} />
      <div className="v33-link-row"><Icon name="check" /><span><b>Weather only</b><small>Accepting lets {source} weather replace {project.name} weather from its next update</small></span></div>
      <div className="v33-link-row"><Icon name="check" /><span><b>Separate memories & clocks</b><small>Each city runs on its own schedule</small></span></div>
      <footer>
        <button type="button" className="v33-link-activate" onClick={() => acceptLink(link.id)}>Accept weather <Icon name="check" /></button>
        <button type="button" className="v33-sys-primary" onClick={() => disconnectLink(link.id)}>Decline</button>
      </footer>
    </>;
  }
  return <>
    <div className="v33-link-status" data-link-state={link.state}><Icon name={paused ? "clock" : "check"} />
      <span>{paused ? `Link paused by ${source} · ${project.name} keeps its own weather` : `Receiving ${EVERY_WORD[link.every]} weather from ${source}`}</span></div>
    <Route from={where ? `${source} · ${where}` : source} every={link.every} to={project.name} />
    <Applied sender={sender} link={link} receiver={project.name} schedule={schedule} receipt={receipt} here="receiver" />
    <div className="v33-link-row"><Icon name="check" /><span><b>Weather only</b><small>{project.name} cannot change anything in {source}. Each update shows in Events.</small></span></div>
    <div className="v33-link-row"><Icon name="check" /><span><b>Separate memories & clocks</b><small>Each city runs on its own schedule</small></span></div>
    <footer>
      <button type="button" className="v33-sys-primary" onClick={() => stopReceiving(link.id)}>Stop receiving</button>
      <button type="button" className="v33-sys-primary" onClick={() => disconnectLink(link.id)}>Disconnect</button>
    </footer>
  </>;
}

function LinkSheet({ project, close }: { project: Society; close(): void }): React.JSX.Element {
  const sentinel = React.useRef<HTMLSpanElement>(null);
  const [host, setHost] = React.useState<Element | null>(null);
  React.useLayoutEffect(() => setHost(sentinel.current?.closest(".map-panel") ?? null), []);
  const under = useToolsBottom(host), sheet = React.useRef<HTMLElement>(null);
  useYieldFocus(sheet, host);
  // A sheet of build mode when Add a system opened it: Done closes it, and closing it ends the mode.
  useBuildSurface(true, close);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape") { event.preventDefault(); close(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  const state = useWorldLinks(), { links } = state, worlds = linkWorlds();
  const name = (id: string): string => worlds.find((world) => world.id === id)?.name ?? "A removed world";
  const sending = links.find((link) => link.source === project.id), receiving = links.find((link) => link.target === project.id);
  // Only the receiver's own grant lets weather cross: until then the sender waits and the receiver is asked.
  const allowed = !!(sending ?? receiving) && linkAllowed(state, (sending ?? receiving)!);
  const view = sending ? (sending.state === "paused" ? "Paused" : allowed ? "Active" : "Waiting")
    : receiving ? (!allowed ? "Request" : receiving.state === "paused" ? "Paused" : "Receiving") : "Setup";
  // How far and which way the other world's city lies from this one (the board's distance chip).
  const where = linkWhere(project, sending?.target ?? receiving?.source);
  const panel = (
    <section className="v33-systems-panel v33-link-sheet" role="region" aria-label="Linked simulations" data-link-sheet={view.toLowerCase()} style={under} ref={sheet}>
      <header>
        <button type="button" className="v33-sys-icon" aria-label="Back to Add a system"
          onClick={() => { close(); window.dispatchEvent(new Event(OPEN_ADD_SYSTEM_EVENT)); }}><Icon name="left" /></button>
        <div><strong>Linked simulations</strong><small>Linked worlds · {view}</small></div>
        <button type="button" className="v33-sys-icon" aria-label="Close Linked simulations" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="v33-sys-body">
        {sending ? <Active project={project} link={sending} target={name(sending.target)} where={where} allowed={allowed} receipt={state.received[sending.id]} />
          : receiving ? <Receiving project={project} link={receiving} source={name(receiving.source)}
            sender={worlds.find((world) => world.id === receiving.source)} where={where} allowed={allowed} receipt={state.received[receiving.id]} />
          : <Setup project={project} worlds={worlds.filter((world) => world.id !== project.id && hasWeather(world))} />}
      </div>
    </section>
  );
  return <><span ref={sentinel} hidden />{host && createPortal(panel, host)}</>;
}

/** How far down `host` the tools row (Find, Build and Measure, or the Building bar, which may wrap) ends, for a pane too
 *  narrow to hold the sheet beside it (v33-links.css). */
function useToolsBottom(host: Element | null): React.CSSProperties | undefined {
  const [bottom, setBottom] = React.useState<number>();
  React.useLayoutEffect(() => {
    const tools = host?.querySelector(".v33-tools-host");
    if (!host || !tools) return;
    const measure = (): void => setBottom(Math.round(tools.getBoundingClientRect().bottom - host.getBoundingClientRect().top));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tools);
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);
  return bottom === undefined ? undefined : { "--link-tools-bottom": bottom + "px" } as React.CSSProperties;
}

/** While a narrow pane's tool takes the sheet's place (v33-links.css), the sheet waits hidden. When the tool closes
 *  and the sheet held focus last before the tools, focus comes back to the control it left, or the sheet's first control
 *  if that one is gone. Focus someone moved to another control stays there. */
function useYieldFocus(sheet: React.RefObject<HTMLElement | null>, host: Element | null): void {
  React.useEffect(() => {
    const el = sheet.current, tools = host?.querySelector(".v33-tools-host");
    if (!el || !tools) return;
    // Which held focus last: the sheet, or a control outside it and the tools.
    let last: HTMLElement | null = null, sheetLast = false, held: HTMLElement | null = null;
    const onFocus = (event: FocusEvent): void => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;
      if (el.contains(target)) { last = target; sheetLast = true; } else if (!target.closest(".v33-tools-host")) sheetLast = false;
    };
    const hidden = (): boolean => getComputedStyle(el).visibility === "hidden";
    let waiting = hidden();
    const observer = new MutationObserver(() => {
      if (hidden() === waiting) return;
      waiting = !waiting;
      if (waiting) { held = sheetLast ? last : null; return; }
      const back = held, at = document.activeElement;
      held = null;
      if (!back || (at && at !== document.body && !at.closest(".v33-tools-host"))) return;
      const fallback = el.querySelector<HTMLElement>(".v33-sys-body :is(button, select, input):not(:disabled)") ?? el.querySelector<HTMLElement>("header button");
      (back.isConnected && back.checkVisibility() && !back.matches(":disabled") ? back : fallback)?.focus({ preventScroll: true });
    });
    observer.observe(tools, { childList: true });
    document.addEventListener("focusin", onFocus);
    return () => { observer.disconnect(); document.removeEventListener("focusin", onFocus); };
  }, [sheet, host]);
}

/** Mounts the sheet while it is open: Add a system's Shared weather opens it through one window event. */
export function LinkSheetHost({ project, onMarks }: { project: Society; onMarks(marks: WorldLinkMarks | null): void }): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  useLinkMarks(project, open, onMarks);
  usePublishReceipts(project);
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_LINKS_EVENT, show);
    return () => window.removeEventListener(OPEN_LINKS_EVENT, show);
  }, []);
  const close = React.useCallback(() => setOpen(false), []);
  return open ? <LinkSheet project={project} close={close} /> : null;
}
