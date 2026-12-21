// The What if moment step: the paused moment or one saved from this run, the saved moments kept for this project and
// what both arms open on there. Saving reads the run's identity and money from the run at the paused tick; a moment
// that cannot be read whole is not saved.
import * as React from "react";
import type { Society, Team } from "@noopolis/model";
import type { LiveMoney } from "../../simulation/live/index.ts";
import { readLiveMoney } from "../shared/index.ts";
import { SavedMoments, StartingConditions, type Source } from "./BranchMoments.tsx";
import { dropMoment, momentBlock, readMoments, saveMoment, type BranchMoment } from "./branch-moments.ts";
import type { Moment } from "./use-branch-moment.ts";

/** The run's money read at the paused tick, or why it is not there. */
function useRunAt(projectId: string, moment: Moment | null): { money: LiveMoney | undefined; reason: string | undefined } {
  const [read, setRead] = React.useState<{ tick: number; money: LiveMoney | null } | null>(null);
  const tick = moment?.settled ? moment.tick : undefined;
  React.useEffect(() => {
    if (tick === undefined) return;
    let live = true;
    void readLiveMoney(projectId).then((money) => { if (live) setRead({ tick, money }); }, () => { if (live) setRead({ tick, money: null }); });
    return () => { live = false; };
  }, [projectId, tick]);
  if (tick === undefined) return { money: undefined, reason: "Pause the run to save or branch from now" };
  if (read?.tick !== tick) return { money: undefined, reason: "Reading the run at this tick" };
  if (!read.money) return { money: undefined, reason: "The run could not be read here, so this moment cannot be saved" };
  if (read.money.tick !== tick) return { money: undefined, reason: "The run's money is from tick " + read.money.tick + ". Pause again" };
  return { money: read.money, reason: undefined };
}

export function BranchMoments({ s, team, moment, banking, chosen, busy, when, onChoose }: {
  s: Society; team: Team; moment: Moment | null; banking: boolean; chosen: BranchMoment | null; busy: boolean; when: string; onChoose(moment: BranchMoment | null): void;
}): React.JSX.Element {
  const [moments, setMoments] = React.useState<BranchMoment[]>(() => readMoments(s.id));
  React.useEffect(() => setMoments(readMoments(s.id)), [s.id]);
  const at = useRunAt(s.id, moment);
  const [saveError, setSaveError] = React.useState("");
  // A kept choice from another run (a reset since) or one no longer saved is let go, never branched from.
  const run = at.money?.run;
  React.useEffect(() => {
    if (chosen && run !== undefined && momentBlock(chosen, run, banking)) onChoose(null);
  }, [chosen, run, banking, onChoose]);
  const missing = at.reason ?? (!moment?.live || moment.minute === undefined || !moment.present ? "The paused frame is not drawn yet" : undefined);
  const save = (): void => {
    if (missing || !moment?.live || moment.minute === undefined || !moment.present || !at.money) return;
    const saved: BranchMoment = { run: at.money.run, session: at.money.session, tick: moment.tick, minute: moment.minute, digest: moment.live.digest, present: moment.present,
      ...(at.money.banking && { money: at.money }) };
    try { setMoments(saveMoment(s.id, saved)); setSaveError(""); } catch (error) {
      setSaveError("This moment could not be saved in this browser (" + (error instanceof Error ? error.message : String(error)) + "). Nothing was kept.");
    }
  };
  const drop = (gone: BranchMoment): void => {
    try { setMoments(dropMoment(s.id, gone)); } catch (error) { setSaveError("This moment could not be removed (" + (error instanceof Error ? error.message : String(error)) + ")."); }
    if (chosen?.run === gone.run && chosen.tick === gone.tick) onChoose(null);
  };
  const source: Source | undefined = chosen ? { tick: chosen.tick, minute: chosen.minute, present: chosen.present, money: chosen.money, saved: true }
    : moment?.settled && moment.minute !== undefined ? { tick: moment.tick, minute: moment.minute, present: moment.present, money: at.money?.banking ? at.money : undefined, saved: false } : undefined;
  return <>
    <section className="v33-branch-moment" aria-label="Branch moment" data-v33-branch="moment">
      <small className="v33-visits-label">Branch moment</small>
      <b>{when}</b>
      <p>Both arms replay this run from its start on the same seed and must stand where it stood at this tick, then open on its actual money there. Your run and its clock stay as they are.</p>
    </section>
    <SavedMoments moments={moments} run={run} banking={banking} chosen={chosen} canSave={missing} disabled={busy} onSave={save} onChoose={onChoose} onDrop={drop} />
    {saveError && <p className="v33-flow-note" role="alert" data-v33-branch="moment-error">{saveError}</p>}
    {source && <StartingConditions s={s} team={team} source={source} banking={banking} liveTick={moment?.tick} />}
  </>;
}
