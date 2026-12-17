// The law history of the run: every rule enacted, amended or repealed and every violation reported, as the
// world ledger recorded them (world.act events), and the rulebook in force at the tick shown. It follows the
// live session, or replays a recorded session file with a tick slider.
import * as React from "react";
import { Card, Note, Section, Stack } from "@noopolis/ui/react";
import { civicEventOf, lawTick, civicRecording, civicRoles, lawWhen, ruleSentence, rulesInForce, type LawEvent, type Society } from "@noopolis/model";
import { createMentionResolver, feedText, FeedText, isMentionPart, type FeedPart } from "../shared/index.ts";
import type { SessionInput } from "../../simulation/live/index.ts";
import { sessionPlayback, type FrameReply, type LogLine } from "./live-log.ts";

export interface LawEntry { tick: number; event: LawEvent }

// A jump may deliver several accepted law acts in the landing frame.
export function frameLaws(project: Society, data: FrameReply, input: SessionInput): LawEntry[] {
  return data.events.flatMap((raw): LawEntry[] => {
    const event = civicEventOf(project, raw);
    if (!event) return [];
    const tick = project.civics?.hearing && input.minutesPerTick
      ? lawTick(event.change, input.settings.startMinute, input.minutesPerTick) : data.frame.tick;
    return [{ tick, event }];
  });
}

/** A worker catching up can report changes the previous worker already delivered. */
export function newLawEntries(previous: readonly LawEntry[], entries: LawEntry[]): LawEntry[] {
  if (!entries.length) return entries;
  const seen = new Set(previous.map(entry => entry.event.change.id));
  return entries.filter(({ event }) => {
    if (seen.has(event.change.id)) return false;
    seen.add(event.change.id);
    return true;
  });
}

const verbs: Readonly<Record<LawEvent["change"]["kind"], string>> = {
  enact: "enacted", amend: "amended", repeal: "repealed", report: "reported a violation of",
};

/** Structured parts for one law change so the actor (and reported subject) link to their targets. */
export function lawParts(project: Society, { event: { change, version, rule } }: LawEntry): FeedPart[] {
  const resolver = createMentionResolver(project);
  const by = resolver.resolveActor(change.by) ?? change.by;
  const title = rule?.title ?? (change.kind === "enact" || change.kind === "amend" ? change.rule.title : change.ruleId);
  const suffix = change.kind === "report" || !version ? "" : " (v" + version + ")";
  const parts: FeedPart[] = project.civics?.hearing
    ? [change.kind === "repeal" ? "Scheduled expiry of " : "Council majority approved ", title + suffix]
    : [by, " " + verbs[change.kind] + " " + title + suffix];
  if (change.kind === "report" && change.subject) {
    const subject = resolver.resolveActor(change.subject) ?? change.subject;
    parts.push(" against ", subject);
  }
  return parts;
}

/** The line the activity log and the history show for one law change. */
export function lawLine(project: Society, entry: LawEntry): string {
  return feedText(lawParts(project, entry));
}

export function lawLogLine(project: Society, entry: LawEntry, time?: string): LogLine {
  const parts = lawParts(project, entry);
  const first = parts[0];
  const actor = first && isMentionPart(first) ? first : undefined;
  return {
    tick: entry.tick,
    time: project.civics?.hearing ? entry.event.change.time : time,
    ...(actor ? { actorId: actor.id, actorName: actor.label } : {}),
    text: feedText(parts),
    parts,
  };
}

export interface LawPanelProps { project: Society; live: readonly LawEntry[]; tick: number | undefined }

export function LawPanel({ project, live, tick }: LawPanelProps): React.JSX.Element | null {
  const [replay, setReplay] = React.useState<{ name: string; entries: LawEntry[]; last: number } | null>(null);
  const [scrub, setScrub] = React.useState(0);
  const [problem, setProblem] = React.useState("");
  const civics = project.civics;
  if (!civics) return null;
  const roles = civicRoles(project);
  const at = replay ? scrub : tick ?? -1;
  const shown = (replay?.entries ?? live).filter((entry) => entry.tick <= at);
  const inForce = rulesInForce(civics, shown.map((entry) => entry.event));
  async function open(file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      const text = sessionPlayback(new Uint8Array(await file.arrayBuffer()));
      const entries = civicRecording(project, text);
      const last = text.trimEnd().split("\n").length - 1;
      setReplay({ name: file.name, entries, last });
      setScrub(last);
      setProblem("");
    } catch (error) { setProblem("This file is not a recorded session: " + (error instanceof Error ? error.message : String(error))); }
  }
  return <Stack className="law-panel">
    <p className="t-meta">{civics.government ? civics.government.name + " · " : ""}{civics.rulebook.name}</p>
    {civics.hearing && <p className="t-meta">Rules-based council · Majority required. Each member needs evidence of need.
      Score = need + capacity minus objections. Session activity shows the votes and visits.</p>}
    <div className="law-replay">
      {replay ? <>
        <label className="law-scrub">Replay of {replay.name}, tick {scrub}
          <input type="range" min={0} max={replay.last} value={scrub} aria-label="Replay tick" onChange={(e) => setScrub(Number(e.currentTarget.value))} />
        </label>
        <button type="button" className="button quiet" onClick={() => setReplay(null)}>Back to live</button>
      </> : <label className="button outline law-open">Replay a recorded session
        <input type="file" accept=".jsonl,.zip,application/x-ndjson,application/zip" aria-label="Recorded session file" onChange={(e) => void open(e.currentTarget.files?.[0])} />
      </label>}
    </div>
    {problem && <div role="alert"><Note error>{problem}</Note></div>}
    <Section title="Law history">
      <Card>
        <ol className="law-history" aria-label="Law history">
          {shown.length ? shown.map((entry) => <li key={entry.event.change.id} data-change={entry.event.change.id}>
            <span>{lawWhen(entry.event.change)}</span><p><FeedText parts={lawParts(project, entry)} /></p>
          </li>) : <li className="law-empty">No changes yet{replay ? " at this tick" : ""}.</li>}
        </ol>
      </Card>
    </Section>
    <Section title={"In force at tick " + Math.max(at, 0)}>
      <Card>
        <ol className="law-rules" aria-label="Rulebook in force" tabIndex={0}>
          {inForce.map((rule) => <li key={rule.id} data-rule={rule.id}><b>{rule.title}</b> <small>v{rule.version}</small>
            <p>{ruleSentence(rule, roles)}</p></li>)}
        </ol>
      </Card>
    </Section>
  </Stack>;
}
