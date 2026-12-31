// One event in full, beside the list: where it was read from, who and where, and the whole record. A model call shows
// its provider and model, tokens, latency, the tick it was asked on and the tick its answer landed on, the system
// prompt, every message it was shown, its reply, the tools it called and any error. The buttons move the timeline to
// the event's tick and the camera to its place or agent.
import { findIncident } from "../../shared/index.ts";
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { EVENT_TYPES, SOURCE_LABELS, type ConsoleEvent, type Namer } from "./console-event.ts";
import { loadRecord, type Loaded } from "./event-record.ts";
import type { Scan } from "./use-event-feed.ts";
import { modelPurpose } from "./world-events.ts";

export interface EventDetailProps {
  row: ConsoleEvent;
  projectId: string;
  scan: Scan;
  name: Namer;
  onSeekTick(tick: number): void;
  onAgent(id: string): void;
  onPlace(id: string): void;
  close(): void;
}

type Loose = Readonly<Record<string, unknown>>;
const text = (value: unknown): string => (typeof value === "string" ? value : value === undefined || value === null ? "" : JSON.stringify(value, null, 2));
const typeLabel = new Map(EVENT_TYPES.map((type) => [type.id, type.label]));

function Block({ title, body }: { title: string; body: string }): React.JSX.Element | null {
  if (!body) return null;
  return <section className="ev-block"><h4 className="t-caption">{title}</h4><pre>{body}</pre></section>;
}

/** A model call in full: the `model` entry of a world record, or a storyteller call. */
export function ModelCall({ call }: { call: Loose }): React.JSX.Element {
  const tokens = call["tokens"] as { input?: number; output?: number; total?: number } | undefined;
  const messages = Array.isArray(call["messages"]) ? call["messages"] as Loose[] : [];
  const calls = Array.isArray(call["calls"]) ? call["calls"] as Loose[] : [];
  const tools = Array.isArray(call["tools"]) ? call["tools"] as string[] : [];
  const earlier = typeof call["earlier"] === "number" && call["earlier"] > 0 ? call["earlier"] : 0;
  const asked = call["asked"], applied = call["tick"];
  return (
    <div className="ev-model" data-model-call>
      <dl className="ev-facts">
        <div><dt>For</dt><dd>{modelPurpose(call)}</dd></div>
        <div><dt>Provider</dt><dd>{text(call["provider"])} · {text(call["source"])}</dd></div>
        <div><dt>Model</dt><dd>{text(call["model"])}</dd></div>
        <div><dt>Tokens</dt><dd>{tokens ? `${tokens.input ?? 0} in · ${tokens.output ?? 0} out · ${tokens.total ?? 0} total` : "Not reported"}</dd></div>
        <div><dt>Latency</dt><dd>{text(call["ms"])} ms</dd></div>
        <div><dt>Ticks</dt><dd>{typeof asked === "number" && typeof applied === "number" ? `asked ${asked + 1} · applied ${applied + 1}` : "Not on the session clock"}</dd></div>
        <div><dt>Finished</dt><dd>{text(call["stop"])}</dd></div>
      </dl>
      {typeof call["error"] === "string" && call["error"] && <p className="activity-alert" role="alert">{call["error"]}</p>}
      <Block title="System prompt" body={text(call["system"])} />
      {earlier > 0 && <p className="ev-note">{earlier} earlier messages of this session are not shown; Daimon's raw training capture keeps them.</p>}
      {messages.map((message, index) => <Block key={index} title={"Message " + (index + 1) + " · " + text(message["role"])} body={text(message["content"]) + (message["tool_calls"] ? "\n" + text(message["tool_calls"]) : "")} />)}
      <Block title="Reply" body={text(call["reply"])} />
      {calls.map((tool, index) => <Block key={index} title={"Tool call · " + text(tool["name"])} body={text(tool["arguments"])} />)}
      {tools.length > 0 && <p className="ev-note">Tools offered: {tools.join(", ")}</p>}
    </div>
  );
}

export function EventDetail({ row, projectId, scan, name, onSeekTick, onAgent, onPlace, close }: EventDetailProps): React.JSX.Element {
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const heading = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    let live = true;
    setLoaded(null);
    void loadRecord(row, projectId, scan).then((next) => { if (live) setLoaded(next); }, (error: unknown) => { if (live) setLoaded({ missing: String(error) }); });
    return () => { live = false; };
  }, [row.seq]);
  React.useEffect(() => { heading.current?.focus(); }, [row.seq]);
  const record = loaded && "record" in loaded ? loaded.record : null;
  const isModel = row.type === "model" && record;
  return (
    <aside className="ev-detail" aria-label="Event detail" data-event-type={row.type} data-event-kind={row.kind}
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      <header className="ev-detail-head">
        <h3 ref={heading} tabIndex={-1}>{typeLabel.get(row.type) ?? row.type} · tick {row.tick + 1}{row.time ? " · " + row.time : ""}</h3>
        <button type="button" className="icon-btn" aria-label="Close event detail" title="Close" onClick={close}><Icon name="x" /></button>
      </header>
      <p className="ev-detail-line">{row.text}</p>
      <dl className="ev-facts">
        <div><dt>Record</dt><dd>{SOURCE_LABELS[row.ref.source]} · {row.kind}</dd></div>
        {row.agent && <div><dt>Agent</dt><dd>{name(row.agent)}</dd></div>}
        {row.others?.length ? <div><dt>With</dt><dd>{row.others.map(name).join(", ")}</dd></div> : null}
        {row.place && <div><dt>Place</dt><dd>{name(row.place)}</dd></div>}
      </dl>
      <div className="ev-actions">
        <button type="button" className="ev-btn" onClick={() => onSeekTick(row.tick)}>Go to tick {row.tick + 1}</button>
        {row.location && <button type="button" className="ev-btn" onClick={() => {
          onSeekTick(row.tick);
          if (row.location) findIncident(row.location);
          close();
        }}>Find accident</button>}
        {row.place && <button type="button" className="ev-btn" data-action="visit-place" data-id={row.place} onClick={() => onSeekTick(row.tick)}>Show {name(row.place)}</button>}
        {row.agent && <button type="button" className="ev-btn" data-action="follow-agent" data-id={row.agent} onClick={() => onSeekTick(row.tick)}>Follow {name(row.agent)}</button>}
        {row.agent && <button type="button" className="ev-btn" onClick={() => onAgent(row.agent ?? "")}>Only {name(row.agent)}</button>}
        {row.place && <button type="button" className="ev-btn" onClick={() => onPlace(row.place ?? "")}>Only at {name(row.place)}</button>}
      </div>
      <div className="ev-detail-body">
        {!loaded && <p className="pov-empty" role="status">Reading the record…</p>}
        {loaded && "missing" in loaded && <p className="ev-note" role="status">{loaded.missing}</p>}
        {isModel ? <ModelCall call={record} /> : record && <Block title="Record" body={text(record)} />}
      </div>
    </aside>
  );
}
