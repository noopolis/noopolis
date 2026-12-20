// A What if branch's results (Design-Board v33 results, changed, worlddiff, trials, lighta, lightb): both arms side by
// side or one at a time, every figure counted from that arm's run. The history check says whether both arms held the
// same run up to the moment and whether the control arm repeated arm A; the money rows are BranchMoney's and
// each arm's instruments BranchInstruments'.
import * as React from "react";
import { clockTime, type Society, type Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { BranchInstruments } from "./BranchInstruments.tsx";
import { BranchMoney } from "./BranchMoney.tsx";
import { type ArmSummary, type BranchComparison, type BranchResult } from "../../simulation/live/index.ts";

type Tab = "both" | "a" | "b";
const hhmm = (minute: number): string => (Number.isFinite(minute) ? clockTime(((Math.floor(minute) % 1440) + 1440) % 1440) : "?");
const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);

export function changeLabel(result: BranchResult, s: Society): string {
  const change = result.plan.change;
  if (change.kind === "staff") return "+ " + (s.people.find((p) => p.id === change.person)?.name ?? change.person);
  if (change.kind === "street") return change.label;
  if (change.kind === "credit") return "Credit limit " + change.limit;
  return change.rule.title;
}

/** Who someone is in the results: a resident by name, a crowd member by their group. */
const nameOf = (s: Society, id: string): string => s.people.find((p) => p.id === id)?.name ?? (id.includes(".") ? "Visitor from " + id.split(".")[0]!.replace(/-/g, " ") : id);

function headline(c: BranchComparison, team: Team): string {
  if (!c.coverage.complete) return "Incomplete: the arms did not reach the end of the window, so no conclusion is drawn.";
  if (c.identical) return "Both arms ran the same. The change made no difference here.";
  const staffA = c.a.staffing.at(-1)?.staff.length ?? 0, staffB = c.b.staffing.at(-1)?.staff.length ?? 0;
  const visitors = c.b.visitors.length - c.a.visitors.length;
  const parts: string[] = [];
  if (staffA !== staffB) parts.push(staffB + " on shift instead of " + staffA);
  const moved = c.b.entries - c.a.entries;
  if (moved) parts.push(Math.abs(moved) + (moved > 0 ? " more " : " fewer ") + (Math.abs(moved) === 1 ? "entry" : "entries") + " at " + team.name);
  else parts.push("the same " + plural(c.a.entries, "entry", "entries") + " at " + team.name);
  if (visitors && !moved) parts.push(Math.abs(visitors) + (visitors > 0 ? " more " : " fewer ") + (Math.abs(visitors) === 1 ? "visitor" : "visitors"));
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1) + " in this run.";
}

function Chart({ c, tab }: { c: BranchComparison; tab: Tab }): React.JSX.Element {
  const width = 360, height = 120, top = Math.max(1, c.a.series.at(-1) ?? 0, c.b.series.at(-1) ?? 0);
  const line = (series: readonly number[]): string => series.map((value, i) =>
    (i ? "L" : "M") + ((i / Math.max(1, series.length - 1)) * width).toFixed(1) + "," + (height - (value / top) * (height - 8) - 4).toFixed(1)).join("");
  return (
    <figure className="v33-branch-chart" data-v33-branch="chart">
      <svg viewBox={"0 0 " + width + " " + height} role="img" aria-label={"Entries over the window: arm A " + c.a.entries + ", arm B " + c.b.entries}>
        {tab !== "b" && <path d={line(c.a.series)} data-arm="a" />}
        {tab !== "a" && <path d={line(c.b.series)} data-arm="b" />}
      </svg>
      <figcaption>
        {tab !== "b" && <span data-arm="a"><i aria-hidden="true" />A · As it is <b>{c.a.entries}</b></span>}
        {tab !== "a" && <span data-arm="b"><i aria-hidden="true" />B · Changed <b>{c.b.entries}</b></span>}
      </figcaption>
    </figure>
  );
}

const trips = (arm: ArmSummary["goals"]): string => arm.met + " on time · " + arm.late + " late · " + arm.missed + " given up";

function Row({ icon, title, a, b, tab }: { icon: "people" | "clock" | "layers" | "alert" | "check"; title: string; a: string; b: string; tab: Tab }): React.JSX.Element {
  return (
    <div className="v33-branch-row" role="group" aria-label={title}>
      <i><Icon name={icon} /></i>
      <span><b>{title}</b>
        {tab !== "b" && <small data-arm="a">{"A: " + a}</small>}
        {tab !== "a" && <small data-arm="b">{"B: " + b}</small>}
      </span>
    </div>
  );
}

