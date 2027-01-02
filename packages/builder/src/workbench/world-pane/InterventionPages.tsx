// The V33 Interventions pages inside the Systems panel (Design-Board v33 broadcast, message, schedule, chattime,
// queued, sentchat): compose a City TV bulletin or a Building chat message, place it on the run's clock, and watch
// the queue fill from the run's own ledger. Everything is simulated: the world worker delivers it, nothing is sent.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { buildingChats, cancelTransmission, scheduleTransmission, transmissionQueue } from "../../simulation/live/index.ts";
import { useTransmissions, type ProjectChange } from "../shared/index.ts";
import { OPEN_MEASURE_EVENT } from "./measure-request.ts";
import { CHANNEL_NAME, channelPage, clockText, dayLabel, deliveryLine, draftDay, draftIssued, draftTransmission, newDraft, pageChannel, queueRows, rowSummary,
  sourceIssueOf, type DeliveryLine, type Draft, type InterventionPage, type IssueSeed, type LinePhase, type SourceIssue } from "./intervention-model.ts";

export interface InterventionPagesProps {
  project: Society; page: InterventionPage; go(page: InterventionPage): void; edit(change: ProjectChange): void;
  /** An issued report to fill both forms with, handed over from the newsroom. */
  seed?: IssueSeed | undefined;
}

/** The issue a dispatch carries, beside its text. */
const Source = ({ issue, issued }: { issue: SourceIssue; issued: number | undefined }): React.JSX.Element => (
  <div className="v33-sys-field" data-sys-field="source" data-source-issue={issue.id} data-source-tick={issue.tick}>
    <small>Source</small><b>{issue.issuer}{issued !== undefined ? " · Issued " + clockText(issued) : ""}</b>
  </div>
);

const SHOT = { tv: "hall", chat: "lobby" } as const;

/** The header of each page: the board's title, and the run's day on the clock pages. */
export function interventionTitles(page: InterventionPage, project: Society, now: number | undefined): [string, string] {
  const day = dayLabel(project, now === undefined ? 0 : Math.floor(now / 1440));
  return ({
    broadcast: ["TV broadcast", "Designer input · Simulated sender"],
    message: ["Phone message", "Designer input · Simulated sender"],
    schedule: ["Broadcast time", day + " · Local simulation clock"],
    chattime: ["Message time", day + " · Local simulation clock"],
    queued: ["Scheduled broadcast", "Simulated · No messages sent"],
    sentchat: ["Scheduled message", "Simulated · No messages sent"],
  } as const)[page] as [string, string];
}

function Row({ label, children, id }: { label: string; children: React.ReactNode; id: string }): React.JSX.Element {
  return <label className="v33-sys-field" data-sys-field={id}><small>{label}</small>{children}</label>;
}

function Compose({ project, draft, setDraft, go }: { project: Society; draft: Draft; setDraft(d: Draft): void; go(p: InterventionPage): void }): React.JSX.Element {
  const chats = buildingChats(project), tv = draft.channel === "tv", queued = transmissionQueue(project).filter((t) => t.channel === draft.channel).length;
  return (
    <>
      <div className="v33-iv-tabs" role="tablist" aria-label="Channel">
        {(["tv", "chat"] as const).map((c) => (
          <button key={c} type="button" role="tab" aria-selected={draft.channel === c} onClick={() => go(channelPage(c, "compose"))}>{CHANNEL_NAME[c]}</button>
        ))}
      </div>
      <div className="v33-iv-card" data-shot={SHOT[draft.channel]} data-channel={draft.channel}>
        <b>{tv ? "Evening news" : "Building chat"}</b>
        <textarea aria-label={tv ? "Bulletin text" : "Message text"} maxLength={280} rows={3} placeholder={tv ? "Write the bulletin" : "Write the message"}
          value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
      </div>
      {draft.source && <Source issue={draft.source.issue} issued={draft.source.issued} />}
      <Row label="Sender" id="sender"><input value={draft.sender} maxLength={60} onChange={(e) => setDraft({ ...draft, sender: e.target.value })} /></Row>
      {tv ? <div className="v33-sys-field" data-sys-field="audience"><small>Audience</small><b>Residents at home with City TV</b></div>
        : <Row label="Audience" id="audience">
          <select aria-label="Building chat" value={draft.building} onChange={(e) => setDraft({ ...draft, building: e.target.value })}>
            {chats.map((c) => <option key={c.building} value={c.building}>{c.name} · {c.members.length}</option>)}
          </select>
        </Row>}
      <button type="button" className="v33-sys-field" data-sys-field="observe"
        onClick={() => window.dispatchEvent(new CustomEvent(OPEN_MEASURE_EVENT, { detail: { view: "library" } }))}>
        <small>Observe</small><b>Information spread</b><Icon name="right" />
      </button>
      {queued > 0 && (
        <button type="button" className="v33-sys-field" data-sys-field="scheduled" onClick={() => go(channelPage(draft.channel, "queue"))}>
          <small>Scheduled</small><b>{queued} on {CHANNEL_NAME[draft.channel]}</b><Icon name="right" />
        </button>
      )}
      <button type="button" className="v33-iv-go" disabled={!draft.text.trim() || (!tv && !draft.building)} onClick={() => go(channelPage(draft.channel, "time"))}>
        <Icon name="clock" />Choose delivery time
      </button>
    </>
  );
}

