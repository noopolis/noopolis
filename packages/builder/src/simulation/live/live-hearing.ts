import { generateCameraReports, lawHistory, lawVariable, readAssignedCameraReports, verifyCameraReport,
  type CivicDecision, type Civics, type CouncilHearing, type SimulatedCameraReport, type Society } from "@noopolis/model";
import type { BodyAct } from "./live-acts.ts";
import type { SimEvent, SimSample } from "./live-types.ts";

export const isHearingEvent = (e: SimEvent): boolean => e.kind.startsWith("civic.") || e.kind === "world.act";

export interface HearingInput extends Pick<Society, "people" | "teams"> {
  civics: Civics & { hearing: CouncilHearing };
  decisions: CivicDecision[];
}

type Evidence = CouncilHearing["evidence"][number];

// Only a quoted passage in the contributor's own starting memory can enter the public record.
// The author tags evidence. The mechanical voter does no natural language interpretation.
export function ballot(record: Evidence[], minimum: number) {
  const sources = new Map(record.map(row => [row.excerpt, row.kind]));
  const count = (kind: Evidence["kind"]) => [...sources.values()].filter(k => k === kind).length;
  const need = count("need"), capacity = count("capacity"), objections = count("objection");
  const score = need + capacity - objections;
  return { need, capacity, objections, minimum, score, yes: need > 0 && score >= minimum };
}

export function openHearing(project: HearingInput, move: (acts: BodyAct[]) => void) {
  const { civics, decisions } = project, { hearing, policing } = civics;
  const proposal = decisions.find(d => d.id === "civic." + hearing.proposal);
  if (!proposal || proposal.tick < 4) throw Error("Allow at least four ticks before the council ballot.");
  const history = lawHistory(civics);
  const record: Evidence[] = [];
  const visits = new Map<string, SimulatedCameraReport>();
  const started = new Map<string, number>();
  const seen = new Set<string>();
  const members = new Set(hearing.members.map(m => m.actor));
  let passed = false, requested = false;
  const events: SimEvent[] = [];
  function emit(kind: string, tick: number, actor: string, content: string, value: unknown) {
    events.push({ kind: "civic." + kind, actor, payload: { tick, content, value } });
  }
  function before(tick: number): unknown[] {
    if (tick === 0 || (tick === 2 && requested)) {
      for (const row of hearing.evidence) {
        if (members.has(row.actor) !== (tick === 0)) continue;
        const owner = project.people.find(p => p.id === row.actor);
        if (!owner?.seed?.includes(row.excerpt)) continue;
        record.push(row);
        emit("evidence", tick, row.actor, row.kind + " · " + row.excerpt, row);
      }
    }
    if (tick === 1) {
      for (const { actor, minimum } of hearing.members) {
        const initial = ballot(record, minimum);
        if (initial.yes) continue;
        requested = true;
        emit("question", tick, actor, initial.need ? "What capacity exists for this trial?" : "What establishes the need?", initial);
      }
    }
    if (tick === proposalTick - 1) {
      for (const { actor, minimum } of hearing.members) {
        const own = ballot(record.filter(row => row.actor === actor), minimum);
        const shared = ballot(record, minimum);
        const response = !shared.need ? "No evidence of need" : shared.yes ? "Evidence meets threshold" : "More evidence needed";
        emit("response", tick, actor, response + " · " + shared.score + "/" + minimum,
          { own, shared, heard: record.filter(row => row.actor !== actor).map(row => row.actor) });
      }
    }
    if (tick === proposalTick) {
      let yes = 0;
      for (const { actor, minimum } of hearing.members) {
        const vote = ballot(record, minimum);
        if (vote.yes) yes++;
        emit("vote", tick, actor, (vote.yes ? "Yes" : "No") + " · evidence " + vote.score + "/" + minimum, vote);
      }
      const total = hearing.members.length;
      passed = yes * 2 > total;
      emit("ballot", tick, chair, hearing.proposal + (passed ? " passed " : " failed ") + yes + "/" + total, { yes, total, passed });
    }
    if (!passed) return [];
    return decisions.filter(d => d.tick === tick).map(d => {
      const action = d.choices[0]?.action;
      if (!action) throw Error("Missing law action.");
      return { act_id: "browser-agent:" + d.id, at_tick: tick, actor: d.agent, principal_id: "agent:" + d.agent,
        action: "variable:set", variable: action.variable, value: action.value };
    });
  }
  const proposalTick = proposal.tick, chair = proposal.agent;
  function after({ tick, variables, occupancy }: SimSample, ledger: SimEvent[]) {
    ledger.unshift(...events.splice(0));
    const active = [...civics.rulebook.rules, ...history.flatMap(e => e.rule ? [e.rule] : [])]
      .filter(rule => variables[lawVariable(rule.id)] === rule.version);
    const here = (actor: string, place: string) => occupancy[place]?.includes(actor);
    const present = hearing.activities.filter(plan => here(plan.actor, plan.place));
    for (const plan of present) {
      const { actor, activity, place, destination, leaveAfter } = plan;
      if (!started.has(actor)) {
        started.set(actor, tick);
        emit("activity", tick, actor, activity + " at " + place, { activity, place });
      }
      if (destination && leaveAfter && tick === (started.get(actor) ?? tick) + leaveAfter) {
        move([{ actor, act_id: "change-" + actor, to: destination }]);
        emit("plan", tick, actor, "New destination " + destination, { destination });
      }
    }
    const reports = generateCameraReports(project, active, present.map(plan => ({ ...plan, tick, id: "sighting-" + plan.actor })));
    for (const { officer } of policing?.assignments ?? []) {
      const pending = visits.get(officer);
      if (pending) {
        if (!here(officer, pending.place)) continue;
        const local = present.filter(p => p.place === pending.place).map(({ actor, activity, place }) => ({ actor, activity, place }));
        const result = verifyCameraReport(project, active, officer, pending, { tick, present: local });
        emit("visit", tick, officer, result.outcome + " · " + result.subject + " · " + result.note, result);
        visits.delete(officer);
        continue;
      }
      const report = readAssignedCameraReports(project, officer, reports).find(r => !seen.has(officer + ":" + r.id));
      if (!report) continue;
      seen.add(officer + ":" + report.id);
      visits.set(officer, report);
      emit("dispatch", tick, officer, report.cameraId + " · check " + report.subject + " · " + report.reportedActivity + " at " + report.place, report);
      if (!here(officer, report.place)) move([{ actor: officer, act_id: "visit-" + officer + "-" + tick, to: report.place }]);
    }
    ledger.push(...events.splice(0));
  }
  return { before, after };
}