export function BranchResults({ s, team, result, liveTick, onBack }: { s: Society; team: Team; result: BranchResult; liveTick: number | undefined; onBack(): void }): React.JSX.Element {
  const [tab, setTab] = React.useState<Tab>("both");
  const [open, setOpen] = React.useState<"" | "changed" | "first" | "trials">("");
  const first = result.trials[0];
  if (!first) return <PanelBody label="What if results"><p className="v33-flow-note" role="alert">No pair of runs finished.</p></PanelBody>;
  const c = first.comparison, label = changeLabel(result, s);
  const staffAt = (arm: ArmSummary): string => {
    const last = arm.staffing.at(-1);
    return last ? plural(last.staff.length, "person", "people") + " at " + hhmm(last.minute) + " (" + last.staff.map((id) => nameOf(s, id)).join(", ") + ") · " + arm.staffMinutes + " staff-minutes" : "No staff recorded";
  };
  return (
    <PanelBody label="What if results">
      <div className="v33-export-tabs" role="tablist" aria-label="Arms">
        {([["both", "Both"], ["a", "A · As it is"], ["b", "B · " + label]] as const).map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{text}</button>
        ))}
      </div>
      <h3 className="v33-branch-headline" data-v33-branch="headline">{headline(c, team)}</h3>
      <p className={"v33-branch-note" + (c.coverage.complete ? "" : " is-warning")} data-v33-branch="coverage" data-complete={c.coverage.complete}>
        {"Window " + (result.plan.window + " ticks from tick " + result.plan.at) + ". Arm A ran to tick " + c.coverage.a + ", arm B to tick " + c.coverage.b
          + (c.coverage.complete ? ", both reached the end." : " of " + c.coverage.requested + ": counts cover only the ticks both ran.")}
      </p>
      <Chart c={c} tab={tab} />
      <p className="v33-branch-note">{"We count each arrival at the door from " + hhmm(c.a.fromMinute) + " to " + hhmm(c.a.toMinute) + ", staff included. Same seed in both arms."}</p>
      <Row icon="people" title="Staff on shift" a={staffAt(c.a)} b={staffAt(c.b)} tab={tab} />
      <Row icon="clock" title={"Trips to " + team.name} a={trips(c.a.goals)} b={trips(c.b.goals)} tab={tab} />
      <Row icon="layers" title="Trips across the city" a={trips(c.a.cityGoals)} b={trips(c.b.cityGoals)} tab={tab} />
      <Row icon="clock" title={"Still on the way to " + team.name} a={plural(c.a.unfinished, "person", "people") + " at the end"} b={plural(c.b.unfinished, "person", "people") + " at the end"} tab={tab} />
      <BranchMoney s={s} team={team} result={result} tab={tab} />
      {first && <BranchInstruments trial={first} team={team} at={result.plan.at} />}
      <button type="button" className="v33-row" aria-expanded={open === "changed"} data-v33-branch="changed" onClick={() => setOpen(open === "changed" ? "" : "changed")}>
        <i><Icon name="people" /></i><span><b>Whose visit changed?</b></span><small className="v33-row-hint">{plural(c.changed.length, "person", "people")}</small>
      </button>
      {open === "changed" && <ul className="v33-branch-list">{c.changed.length ? c.changed.map((row) => <li key={row.person}>{nameOf(s, row.person) + ": " + plural(row.a, "entry", "entries") + " in A, " + row.b + " in B"}</li>) : <li>No visitor entered a different number of times.</li>}</ul>}
      <button type="button" className="v33-row" aria-expanded={open === "first"} data-v33-branch="first" onClick={() => setOpen(open === "first" ? "" : "first")}>
        <i><Icon name="layers" /></i><span><b>First change in the city</b></span><small className="v33-row-hint">{c.first ? hhmm(c.first.minute) : "None"}</small>
      </button>
      {open === "first" && <ul className="v33-branch-list">{c.first ? [
        ...c.first.moved.slice(0, 6).map((m) => nameOf(s, m.person) + ": " + m.a + " in A, " + m.b + " in B"),
        ...c.first.onlyB.slice(0, 6).map((line) => "Only in B: " + line),
        ...c.first.onlyA.slice(0, 6).map((line) => "Only in A: " + line),
      ].map((line) => <li key={line}>{line}</li>) : <li>The arms never differed in the window.</li>}</ul>}
      <button type="button" className="v33-row" aria-expanded={open === "trials"} data-v33-branch="trials" onClick={() => setOpen(open === "trials" ? "" : "trials")}>
        <i><Icon name="clock" /></i><span><b>Does it repeat?</b></span><small className="v33-row-hint">{plural(result.trials.length, "pair")}</small>
      </button>
      {open === "trials" && <ul className="v33-branch-list">{result.trials.map((trial, i) => (
        <li key={i}>{(i ? "Seed " + (i + 1) : "This run's seed") + ": entries A " + trial.comparison.a.entries + ", B " + trial.comparison.b.entries
          + " · staff at the end A " + (trial.comparison.a.staffing.at(-1)?.staff.length ?? 0) + ", B " + (trial.comparison.b.staffing.at(-1)?.staff.length ?? 0)
          + (trial.comparison.sameHistory ? "" : " · parted before the moment")}</li>
      ))}</ul>}
      <p className={"v33-flow-note" + (c.sameHistory && result.control.identical ? "" : " is-warning")} role="status" data-v33-branch="history">
        <Icon name={c.sameHistory && result.control.identical ? "check" : "alert"} />
        {(c.sameHistory ? "Same history in both arms up to the moment, to the coordinate."
          : "Not a clean fork: the arms parted before the moment, at tick " + c.divergedBefore + ".")
          + (result.control.identical ? " A control run of A matched it on all " + result.control.ticks + " ticks." : " A control run of A did not match it, so these counts are not reliable.")}
      </p>
      <p className={"v33-branch-note" + (liveTick === result.plan.at ? "" : " is-warning")} data-v33-branch="live" data-live-tick={liveTick}>
        {liveTick === result.plan.at ? "Your run held at tick " + liveTick + " while both paths ran." : "Your run moved to tick " + liveTick + " after the branch started at tick " + result.plan.at + "; the arms still start from tick " + result.plan.at + "."}
      </p>
      <p className="v33-branch-note" data-v33-branch="cost">{"Ran " + result.ticks.toLocaleString("en") + " ticks in " + (result.ms / 1000).toFixed(1) + " s."}</p>
      <button type="button" className="v33-row" onClick={onBack}><i><Icon name="left" /></i><span><b>Change the setup</b></span></button>
    </PanelBody>
  );
}
