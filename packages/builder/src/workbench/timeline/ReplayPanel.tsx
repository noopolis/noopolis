// The G7 newsroom replay: the archived news week, forecasts of each leader's statement against the
// historical record, and the evaluation data, in the page dialog.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { downloadZip } from "../../simulation/export/index.ts";
import {
  archiveURL, evaluationFiles, forecastBrief, isSummitReplay, leadersIn, overlap, practice, publicBriefs, setInterests, summitRecord,
  topics, validationCases, asStory, isTopic, type SummitReference, type SummitReplay,
} from "../../simulation/summit/index.ts";
import { CanvasIcon } from "../../ui/components.ts";
import { openDialog } from "../shared/index.ts";

type Tab = "news" | "forecast" | "data";
interface Draft { statement: string; themes: string[] }
interface ReplayState { tab: Tab; day: string; id: string; drafts: Record<string, Draft>; priorOpen: boolean }
interface Saved { statement: string; themes: string[]; revealed?: boolean }

const groups: Record<Tab, string> = { news: "News week", forecast: "Forecast", data: "Training data" };
const isTab = (value: string | undefined): value is Tab => value === "news" || value === "forecast" || value === "data";

const Button = ({ action, label, cls = "button outline" }: { action: string; label: string; cls?: string }): React.JSX.Element =>
  <button type="button" className={cls} data-replay={action}>{label}</button>;
const Link = ({ title, url }: { title: string; url: string }): React.JSX.Element =>
  <a href={url} target="_blank" rel="noopener noreferrer">{title} ↗</a>;
const themeList = (keys: string[]): string => keys.map((k) => (isTopic(k) ? topics[k][0] : undefined)).filter(Boolean).join(" · ");
const formatDay = (value: string): string =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(value + "T12:00:00Z"));
const savedOf = (value: unknown): Saved | undefined => {
  if (typeof value !== "object" || value === null || !("statement" in value) || !("themes" in value)) return undefined;
  const { statement, themes } = value;
  return typeof statement === "string" && Array.isArray(themes)
    ? { statement, themes: themes.filter((t): t is string => typeof t === "string"), revealed: "revealed" in value && value.revealed === true }
    : undefined;
};

function NewsView({ s, state }: { s: SummitReplay; state: ReplayState }): React.JSX.Element {
  const archive = s.newsReplay.archive.map(asStory),
    days = [...new Set(archive.map((n) => n.day))].sort();
  const selected = days.includes(state.day) ? state.day : days[0];
  const reports = archive.filter((n) => n.day === selected);
  return <>
    <div className="replay-days" role="group" aria-label="News by day">{days.map((d) =>
      <button key={d} type="button" data-day={d} aria-pressed={selected === d}>{formatDay(d)}</button>)}</div>
    <div className="replay-dispatches">{reports.map((n) => <article key={n.id} className="replay-dispatch"><small>{n.publisher} · {n.day}</small>
      <h3>{n.title}</h3><p>{n.summary}</p><footer><Link title="Original report" url={n.url} /> <Link title={"GDELT " + n.id} url={archiveURL(n.day)} /></footer></article>)}</div>
    <div className="replay-bottom"><span>{archive.length} selected reports · GDELT archive</span><Button action="forecast" label="Forecast a statement" cls="button coral-action" /></div>
  </>;
}

const Checks = ({ name, selected }: { name: string; selected: string[] }): React.JSX.Element => <>{Object.entries(topics).map(([k, [title]]) =>
  <label key={k}><input type="checkbox" name={name} value={k} defaultChecked={selected.includes(k)} />{title}</label>)}</>;

function CompareCard({ record, saved }: { record: SummitReference | undefined; saved: Saved }): React.JSX.Element {
  if (!record) return <p>No historical comparison is available for this speaker.</p>;
  if (!saved.revealed) return <Button action="reveal" label="Reveal summit record" cls="button coral-action" />;
  const score = overlap(saved.themes, record.themes);
  return <section className="replay-record"><small>Historical record · {record.date}</small><h3>What was said</h3><p>{record.text}</p>
    <p>{themeList(record.themes)}</p><strong>{score.hits} of {score.expected} reference topics matched · F1 {Math.round(score.f1 * 100)}%</strong>
    <Link title="Read the public record" url={record.url} /></section>;
}

