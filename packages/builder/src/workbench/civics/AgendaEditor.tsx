// The changes the run plays on its own: a lawmaker repealing a rule, or an officer reporting a violation, at a set
// day and clock time of the run. Each one saves at once; the list is the law history the agenda plays.
import * as React from "react";
import { civicIdFrom, civicRoles, civicRuleIds, holders, lawHistory, lawWhen, ruleSentence, saveCivics, startingCivics, type LawChange, type Society } from "@noopolis/model";
import { Pick, Text, WhenFields } from "./controls.tsx";

const verbs: Readonly<Record<LawChange["kind"], string>> = { enact: "enacts", amend: "amends", repeal: "repeals", report: "reports a violation of" };

export function AgendaEditor({ project, apply }: { project: Society; apply(change: () => void): void }): React.JSX.Element {
  const [item, setItem] = React.useState({ kind: "repeal", ruleId: "", day: 0, time: "12:00", by: "", note: "" });
  const civics = project.civics ?? startingCivics(project);
  const roles = civicRoles(project);
  const lawmakers = holders(project, "enact"), officers = holders(project, "enforce");
  const ruleIds = civicRuleIds(civics);
  const title = (id: string) => civics.rulebook.rules.find((rule) => rule.id === id)?.title ?? id;
  const name = (id: string) => project.people.find((p) => p.id === id)?.name ?? id;
  const save = (agenda: LawChange[]) => apply(() => saveCivics(project, { ...structuredClone(civics), agenda }));
  function add(): void {
    const by = item.by || (item.kind === "report" ? officers[0]?.id : lawmakers[0]?.id) || "";
    const ruleId = item.ruleId || ruleIds[0] || "";
    const base = { id: civicIdFrom(item.kind + "-" + ruleId, civics.agenda.map((c) => c.id)), day: item.day, time: item.time, by, ruleId };
    save([...civics.agenda, item.kind === "report" ? { kind: "report", ...base, note: item.note } : { kind: "repeal", ...base }]);
  }
  let played: ReturnType<typeof lawHistory> = [], problem = "";
  try { played = lawHistory(civics); } catch (error) { problem = error instanceof Error ? error.message : String(error); }
  return <div className="civic-agenda-editor">
    {problem && <p className="form-error" role="alert">{problem}</p>}
    {!played.length && <p className="civic-hint">Nothing scheduled. Changes you make while the city plays take effect at once.</p>}
    <ol className="civic-agenda">{played.map(({ change, version, rule }) => <li key={change.id}>
      <span>{lawWhen(change)} · {civics.hearing ? (change.kind === "enact" ? "Council votes on" : "Conditional expiry of") : name(change.by) + " " + verbs[change.kind]} {change.kind === "enact" || change.kind === "amend" ? change.rule.title : title(change.ruleId)}
        {change.kind !== "report" && version ? " (version " + version + ")" : ""}</span>
      {rule && change.kind !== "report" && <p>{ruleSentence(rule, roles)}</p>}
      <button type="button" className="button quiet" aria-label={"Remove scheduled change " + change.id}
        onClick={() => save(civics.agenda.filter((c) => c.id !== change.id))}>Remove</button>
    </li>)}</ol>
    {ruleIds.length > 0 && <fieldset className="civic-schedule"><legend>Schedule a repeal or a violation report</legend>
      <Pick title="Kind" value={item.kind} choices={[["repeal", "Repeal"], ["report", "Report a violation"]]} onChange={(kind) => setItem({ ...item, kind, by: "" })} />
      <Pick title="Rule" value={item.ruleId || ruleIds[0] || ""} choices={ruleIds.map((id) => [id, title(id)] as const)} onChange={(ruleId) => setItem({ ...item, ruleId })} />
      <WhenFields value={item} onChange={({ day, time }) => setItem({ ...item, day, time })} />
      <Pick title="Made by" value={item.by} onChange={(by) => setItem({ ...item, by })}
        choices={[["", "First who may"], ...(item.kind === "report" ? officers : lawmakers).map((p) => [p.id, p.name] as const)]} />
      {item.kind === "report" && <Text title="Note" value={item.note} onChange={(note) => setItem({ ...item, note })} />}
      <button type="button" className="button outline" onClick={add}>Add to the schedule</button>
    </fieldset>}
  </div>;
}
