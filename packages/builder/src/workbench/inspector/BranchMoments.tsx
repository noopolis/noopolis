// The What if moment step's saved moments and starting conditions (Design-Board v33 whatifmoment): the moments saved
// from this project's run, each usable only in the run it came from, and what both arms open on at the chosen one,
// read from the run itself. What was not read is named as such, never shown as a figure.
import * as React from "react";
import type { Society, Team } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import type { LiveMoney } from "../../simulation/live/index.ts";
import { hhmm } from "./branch-changes.ts";
import { momentBlock, type BranchMoment } from "./branch-moments.ts";

const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);

export interface Source { tick: number; minute: number; present: Record<string, string[]> | undefined; money: LiveMoney | undefined; saved: boolean }

export function StartingConditions({ s, team, source, banking, liveTick }: { s: Society; team: Team; source: Source; banking: boolean; liveTick: number | undefined }): React.JSX.Element {
  const here = source.present?.[team.id], name = (id: string): string => s.people.find((p) => p.id === id)?.name ?? id;
  const money = source.money, till = money?.accounts["place:" + team.id]?.balance;
  const sales = money?.payments.filter((p) => p.tick <= source.tick) ?? [];
  const rows: [string, string][] = [
    ["Clock", hhmm(source.minute) + " · tick " + source.tick + (money ? " · session " + money.session : "")],
    ["At " + team.name, here === undefined ? "Not read: the frame was not drawn" : here.length ? here.map(name).join(", ") : "Nobody inside"],
    ["Till", !banking ? "Banking is not installed" : till === undefined ? "Read from your run when both paths start" : String(till)],
    ["Settled this session", !banking ? "No money moves without Banking" : money ? (sales.length ? plural(sales.length, "sale") + " up to tick " + source.tick : "No sale yet") : "Read from your run when both paths start"],
    ["Your run", source.saved ? "Stays where it is" + (liveTick === undefined ? "" : ", at tick " + liveTick) + ". The arms start from the saved tick." : "Stays paused at this tick while both paths run"],
  ];
  return (
    <section className="v33-branch-start-state" aria-label="Starting conditions" data-v33-branch="conditions">
      <small className="v33-visits-label">Starting conditions in A and B</small>
      <div role="group" aria-label="What both arms open on">
        {rows.map(([label, value]) => <p key={label}><span>{label}</span><b>{value}</b></p>)}
      </div>
    </section>
  );
}

export function SavedMoments({ moments, run, banking, chosen, canSave, disabled, onSave, onChoose, onDrop }: {
  moments: readonly BranchMoment[]; run: string | undefined; banking: boolean; chosen: BranchMoment | null; canSave: string | undefined; disabled: boolean;
  onSave(): void; onChoose(moment: BranchMoment | null): void; onDrop(moment: BranchMoment): void;
}): React.JSX.Element {
  return (
    <section className="v33-branch-saved" aria-label="Saved moments" data-v33-branch="saved-moments">
      <small className="v33-visits-label">Saved moments</small>
      <button type="button" className="v33-row" disabled={disabled || !!canSave} aria-pressed={chosen === null} data-v33-branch-moment="now" onClick={() => onChoose(null)}>
        <i><Icon name={chosen === null ? "check" : "clock"} /></i><span><b>The paused moment</b><small>{canSave ?? "Branch from where your run stands"}</small></span>
      </button>
      <button type="button" className="v33-row" disabled={disabled || !!canSave} data-v33-branch-moment="save" onClick={onSave}>
        <i><Icon name="plus" /></i><span><b>Save this moment</b><small>Kept for this run, after a reload too</small></span>
      </button>
      {moments.length === 0 && <p className="v33-branch-note">No moment saved yet. Pause the run where it matters and save it.</p>}
      {moments.map((moment) => {
        const block = momentBlock(moment, run, banking), key = moment.run + "@" + moment.tick, picked = chosen?.run === moment.run && chosen.tick === moment.tick;
        return (
          <div key={key} className="v33-branch-saved-row" data-v33-branch-saved={moment.tick} data-blocked={!!block}>
            <button type="button" className="v33-row" disabled={disabled || !!block} aria-pressed={picked} onClick={() => onChoose(moment)}>
              <i><Icon name={picked ? "check" : "clock"} /></i><span><b>{hhmm(moment.minute) + " · tick " + moment.tick}</b><small>{block ?? "Session " + moment.session + " of this run"}</small></span>
            </button>
            <button type="button" className="v33-row" disabled={disabled} aria-label={"Remove the moment at tick " + moment.tick} onClick={() => onDrop(moment)}><Icon name="x" /></button>
          </div>
        );
      })}
    </section>
  );
}