/** Issued, due and observed on the run's clock; the step the run stands at is marked. */
function Line({ line }: { line: DeliveryLine }): React.JSX.Element {
  const step = (phase: LinePhase, minute: number | undefined, label: string, empty: string): React.JSX.Element => (
    <li data-step={phase} {...(line.phase === phase && { "aria-current": "step" as const })}><b>{minute === undefined ? empty : clockText(minute)}</b>{label}</li>
  );
  return (
    <ol className="v33-iv-line" aria-label="Delivery timeline" data-phase={line.phase}>
      {step("before", line.before, "Issued", "Saved")}{step("deliver", line.deliver, "Deliver", "")}{step("observe", line.observe, "Observe", "Pending")}
    </ol>
  );
}

function Plan({ project, draft, line, children }: { project: Society; draft: Draft; line: DeliveryLine; children?: React.ReactNode }): React.JSX.Element {
  const chat = draft.channel === "chat" ? buildingChats(project).find((c) => c.building === draft.building) : undefined;
  return (
    <>
      <div className="v33-iv-slot"><b>{draft.at}</b><strong>{CHANNEL_NAME[draft.channel]}</strong><p>{draft.text}</p></div>
      <Line line={line} />
      <div className="v33-sys-field" data-sys-field="repeat"><small>Repeat</small><b>Once</b></div>
      <div className="v33-sys-field" data-sys-field="channel"><small>Channel</small><b>{chat ? chat.name : "Evening news"}</b></div>
      <div className="v33-sys-field" data-sys-field="instrument"><small>Instrument</small><b>Exposure and sharing</b></div>
      {draft.source && <Source issue={draft.source.issue} issued={draft.source.issued} />}
      {children}
    </>
  );
}

function When({ project, draft, setDraft, now, go, edit }: { project: Society; draft: Draft; setDraft(d: Draft): void; now: number | undefined; go(p: InterventionPage): void; edit(c: ProjectChange): void }): React.JSX.Element {
  const day = draftDay(draft.at, now), planned = draftTransmission(project, draft, now), problem = typeof planned === "string" ? planned : undefined;
  const issued = draftIssued(draft, now), line = deliveryLine({ ...draft, ...(day && { day }), ...(issued !== undefined && { issued }) }, undefined, now);
  const schedule = (): void => {
    if (typeof planned === "string") return;
    edit((s) => {
      s.liveSession = { ...s.liveSession, transmissions: scheduleTransmission(transmissionQueue(s), planned) } as Society["liveSession"];
      return CHANNEL_NAME[planned.channel] + " scheduled for " + planned.at + ".";
    });
    go(channelPage(draft.channel, "queue"));
  };
  return (
    <Plan project={project} draft={draft} line={line}>
      <Row label={"Delivery time · " + dayLabel(project, day)} id="time">
        <input type="time" required value={draft.at} onChange={(e) => e.target.value && setDraft({ ...draft, at: e.target.value })} />
      </Row>
      <p className="v33-iv-note">Only the invitation is scheduled. Residents decide what to do.</p>
      {problem && <p className="v33-iv-note" role="status" data-problem>{problem}</p>}
      <button type="button" className="v33-iv-go" disabled={!!problem} onClick={schedule}>
        <Icon name="clock" />{draft.channel === "tv" ? "Schedule broadcast" : "Schedule message"}
      </button>
    </Plan>
  );
}

function Queue({ project, page, events, now, provisional, go, edit }: { project: Society; page: InterventionPage; events: Parameters<typeof queueRows>[2]; now: number | undefined;
  provisional: boolean; go(p: InterventionPage): void; edit(c: ProjectChange): void }): React.JSX.Element {
  const channel = pageChannel(page), rows = queueRows(project, channel, events);
  return (
    <>
      {rows.map((row) => { const source = sourceIssueOf(row.item); return (
        <article key={row.item.id} className="v33-iv-slot" data-transmission={row.item.id} data-state={row.state} data-provisional={provisional || undefined} {...(source && { "data-source-issue": source.id })}>
          <b>{row.item.at}</b><strong>{CHANNEL_NAME[channel]}</strong><p>{row.item.text}</p>
          <small>{row.item.id}{source ? " · " + source.issuer + " " + source.id : ""} · {rowSummary(row, provisional)}</small>
          <Line line={deliveryLine(row.item, row.record, now)} />
          {row.state === "waiting" && (
            <button type="button" className="v33-sys-primary" aria-label={"Cancel " + row.item.id}
              onClick={() => edit((s) => { s.liveSession = { ...s.liveSession, transmissions: cancelTransmission(transmissionQueue(s), row.item.id) } as Society["liveSession"]; return "Cancelled " + row.item.id + "."; })}>
              Cancel
            </button>
          )}
        </article>
      ); })}
      {!rows.length && <p className="v33-iv-note">Nothing scheduled on {CHANNEL_NAME[channel]} yet.</p>}
      <p className="v33-iv-note">The world delivers it inside the simulation. No real message leaves this browser.</p>
      <button type="button" className="v33-iv-go" onClick={() => go(channelPage(channel, "compose"))}><Icon name="plus" />Schedule another</button>
    </>
  );
}

export function InterventionPages({ project, page, go, edit, seed }: InterventionPagesProps): React.JSX.Element {
  const { events, minute, provisional = false } = useTransmissions(project.id);
  const channel = pageChannel(page);
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({});
  const draft = drafts[channel] ?? newDraft(project, channel, minute, seed);
  const setDraft = (next: Draft): void => setDrafts((all) => ({ ...all, [channel]: next }));
  if (page === "broadcast" || page === "message") return <Compose project={project} draft={draft} setDraft={setDraft} go={go} />;
  if (page === "schedule" || page === "chattime") return <When project={project} draft={draft} setDraft={setDraft} now={minute} go={go} edit={edit} />;
  return <Queue project={project} page={page} events={events} now={minute} provisional={provisional} go={go} edit={edit} />;
}

/** The run minute now, for the panel header. */
export const useRunMinute = (projectId: string): number | undefined => useTransmissions(projectId).minute;
