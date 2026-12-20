// A place's What if (Design-Board v33 fork, whatifmoment, whatifarm, whatifboth, whatifsystem, whatifmeasure, staffpair):
// three steps set up the moment (the paused one or one saved from this run), arm B's one change and what both arms
// share, and what they measure; then both arms run from the start of the run on the same seed and the sheet shows what
// each recorded. Each arm must stand for the run at the moment: arm A rebuilds its frame there to the coordinate and
// every arm opens on the run's actual money at that tick; when either fails the branch is refused and shows nothing.
// The live run is not touched: arms run in workers, and a saved moment needs no clock move.
import * as React from "react";
import { isHousehold, isPerson, readBanking, type Society, type Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { movesMoney, placeStaff, startBranch, type BranchPlan, type BranchProgress, type BranchRun, type BranchRunResult, type LiveMoney, type LiveMoment } from "../../simulation/live/index.ts";
import { branchArmWorker, branchSalesSpec, readLiveMoney } from "../shared/index.ts";
import { BranchMoments } from "./BranchMomentStep.tsx";
import { BranchResults } from "./BranchResults.tsx";
import { ArmCards, ChangeTile, CreditField, Measures, StepBar, type Step } from "./BranchSetup.tsx";
import { activeLabel, changeFor, delays, describe, hhmm, later, type Kind } from "./branch-changes.ts";
import { momentBlock, type BranchMoment } from "./branch-moments.ts";
import { useMoment } from "./use-branch-moment.ts";

const WINDOWS = [30, 60, 120, 180] as const, TRIALS = [1, 3, 5] as const;
const length = (minutes: number): string => (minutes < 60 ? minutes + " min" : minutes / 60 + (minutes === 60 ? " hour" : " hours"));
const MAX_TEXT = 280;

/** Where the arms start: the tick, its clock minute, the frame to check arm A against and the run's money there. */
interface From { tick: number; minute: number; live: LiveMoment; money: LiveMoney | undefined; saved: boolean }

export function PlaceBranch({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const moment = useMoment(s.id);
  const staff = React.useMemo(() => placeStaff(s, team.id), [s, team.id]);
  const candidates = React.useMemo(() => s.people.filter((p) => isPerson(p) && !staff.has(p.id) && (p.trips?.length ?? 0) > 0), [s, staff]);
  const banking = movesMoney(s), designLimit = readBanking(s)?.creditLimit ?? 200;
  const [step, setStep] = React.useState<Step>("moment");
  const [chosen, setChosen] = React.useState<BranchMoment | null>(null);
  const [kind, setKind] = React.useState<Kind>("staff");
  const [person, setPerson] = React.useState(candidates[0]?.id ?? "");
  const [credit, setCredit] = React.useState(designLimit);
  const [after, setAfter] = React.useState(0);
  const [text, setText] = React.useState(team.name + " is open. Come by today.");
  const [shared, setShared] = React.useState<number | null>(null);
  const [window, setWindow] = React.useState<(typeof WINDOWS)[number]>(60);
  const [trials, setTrials] = React.useState<(typeof TRIALS)[number]>(1);
  const [progress, setProgress] = React.useState<BranchProgress | null>(null);
  const [result, setResult] = React.useState<{ run: BranchRunResult; saved: boolean; liveAtStart: number | undefined } | null>(null);
  const [failure, setFailure] = React.useState("");
  const run = React.useRef<BranchRun | null>(null);
  // Cancel works from the first click: while the run's money is still being read no arm has started, and none will.
  const stop = React.useRef<{ cancelled: boolean } | null>(null);
  const cancel = (): void => { if (stop.current) stop.current.cancelled = true; run.current?.cancel(); };
  React.useEffect(() => () => cancel(), []);
  const ruled = !!s.civics, busy = !!progress;
  const minute = chosen ? chosen.minute : moment?.settled ? moment.minute : undefined;
  const offered = delays(kind, window), delay = offered.includes(after) ? after : offered[0] ?? 0;
  const pick = (next: Kind): void => { setKind(next); setAfter(delays(next, window)[0] ?? 0); };
  const end = minute === undefined ? "" : later(minute, window + 60);
  const input = minute === undefined ? undefined : { kind, team, person, minute, until: end, credit, after: delay, text };
  const start = (): void => {
    if (!input) return;
    setFailure(""); setResult(null);
    setProgress({ arm: "A", trial: 0, tick: 0, of: 1 });
    const liveAtStart = moment?.tick, token = { cancelled: false };
    stop.current = token;
    void (async () => {
      const from = await startingPoint(s.id, banking, chosen, moment);
      if (token.cancelled) throw Error("Cancelled before any arm started.");
      const plan: BranchPlan = { place: team.id, at: from.tick, window: 0, trials, change: changeFor({ ...input, minute: from.minute, until: later(from.minute, window + 60) }),
        ...(shared !== null && { shared: [{ kind: "credit", limit: shared }] }) };
      const started = startBranch(s, plan, setProgress, { worker: branchArmWorker, extraStaff: kind === "staff" ? [person] : [], windowMinutes: window, live: from.live,
        ...(from.money && { salesOf: branchSalesSpec, money: from.money }) });
      run.current = started;
      const done = await started.result;
      if (done.refused) throw Error(done.refused);
      setResult({ run: done, saved: from.saved, liveAtStart });
    })().catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
      .finally(() => { setProgress(null); run.current = null; if (stop.current === token) stop.current = null; });
  };
  if (result) return <BranchResults s={s} team={team} result={result.run} liveTick={moment?.tick} liveAtStart={result.liveAtStart} saved={result.saved} onBack={() => setResult(null)} />;
  const name = s.people.find((p) => p.id === person)?.name ?? "";
  const tile = (id: Kind, icon: Parameters<typeof ChangeTile>[0]["icon"], title: string, hint: string, disabled = false): React.JSX.Element => (
    <ChangeTile id={id} icon={icon} title={title} hint={hint} picked={kind === id} disabled={disabled || busy} onPick={() => pick(id)} />
  );
  const active = activeLabel(kind, team, name, credit, delay);
  const when = chosen ? "Saved · " + hhmm(chosen.minute) + " · tick " + chosen.tick : !moment ? "Play the run to pick a moment" : !moment.settled ? "Pause the run to branch from now"
    : minute === undefined ? "Waiting for the paused frame" : "Now · " + hhmm(minute) + " · tick " + moment.tick;
  const ready = minute !== undefined && (chosen !== null || !!moment?.settled) && (kind !== "staff" || !!person) && (kind !== "message" || !!text.trim());
  return (
    <PanelBody label={team.name + " what if"}>
      <StepBar step={step} onStep={setStep} disabled={busy} />
      {step === "moment" && <>
        <BranchMoments s={s} team={team} moment={moment} banking={banking} chosen={chosen} busy={busy} when={when} onChoose={setChosen} />
        <button type="button" className="v33-branch-start" data-v33-branch="next" onClick={() => setStep("arms")}>Next: the two arms<Icon name="right" /></button>
      </>}
      {step === "arms" && <>
        <ArmCards shared={shared === null ? 0 : 1} active={active} />
        <section className="v33-branch-shared" aria-label="In both A and B" data-v33-branch="shared">
          <small className="v33-visits-label">In both A & B</small>
          {shared === null ? (
            <button type="button" className="v33-row" disabled={!banking || busy} data-v33-branch-shared="add" onClick={() => setShared(designLimit)}>
              <i><Icon name="credit" /></i><span><b>Add a credit limit to both</b><small>{banking ? "Holds a Banking setting equal in A and B" : "Needs Banking"}</small></span>
            </button>
          ) : <>
            <CreditField label="Banking credit limit" value={shared} disabled={busy} onChange={setShared} />
            <button type="button" className="v33-row" disabled={busy} data-v33-branch-shared="remove" onClick={() => setShared(null)}><span><b>Remove from both</b></span></button>
          </>}
        </section>
        <small className="v33-visits-label">Only arm B changes</small>
        <div className="v33-whatif-picks" role="group" aria-label="Arm B changes">
          {tile("staff", "people", "Extra worker", candidates.length ? "One more person on shift" : "Nobody to add", !candidates.length || isHousehold(team))}
          {tile("close", "clock", "Closes early", ruled ? "A rule shuts " + team.name : "Needs a government", !ruled)}
          {tile("home", "home", "Everyone home", ruled ? "A rule keeps people home" : "Needs a government", !ruled)}
          {tile("credit", "credit", "Credit limit", banking ? "A Banking setting for everyone" : "Needs Banking", !banking)}
          {tile("message", "newspaper", "Bulletin", "City TV to every home; reposts are not measured")}
          <ChangeTile id="weather" icon="cloud" title="Weather" hint="A run's weather is not an input a branch can change" picked={false} disabled onPick={() => undefined} />
        </div>
        {kind === "staff" && (
          <label className="v33-branch-field">
            <span>Who works the extra shift</span>
            <select value={person} disabled={busy} onChange={(event) => setPerson(event.target.value)}>
              {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {kind === "credit" && <CreditField label="Arm B's credit limit" value={credit} disabled={busy} onChange={setCredit} />}
        {kind === "message" && (
          <label className="v33-branch-field">
            <span>{"Bulletin text (" + text.length + " of " + MAX_TEXT + ")"}</span>
            <textarea value={text} maxLength={MAX_TEXT} rows={3} disabled={busy} data-v33-branch="bulletin" onChange={(event) => setText(event.target.value)} />
          </label>
        )}
        {offered.length > 0 && (
          <fieldset className="v33-branch-options" data-v33-branch="delay"><legend>{kind === "message" ? "Airs" : "Starts"}</legend>
            {offered.map((d) => <button key={d} type="button" aria-pressed={delay === d} disabled={busy} onClick={() => setAfter(d)}>{d === 0 ? "At the moment" : "After " + length(d)}</button>)}
          </fieldset>
        )}
        {input && <p className="v33-branch-note" data-v33-branch="change">{describe(input, name, shared)}</p>}
        <button type="button" className="v33-branch-start" data-v33-branch="next" onClick={() => setStep("measure")}>Next: what to measure<Icon name="right" /></button>
      </>}
      {step === "measure" && <>
        <Measures money={banking} />
        <div className="v33-branch-options">
          <fieldset><legend>Compare for</legend>
            {WINDOWS.map((w) => <button key={w} type="button" aria-pressed={window === w} disabled={busy} onClick={() => setWindow(w)}>{length(w)}</button>)}
          </fieldset>
          <fieldset><legend>Pairs of runs</legend>
            {TRIALS.map((t) => <button key={t} type="button" aria-pressed={trials === t} disabled={busy} onClick={() => setTrials(t)}>{t === 1 ? "1 pair" : t + " pairs"}</button>)}
          </fieldset>
        </div>
        <p className="v33-branch-note" data-v33-branch="summary">{when + ". B: " + active + (shared === null ? "" : ". Both: credit limit " + shared) + "."}</p>
        {failure && <p className="v33-flow-note" role="alert" data-v33-branch="refused"><Icon name="alert" />{failure}</p>}
        {progress ? (
          <div className="v33-branch-progress" role="status" aria-live="polite" data-v33-branch="running">
            <span>{"Running arm " + (progress.arm === "control" ? "A again (control)" : progress.arm) + (trials > 1 ? ", pair " + (progress.trial + 1) : "")}</span>
            <progress max={progress.of} value={progress.tick} />
            <button type="button" className="v33-row" data-v33-branch="cancel" onClick={cancel}><span><b>Cancel</b></span></button>
          </div>
        ) : (
          <button type="button" className="v33-branch-start" disabled={!ready} data-v33-branch="start" onClick={start}>
            Start both paths<Icon name="right" />
          </button>
        )}
      </>}
    </PanelBody>
  );
}

/** The tick the arms start from and what they are checked against, read now; throws the reason it cannot be used. */
async function startingPoint(projectId: string, banking: boolean, chosen: BranchMoment | null, moment: ReturnType<typeof useMoment>): Promise<From> {
  // The run's identity and money come from the run itself, never from a replay.
  const current = await readLiveMoney(projectId);
  if (chosen) {
    const block = momentBlock(chosen, current?.run, banking);
    if (block) throw Error(block);
    return { tick: chosen.tick, minute: chosen.minute, live: { tick: chosen.tick, digest: chosen.digest }, money: banking ? chosen.money : undefined, saved: true };
  }
  if (!moment?.settled || moment.minute === undefined) throw Error("Pause the run to branch from now.");
  if (!moment.live) throw Error("The paused frame holds no one to check the arms against, so this moment cannot be branched.");
  if (banking && current === null) throw Error("The run's money could not be read, so the arms cannot open on it. Play the run, pause it, then try again.");
  if (banking && current && current.tick !== moment.tick) throw Error("The run's money is from tick " + current.tick + " and the run stands at tick " + moment.tick + ". Pause again, then try again.");
  return { tick: moment.tick, minute: moment.minute, live: moment.live, money: banking ? current ?? undefined : undefined, saved: false };
}