function ForecastView({ s, state }: { s: SummitReplay; state: ReplayState }): React.JSX.Element {
  const leaders = leadersIn(s).filter((p) => Object.hasOwn(summitRecord, p.id));
  const p = leaders.find((l) => l.id === state.id) || leaders[0];
  if (!p) return <p>Add a historical leader back to this project to make a forecast.</p>;
  state.id = p.id;
  const group = p.teamIds[0] ?? "",
    g = s.teams.find((t) => t.id === group),
    brief = publicBriefs[group],
    baseline = forecastBrief(s, p);
  const interests = (s.newsReplay.interests[group] || []).filter(isTopic);
  const saved = savedOf(s.newsReplay.forecasts[p.id]),
    draft = state.drafts[p.id] || baseline;
  const field = <label className="replay-leader">Speaker<select id="replay-leader" defaultValue={p.id}>{leaders.map((v) =>
    <option key={v.id} value={v.id}>{v.name} · {s.teams.find((t) => t.id === v.teamIds[0])?.name || v.role}</option>)}</select></label>;
  if (saved)
    return <>{field}<article className="replay-dispatch"><small>Recorded forecast · {g?.name}</small><h3>{p.name}</h3><p>{saved.statement}</p>
      <small>{themeList(saved.themes)}</small></article><CompareCard record={summitRecord[p.id]} saved={saved} /></>;
  return <>{field}
    <details className="replay-prior" open={state.priorOpen}><summary>Delegation interests · {themeList(interests) || "Choose interests"}</summary>
      <p>Editable scenario assumptions. {brief && <Link title={brief.title} url={brief.url} />}</p><div className="replay-checks"><Checks name="interest" selected={interests} /></div></details>
    <div className="replay-advice"><section><small>Representative’s brief</small><p>{baseline.representative}</p></section>
      <section><small>Policy commission’s advice</small><p>{baseline.commission}</p></section></div>
    <form id="replay-forecast-form"><label className="replay-leader">Predicted statement<textarea id="replay-statement" required maxLength={1600} rows={2} defaultValue={draft.statement} /></label>
      <fieldset><legend>Predicted topics · choose one or two</legend><div className="replay-checks"><Checks name="predicted" selected={draft.themes} /></div></fieldset>
      <p className="replay-error" role="alert"></p><div className="replay-bottom"><span>Rule-based forecast · editable</span><button className="button coral-action" type="submit">Record forecast</button></div></form>
  </>;
}

function DataView(): React.JSX.Element {
  const splits: [string, string, number][] = [
    ["Training", "Hiroshima 2023 and Apulia 2024", practice.length],
    ["Validation", "Kananaskis 2025", validationCases.length],
    ["Held-out test", "Évian 2026", Object.keys(summitRecord).length],
  ];
  return <>
    <h3>Historical forecast cases</h3><div className="replay-splits">{splits.map(([label, detail, num]) =>
      <section key={label}><small>{label}</small><strong>{num}</strong><span>{detail}</span></section>)}</div>
    <p>Each case pairs a pre-summit brief with themes coded from an official public statement or readout. The reference answers travel in the evaluation download.</p>
    <div className="replay-bottom"><span>Paideia YAML and JSONL</span><Button action="download" label="Download evaluation data" cls="button coral-action" /></div>
  </>;
}

interface ReplayPanelProps { society: () => Society | null | undefined; persist: () => void }

