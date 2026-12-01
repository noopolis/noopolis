// The law history of the run: every rule enacted, amended or repealed and every violation reported, as the
// world ledger recorded them (world.act events), and the rulebook in force at the tick shown. It follows the
// live session, or replays a recorded session file with a tick slider.
import * as React from "react";
import { civicRecording, civicRoles, ruleSentence, rulesInForce, type LawEvent, type Society } from "@noopolis/model";

export interface LawEntry { tick: number; event: LawEvent }

const verbs: Readonly<Record<LawEvent["change"]["kind"], string>> = {
  enact: "enacted", amend: "amended", repeal: "repealed", report: "reported a violation of",
};

/** The line the activity log and the history show for one law change. */
export function lawLine(project: Society, { event: { change, version, rule } }: LawEntry): string {
  const by = project.people.find((p) => p.id === change.by)?.name ?? change.by;
  const title = rule?.title ?? (change.kind === "enact" || change.kind === "amend" ? change.rule.title : change.ruleId);
  return by + " " + verbs[change.kind] + " " + title + (change.kind === "report" || !version ? "" : " (v" + version + ")");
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
      const text = await file.text();
      const entries = civicRecording(project, text);
      const last = text.trimEnd().split("\n").length - 1;
      setReplay({ name: file.name, entries, last });
      setScrub(last);
      setProblem("");
    } catch (error) { setProblem("This file is not a recorded session: " + (error instanceof Error ? error.message : String(error))); }
  }
  return <div className="law-panel">
    <p className="t-meta">{civics.government ? civics.government.name + " · " : ""}{civics.rulebook.name}</p>
    <div className="law-replay">
      {replay ? <>
        <label className="law-scrub">Replay of {replay.name}, tick {scrub}
          <input type="range" min={0} max={replay.last} value={scrub} aria-label="Replay tick" onChange={(e) => setScrub(Number(e.currentTarget.value))} />
        </label>
        <button type="button" className="button quiet" onClick={() => setReplay(null)}>Back to live</button>
      </> : <label className="button outline law-open">Replay a recorded session
        <input type="file" accept=".jsonl,application/x-ndjson" aria-label="Recorded session file" onChange={(e) => void open(e.currentTarget.files?.[0])} />
      </label>}
    </div>
    {problem && <p role="alert">{problem}</p>}
    <h3 className="t-caption">Law history</h3>
    <ol className="law-history" aria-label="Law history">
      {shown.length ? shown.map((entry) => <li key={entry.event.change.id} data-change={entry.event.change.id}>
        <span>{entry.tick}</span>{lawLine(project, entry)}
      </li>) : <li className="law-empty">No changes yet{replay ? " at this tick" : ""}.</li>}
    </ol>
    <h3 className="t-caption">In force at tick {Math.max(at, 0)}</h3>
    <ol className="law-rules" aria-label="Rulebook in force" tabIndex={0}>
      {inForce.map((rule) => <li key={rule.id} data-rule={rule.id}><b>{rule.title}</b> <small>v{rule.version}</small>
        <p>{ruleSentence(rule, roles)}</p></li>)}
    </ol>
  </div>;
}
