// A place's What if (Design-Board v33 fork, whatifarm, whatifmeasure, staffpair): set up arm B's one change at the
// moment the clock stands at, run both arms from the start of the run on the same seed, then show what each recorded.
// Each arm must stand for the paused run: arm A rebuilds its frame at the moment to the coordinate and every arm opens
// on its actual money; when either fails the branch is refused and shows nothing. The live run is not touched: arms
// run in workers of their own.
import * as React from "react";
import { clockTime, isHousehold, isPerson, type Society, type Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { momentDigest, movesMoney, placeStaff, startBranch, type BranchChange, type BranchPlan, type BranchProgress, type BranchRun, type BranchRunResult, type LiveMoment } from "../../simulation/live/index.ts";
import { branchArmWorker, branchSalesSpec, readLiveMoney, subscribePlayback, subscribeViewFrames, type PlaybackNote } from "../shared/index.ts";
import { BranchResults } from "./BranchResults.tsx";

type Kind = "staff" | "close" | "home";
const WINDOWS = [60, 120] as const, TRIALS = [1, 3] as const;

const hhmm = (minute: number): string => clockTime(((Math.round(minute) % 1440) + 1440) % 1440);
const later = (minute: number, by: number): string => hhmm(Math.ceil((minute + by) / 5) * 5);

interface Moment { tick: number; minute: number | undefined; settled: boolean; live: LiveMoment | undefined }
type DrawnAgent = { id: string; place?: string; at?: number[] };
const isDrawnAgent = (agent: unknown): agent is DrawnAgent => !!agent && typeof agent === "object" && typeof (agent as { id?: unknown }).id === "string";

/** The moment to branch from: the clock's last acknowledged tick, settled only while paused and not stepping, with the
 *  clock minute of the frame drawn for that very tick. */
function useMoment(projectId: string): Moment | null {
  const [clock, setClock] = React.useState<PlaybackNote | null>(null);
  const [drawn, setDrawn] = React.useState<{ tick: number; minute: number | undefined; agents: unknown[] | undefined } | null>(null);
  React.useEffect(() => subscribePlayback(projectId, setClock), [projectId]);
  React.useEffect(() => subscribeViewFrames(projectId, (note) => {
    const frame = note?.frame as { tick?: unknown; daylight?: { minute?: unknown }; agents?: unknown } | undefined;
    if (typeof frame?.tick !== "number") return;
    const tick = frame.tick, minute = typeof frame.daylight?.minute === "number" ? frame.daylight.minute : undefined;
    const agents = Array.isArray(frame.agents) ? frame.agents : undefined;
    setDrawn((was) => (was?.tick === tick && was.minute === minute && was.agents === agents ? was : { tick, minute, agents }));
  }), [projectId]);
  if (!clock || clock.tick === undefined) return null;
  const settled = !clock.running && !clock.busy && drawn?.tick === clock.tick;
  // The drawn frame of the paused tick, digested as arm A's frame at the moment is: who stands where, to the coordinate.
  const agents = settled ? drawn?.agents : undefined;
  const live = agents && agents.every(isDrawnAgent) ? { tick: clock.tick, digest: momentDigest({ tick: clock.tick, agents }) } : undefined;
  return { tick: clock.tick, minute: drawn?.tick === clock.tick ? drawn.minute : undefined, settled, live };
}

function changeFor(kind: Kind, team: Team, person: string, minute: number, until: string): BranchChange {
  if (kind === "staff") return { kind: "staff", person, place: team.id, start: later(minute, 5), end: until };
  const from = later(minute, 15);
  return kind === "close"
    ? { kind: "rule", rule: { id: "what-if-closed", title: team.name + " closes", attributes: [], deontic: "must-not", aim: "enter " + team.name,
      conditions: "from " + from + " to " + until, orElse: "", effect: { kind: "closed", place: team.id, days: [], from, to: until } } }
    : { kind: "rule", rule: { id: "what-if-home", title: "Everyone home", attributes: [], deontic: "must", aim: "stay home",
      conditions: "from " + from + " to " + until, orElse: "", effect: { kind: "home", from, to: until } } };
}

export function PlaceBranch({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const moment = useMoment(s.id);
  const staff = React.useMemo(() => placeStaff(s, team.id), [s, team.id]);
  const candidates = React.useMemo(() => s.people.filter((p) => isPerson(p) && !staff.has(p.id) && (p.trips?.length ?? 0) > 0), [s, staff]);
  const [kind, setKind] = React.useState<Kind>("staff");
  const [person, setPerson] = React.useState(candidates[0]?.id ?? "");
  const [window, setWindow] = React.useState<(typeof WINDOWS)[number]>(60);
  const [trials, setTrials] = React.useState<(typeof TRIALS)[number]>(1);
  const [progress, setProgress] = React.useState<BranchProgress | null>(null);
  const [result, setResult] = React.useState<BranchRunResult | null>(null);
  const [failure, setFailure] = React.useState("");
  const run = React.useRef<BranchRun | null>(null);
  React.useEffect(() => () => run.current?.cancel(), []);
  const minute = moment?.settled ? moment.minute : undefined;
  const ruled = !!s.civics;
  const end = minute === undefined ? "" : later(minute, window + 60);
  const start = (): void => {
    if (!moment?.settled || minute === undefined) return;
    const plan: BranchPlan = { place: team.id, at: moment.tick, window: 0, trials, change: changeFor(kind, team, person, minute, end) };
    setFailure(""); setResult(null);
    setProgress({ arm: "A", trial: 0, tick: 0, of: 1 });
    const live = moment.live;
    void (async () => {
      if (!live) throw Error("The paused frame holds no one to check the arms against, so this moment cannot be branched.");
      // Money comes from the paused run itself, never from a replay: with none, or none at this tick, nothing runs.
      const money = movesMoney(s) ? await readLiveMoney(s.id) : undefined;
      if (money === null) throw Error("The run's money could not be read, so the arms cannot open on it. Play the run, pause it, then try again.");
      if (money && money.tick !== moment.tick) throw Error("The run's money is from tick " + money.tick + " and the run stands at tick " + moment.tick + ". Pause again, then try again.");
      const started = startBranch(s, plan, setProgress, { worker: branchArmWorker, extraStaff: kind === "staff" ? [person] : [], windowMinutes: window, live,
        ...(money && { salesOf: branchSalesSpec, money }) });
      run.current = started;
      const done = await started.result;
      if (done.refused) throw Error(done.refused);
      setResult(done);
    })().catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
      .finally(() => { setProgress(null); run.current = null; });
  };
  const cancel = (): void => { run.current?.cancel(); };
  if (result) return <BranchResults s={s} team={team} result={result} liveTick={moment?.tick} onBack={() => setResult(null)} />;
  const when = !moment ? "Play the run to pick a moment" : !moment.settled ? "Pause the run to branch from now"
    : minute === undefined ? "Waiting for the paused frame" : "Now · " + hhmm(minute) + " · tick " + moment.tick;
  const tile = (id: Kind, icon: "people" | "settings" | "clock", title: string, hint: string, disabled = false): React.JSX.Element => (
    <button type="button" className="v33-row" aria-pressed={kind === id} disabled={disabled || !!progress} data-v33-branch-kind={id} onClick={() => setKind(id)}>
      <i><Icon name={icon} /></i><span><b>{title}</b><small>{hint}</small></span>
    </button>
  );
  return (
    <PanelBody label={team.name + " what if"}>
      <section className="v33-branch-moment" aria-label="Branch moment" data-v33-branch="moment">
        <small className="v33-visits-label">Branch moment</small>
        <b>{when}</b>
        <p>Both arms replay this run from its start on the same seed and must stand where it stands now, then open on its actual money. Arm B changes one thing from here on. Your run and its clock stay as they are.</p>
      </section>
      <small className="v33-visits-label">Arm B changes</small>
      <div className="v33-whatif-picks" role="group" aria-label="Arm B changes">
        {tile("staff", "people", "Extra worker", candidates.length ? "One more person on shift" : "Nobody to add", !candidates.length || isHousehold(team))}
        {tile("close", "clock", "Closes early", ruled ? "A rule shuts " + team.name : "Needs a government", !ruled)}
        {tile("home", "settings", "Everyone home", ruled ? "A rule keeps people home" : "Needs a government", !ruled)}
      </div>
      {kind === "staff" && (
        <label className="v33-branch-field">
          <span>Who works the extra shift</span>
          <select value={person} disabled={!!progress} onChange={(event) => setPerson(event.target.value)}>
            {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {minute !== undefined && <p className="v33-branch-note" data-v33-branch="change">{describe(kind, team, s.people.find((p) => p.id === person)?.name ?? "", minute, end)}</p>}
      <div className="v33-branch-options">
        <fieldset><legend>Compare for</legend>
          {WINDOWS.map((w) => <button key={w} type="button" aria-pressed={window === w} disabled={!!progress} onClick={() => setWindow(w)}>{w / 60 + (w === 60 ? " hour" : " hours")}</button>)}
        </fieldset>
        <fieldset><legend>Pairs of runs</legend>
          {TRIALS.map((t) => <button key={t} type="button" aria-pressed={trials === t} disabled={!!progress} onClick={() => setTrials(t)}>{t === 1 ? "1 pair" : t + " pairs"}</button>)}
        </fieldset>
      </div>
      {failure && <p className="v33-flow-note" role="alert" data-v33-branch="refused"><Icon name="alert" />{failure}</p>}
      {progress ? (
        <div className="v33-branch-progress" role="status" aria-live="polite" data-v33-branch="running">
          <span>{"Running arm " + (progress.arm === "control" ? "A again (control)" : progress.arm) + (trials > 1 ? ", pair " + (progress.trial + 1) : "")}</span>
          <progress max={progress.of} value={progress.tick} />
          <button type="button" className="v33-row" onClick={cancel}><span><b>Cancel</b></span></button>
        </div>
      ) : (
        <button type="button" className="v33-branch-start" disabled={!moment?.settled || minute === undefined || (kind === "staff" && !person)} data-v33-branch="start" onClick={start}>
          Start both paths<Icon name="right" />
        </button>
      )}
    </PanelBody>
  );
}

function describe(kind: Kind, team: Team, name: string, minute: number, until: string): string {
  if (kind === "staff") return "Arm B: " + name + " walks to " + team.name + " at " + later(minute, 5) + " and works until " + until + ".";
  if (kind === "close") return "Arm B: a rule enacted now shuts " + team.name + " from " + later(minute, 15) + " to " + until + ". People get the rule's usual time to leave.";
  return "Arm B: a rule enacted now keeps everyone home from " + later(minute, 15) + " to " + until + ". People set off home before it starts.";
}
