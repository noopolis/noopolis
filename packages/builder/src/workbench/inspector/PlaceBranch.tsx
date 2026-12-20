// A place's What if (Design-Board v33 fork, whatifmoment, whatifarm, whatifboth, whatifsystem, whatifmeasure, staffpair):
// three steps set up the moment (the paused one or one saved from this run), arm B's one change and what both arms
// share, and what they measure; then both arms run from the start of the run on the same seed and the sheet shows what
// each recorded. Each arm must stand for the run at the moment: arm A rebuilds its frame there to the coordinate and
// every arm opens on the run's actual money at that tick; when either fails the branch is refused and shows nothing.
// The live run is not touched: arms run in workers, and a saved moment needs no clock move. The setup is kept as it
// is left (use-branch-setup.ts), so a reload opens it again.
import * as React from "react";
import { isPerson, readBanking, type Society, type Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { buildingChats, movesMoney, pendingTransmissions, placeStaff, startBranch, transmissionMinute, transmissionQueue, type BranchPlan, type BranchProgress, type BranchRun, type BranchRunResult, type LiveMoney,
  type LiveMoment } from "../../simulation/live/index.ts";
import { branchArmWorker, branchSalesSpec, readLiveMoney } from "../shared/index.ts";
import { BranchArmStep } from "./BranchArmStep.tsx";
import { BranchMoments } from "./BranchMomentStep.tsx";
import { BranchResults, type Counted } from "./BranchResults.tsx";
import { BranchMeasures } from "./BranchMeasures.tsx";
import { StepBar } from "./BranchSetup.tsx";
import { activeLabel, changeFor, delays, describe, hhmm, later } from "./branch-changes.ts";
import { momentBlock, type BranchMoment } from "./branch-moments.ts";
import { useMoment } from "./use-branch-moment.ts";
import { draftFrom, TRIALS, useBranchSetup, WINDOWS } from "./use-branch-setup.ts";
import { BranchVariants } from "./BranchVariants.tsx";

const length = (minutes: number): string => (minutes === 1440 ? "1 day" : minutes < 60 ? minutes + " min" : minutes / 60 + (minutes === 60 ? " hour" : " hours"));

/** Where the arms start: the tick, its clock minute, the frame to check arm A against and the run's money there. */
interface From { tick: number; minute: number; live: LiveMoment; money: LiveMoney | undefined; saved: boolean }

export function PlaceBranch({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const moment = useMoment(s.id);
  const staff = React.useMemo(() => placeStaff(s, team.id), [s, team.id]);
  const candidates = React.useMemo(() => s.people.filter((p) => isPerson(p) && !staff.has(p.id) && (p.trips?.length ?? 0) > 0), [s, staff]);
  const chats = React.useMemo(() => buildingChats(s), [s]);
  const banking = movesMoney(s), designLimit = readBanking(s)?.creditLimit ?? 200;
  const rains = s.liveSession?.weather !== false && (s.liveWeather?.mode ?? "climate") === "climate";
  const messages = React.useMemo(() => transmissionQueue(s).map((t) => t.id), [s]);
  const { setup, set, saveError, open } = useBranchSetup(s, team, candidates.map((p) => p.id), chats.map((c) => c.building), messages, designLimit);
  const { step, chosen, kind, person, credit, text, shared, window, trials, channel, building } = setup;
  const [progress, setProgress] = React.useState<BranchProgress | null>(null);
  const [result, setResult] = React.useState<{ run: BranchRunResult; saved: boolean; liveAtStart: number | undefined; counted: Counted } | null>(null);
  const [failure, setFailure] = React.useState("");
  const run = React.useRef<BranchRun | null>(null);
  // Cancel works from the first click: while the run's money is still being read no arm has started, and none will.
  const stop = React.useRef<{ cancelled: boolean } | null>(null);
  const cancel = (): void => { if (stop.current) stop.current.cancelled = true; run.current?.cancel(); };
  React.useEffect(() => () => cancel(), []);
  const busy = !!progress;
  const minute = chosen ? chosen.minute : moment?.settled ? moment.minute : undefined;
  const offered = delays(kind, window), delay = offered.includes(setup.after) ? setup.after : offered[0] ?? 0;
  const name = s.people.find((p) => p.id === person)?.name ?? "";
  const buildingName = chats.find((c) => c.building === building)?.name ?? building;
  // Only a message still to come after the moment can be withheld.
  const pending = React.useMemo(() => (minute === undefined ? [] : pendingTransmissions(s, minute).map((t) => ({ id: t.id,
    name: hhmm(transmissionMinute(t)) + " · " + (t.channel === "chat" ? "Building chat" : "City TV") + " · " + (t.text.length > 40 ? t.text.slice(0, 39) + "…" : t.text) }))), [s, minute]);
  const held = pending.find((m) => m.id === setup.withheld) ?? pending[0];
  const input = minute === undefined ? undefined
    : { kind, team, person, minute, until: later(minute, window + 60), credit, after: delay, text, channel, building, buildingName, withheld: held?.id, withheldName: held?.name, changed: setup.changed };
  const start = (): void => {
    if (!input) return;
    setFailure(""); setResult(null);
    setProgress({ arm: "A", trial: 0, tick: 0, of: 1 });
    const liveAtStart = moment?.tick, token = { cancelled: false }, counted: Counted = { measures: setup.measures, primary: setup.primary, span: setup.span };
    stop.current = token;
    void (async () => {
      const from = await startingPoint(s.id, banking, chosen, moment);
      if (token.cancelled) throw Error("Cancelled before any arm started.");
      const plan: BranchPlan = { place: team.id, at: from.tick, window: 0, trials, change: changeFor({ ...input, minute: from.minute, until: later(from.minute, window + 60) }),
        ...(shared !== null && { shared: [{ kind: "credit", limit: shared }] }), ...(setup.changed === "A" && { changed: "A" as const }) };
      const started = startBranch(s, plan, setProgress, { worker: branchArmWorker, extraStaff: kind === "staff" ? [person] : [], windowMinutes: window, live: from.live,
        ...(from.money && { salesOf: branchSalesSpec, money: from.money }) });
      run.current = started;
      const done = await started.result;
      if (done.refused) throw Error(done.refused);
      setResult({ run: done, saved: from.saved, liveAtStart, counted });
    })().catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)))
      .finally(() => { setProgress(null); run.current = null; if (stop.current === token) stop.current = null; });
  };
  if (result) return <BranchResults s={s} team={team} result={result.run} liveTick={moment?.tick} liveAtStart={result.liveAtStart} saved={result.saved} counted={result.counted} onBack={() => setResult(null)} />;
  const active = activeLabel(kind, team, name, credit, delay, channel, held?.name);
  const when = chosen ? "Saved · " + hhmm(chosen.minute) + " · tick " + chosen.tick : !moment ? "Play the run to pick a moment" : !moment.settled ? "Pause the run to branch from now"
    : minute === undefined ? "Waiting for the paused frame" : "Now · " + hhmm(minute) + " · tick " + moment.tick;
  const ready = minute !== undefined && (chosen !== null || !!moment?.settled) && (kind !== "staff" || !!person) && (kind !== "message" || (!!text.trim() && (channel === "tv" || !!building))) && (kind !== "withhold" || !!held);
  const runs = trials * 2 + 1;
  return (
    <PanelBody label={team.name + " what if"}>
      <StepBar step={step} onStep={(next) => set("step", next)} disabled={busy} />
      {saveError && <p className="v33-branch-note is-warning" role="status" data-v33-branch="draft-error">{saveError}</p>}
      {step === "moment" && <>
        <BranchMoments s={s} team={team} moment={moment} banking={banking} chosen={chosen} busy={busy} when={when} onChoose={(m) => set("chosen", m)} />
        <button type="button" className="v33-branch-start" data-v33-branch="next" onClick={() => set("step", "arms")}>Next: the two arms<Icon name="right" /></button>
      </>}
      {step === "arms" && <BranchArmStep setup={setup} set={set} busy={busy} active={active} change={input && describe(input, name, shared)}
        options={{ team, candidates, chats, banking, ruled: !!s.civics, rains, designLimit, pending, held: held?.id }} onNext={() => set("step", "measure")} />}
      {step === "measure" && <>
        <BranchMeasures setup={setup} set={set} money={banking} busy={busy} />
        <div className="v33-branch-options">
          <fieldset><legend>Compare for</legend>
            {WINDOWS.map((w) => <button key={w} type="button" aria-pressed={window === w} disabled={busy} onClick={() => set("window", w)}>{length(w)}</button>)}
          </fieldset>
          <fieldset><legend>Pairs of runs</legend>
            {TRIALS.map((t) => <button key={t} type="button" aria-pressed={trials === t} disabled={busy} onClick={() => set("trials", t)}>{t === 1 ? "1 pair" : t + " pairs"}</button>)}
          </fieldset>
        </div>
        <p className="v33-branch-note" data-v33-branch="summary">{when + ". " + setup.changed + ": " + active + (shared === null ? "" : ". Both: credit limit " + shared) + "."}</p>
        <p className="v33-branch-note" data-v33-branch="cost-plan">
          {"Runs " + runs + " replays of this run, each from its first tick to the end of the window: A and B for each pair, and A once more as a control."
            + (window === 1440 ? " A window ends with the run's session, so a moment near its end compares less than a day, and the result says so." : "")
            + (runs > 7 || window === 1440 ? " This can take minutes; Cancel stops it and shows nothing." : "")}
        </p>
        {failure && <p className="v33-flow-note" role="alert" data-v33-branch="refused"><Icon name="alert" />{failure}</p>}
        {progress ? (
          <div className="v33-branch-progress" role="status" aria-live="polite" data-v33-branch="running">
            <span>{"Running arm " + (progress.arm === "control" ? "A again (control)" : progress.arm) + (trials > 1 ? ", pair " + (progress.trial + 1) + " of " + trials : "")}</span>
            <progress max={progress.of} value={progress.tick} />
            <button type="button" className="v33-row" data-v33-branch="cancel" onClick={cancel}><span><b>Cancel</b></span></button>
          </div>
        ) : (
          <button type="button" className="v33-branch-start" disabled={!ready} data-v33-branch="start" onClick={start}>
            Start both paths<Icon name="right" />
          </button>
        )}
        <BranchVariants projectId={s.id} place={team.id} draft={draftFrom(setup)} disabled={busy} onOpen={open} />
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