function ReplayPanel({ society, persist }: ReplayPanelProps): React.JSX.Element | null {
  const [state] = React.useState<ReplayState>(() => ({ tab: "news", day: "", id: "", drafts: {}, priorOpen: false }));
  // Each change draws the panel afresh, as the replay was drawn before; then focus returns to the control used.
  const [version, setVersion] = React.useState(0);
  const focus = React.useRef<string | null>(null);
  const panel = React.useRef<HTMLElement>(null);
  const redraw = (selector: string | null): void => { focus.current = selector; setVersion((n) => n + 1); };
  React.useLayoutEffect(() => {
    if (focus.current) panel.current?.querySelector<HTMLElement>(focus.current)?.focus();
    focus.current = null;
  }, [version]);
  const s = society();
  if (!isSummitReplay(s)) return null;
  const replay = s;
  const selection = (name: string): string[] =>
    [...(panel.current?.querySelectorAll<HTMLInputElement>('input[name="' + name + '"]:checked') ?? [])].map((n) => n.value);
  function click(event: React.MouseEvent<HTMLElement>): void {
    const b = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
    if (!b) return;
    const day = b.dataset["day"];
    if (day) {
      state.day = day;
      return redraw('[data-day="' + day + '"]');
    }
    const action = b.dataset["replay"];
    if (action === "close") b.closest("dialog")?.close();
    else if (action === "download") downloadZip("evian-forecast-evaluation.zip", evaluationFiles());
    else if (action === "reveal") {
      const saved = replay.newsReplay.forecasts[state.id];
      if (typeof saved === "object" && saved !== null) Object.assign(saved, { revealed: true });
      persist();
      redraw(null);
    } else if (isTab(action)) {
      state.tab = action;
      redraw('[data-replay="' + action + '"]');
    }
  }
  function change(event: React.ChangeEvent<HTMLElement>): void {
    const t = event.target;
    if (t instanceof HTMLSelectElement && t.id === "replay-leader") {
      state.id = t.value;
      state.priorOpen = false;
      redraw("#replay-leader");
    }
    if (t instanceof HTMLInputElement && t.name === "interest") {
      const leader = leadersIn(replay).find((p) => p.id === state.id);
      setInterests(replay, leader?.teamIds[0] ?? "", selection("interest"));
      state.priorOpen = true;
      persist();
      redraw('input[name="interest"][value="' + t.value + '"]');
    }
  }
  function input(event: React.FormEvent<HTMLElement>): void {
    const t = event.target;
    if ((t instanceof HTMLInputElement && t.name === "predicted") || (t instanceof HTMLTextAreaElement && t.id === "replay-statement")) {
      state.drafts[state.id] = {
        statement: panel.current?.querySelector<HTMLTextAreaElement>("#replay-statement")?.value ?? "",
        themes: selection("predicted"),
      };
    }
  }
  function submit(event: React.FormEvent<HTMLElement>): void {
    if (!(event.target instanceof HTMLFormElement) || event.target.id !== "replay-forecast-form") return;
    event.preventDefault();
    const themes = selection("predicted"),
      statement = panel.current?.querySelector<HTMLTextAreaElement>("#replay-statement")?.value.trim() ?? "";
    if (!statement || !themes.length || themes.length > 2) {
      const error = panel.current?.querySelector(".replay-error");
      if (error) error.textContent = "Write a statement and choose one or two topics.";
      return;
    }
    const p = leadersIn(replay).find((l) => l.id === state.id);
    if (!p) return;
    replay.newsReplay.forecasts[p.id] = { statement, themes, evidence: forecastBrief(replay, p).evidence, revealed: false };
    persist();
    redraw('[data-replay="reveal"]');
  }
  return <section key={version} ref={panel} className="replay-panel" onClick={click} onChange={change} onInput={input} onSubmit={submit}>
    <header className="replay-header"><div><small>Évian · 15 June 2026</small><h2 id="replay-title">G7 newsroom replay</h2></div>
      <button type="button" className="icon-btn" data-replay="close" aria-label="Close replay"><CanvasIcon name="x" /></button></header>
    <div className="replay-tabs" role="group" aria-label="Replay sections">{Object.entries(groups).map(([id, label]) =>
      <button key={id} data-replay={id} aria-pressed={state.tab === id}>{label}</button>)}</div>
    <div className="replay-scroll">{state.tab === "news" ? <NewsView s={replay} state={state} />
      : state.tab === "data" ? <DataView /> : <ForecastView s={replay} state={state} />}</div></section>;
}

// Opens the replay in the page dialog for the project the page shows.
export function openReplay(society: () => Society | null | undefined, persist: () => void): void {
  const dialog = openDialog(<ReplayPanel society={society} persist={persist} />);
  dialog.setAttribute("aria-labelledby", "replay-title");
  dialog.addEventListener("close", () => dialog.removeAttribute("aria-labelledby"), { once: true });
}
