// The government and its rulebook: who governs and where, the rules in force at the start (each in the ADICO
// grammar with its sentence) and the agenda of changes and violation reports the run plays.
import * as React from "react";
import {
  civicIdFrom, civicRoles, governmentPlaceKinds, holders, lawHistory, ruleSentence, saveCivics, startingCivics,
  type Civics, type LawChange, type RuleText, type Society,
} from "@noopolis/model";
import { modal } from "../shared/index.ts";
import type { Box } from "./controls.tsx";
import { NumberField, Pick, Text } from "./controls.tsx";
import { RuleForm, type Schedule } from "./RuleForm.tsx";

const blankRule: RuleText = { id: "", title: "", attributes: [], deontic: "must", aim: "", conditions: "", orElse: "" };
const verbs: Readonly<Record<LawChange["kind"], string>> = { enact: "enacts", amend: "amends", repeal: "repeals", report: "reports a violation of" };

interface Editing { index: number | null; rule: RuleText }

function Rulebook({ project, draft }: { project: Society; draft: Box<Civics> }): React.JSX.Element {
  const [civics, setCivics] = React.useState(draft.current);
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const [item, setItem] = React.useState({ kind: "repeal", ruleId: "", tick: 1, by: "", note: "" });
  const update = (next: Civics) => { draft.current = next; setCivics(next); };
  const roles = civicRoles({ civics });
  const scoped = { ...project, civics };
  const lawmakers = holders(scoped, "enact"), officers = holders(scoped, "enforce");
  const halls = project.teams.filter((team) => governmentPlaceKinds.includes(team.buildingUse ?? ""));
  const name = (id: string) => project.people.find((p) => p.id === id)?.name ?? id;
  const takenRules = () => [...civics.rulebook.rules.map((r) => r.id), ...civics.agenda.flatMap((c) => (c.kind === "enact" ? [c.rule.id] : []))];
  const ruleIds = [...new Set(takenRules())];
  const withId = (rule: RuleText) => (rule.id ? rule : { ...rule, id: civicIdFrom(rule.title, takenRules()) });
  const changeId = (base: string) => civicIdFrom(base, civics.agenda.map((c) => c.id));
  function keep(rule: RuleText): void {
    const index = editing?.index ?? null, rules = [...civics.rulebook.rules];
    const version = index === null ? 1 : rules[index]?.version ?? 1;
    if (index === null) rules.push({ ...withId(rule), version });
    else rules[index] = { ...rule, version };
    update({ ...civics, rulebook: { ...civics.rulebook, rules } });
    setEditing(null);
  }
  function schedule(rule: RuleText, { tick, by }: Schedule): void {
    const fresh = editing?.index === null, text = withId(rule);
    const kind = fresh ? "enact" : "amend";
    update({ ...civics, agenda: [...civics.agenda, { kind, id: changeId(kind + "-" + text.id), tick, by, rule: text }] });
    setEditing(null);
  }
  function addItem(): void {
    const by = item.by || (item.kind === "report" ? officers[0]?.id : lawmakers[0]?.id) || "";
    const ruleId = item.ruleId || ruleIds[0] || "";
    const base = { id: changeId(item.kind + "-" + ruleId), tick: item.tick, by, ruleId };
    update({ ...civics, agenda: [...civics.agenda, item.kind === "report" ? { kind: "report", ...base, note: item.note } : { kind: "repeal", ...base }] });
  }
  let played: ReturnType<typeof lawHistory> = [];
  let problem = "";
  try { played = lawHistory(civics); } catch (error) { problem = error instanceof Error ? error.message : String(error); }
  return <>
    <fieldset className="civic-government"><legend>Government</legend>
      <Pick title="Seat" value={civics.government?.seat ?? ""} onChange={(seat) => {
        const { government, ...rest } = civics;
        update(seat ? { ...rest, government: { name: government?.name ?? project.name + " Council", seat } } : rest);
      }} choices={[["", halls.length ? "No government" : "No city hall in this world"], ...halls.map((t) => [t.id, t.name] as const)]} />
      {civics.government && <Text title="Government name" value={civics.government.name} maxLength={80}
        onChange={(value) => civics.government && update({ ...civics, government: { ...civics.government, name: value } })} />}
      <Text title="Rulebook name" value={civics.rulebook.name} maxLength={80} onChange={(value) => update({ ...civics, rulebook: { ...civics.rulebook, name: value } })} />
    </fieldset>
    <section aria-label="Rules in force at the start">
      <h3>Rules in force at the start</h3>
      {!civics.rulebook.rules.length && <p className="civic-hint">No rules yet.</p>}
      <ol className="civic-rules">{civics.rulebook.rules.map((rule, index) => <li key={rule.id} aria-label={"Rule " + rule.title}>
        <b>{rule.title}</b> <small>v{rule.version}</small><p>{ruleSentence(rule, roles)}</p>
        <div className="civic-row">
          <button type="button" className="button quiet" onClick={() => setEditing({ index, rule })}>Edit</button>
          <button type="button" className="button quiet" onClick={() => update({ ...civics, rulebook: { ...civics.rulebook,
            rules: civics.rulebook.rules.filter((_, i) => i !== index) } })}>Remove</button>
        </div>
      </li>)}</ol>
      {editing ? <RuleForm key={editing.index ?? "new"} rule={editing.rule} roles={roles} lawmakers={lawmakers} fresh={editing.index === null}
        onKeep={keep} onSchedule={schedule} onCancel={() => setEditing(null)} />
        : <button type="button" className="button outline" onClick={() => setEditing({ index: null, rule: blankRule })}>New rule</button>}
    </section>
    <section aria-label="Agenda">
      <h3>Agenda for the run</h3>
      {problem && <p className="form-error" role="alert">{problem}</p>}
      <ol className="civic-agenda">{played.map(({ change, version, rule }) => <li key={change.id}>
        <span>Tick {change.tick} · {name(change.by)} {verbs[change.kind]} {change.kind === "enact" || change.kind === "amend" ? change.rule.title : change.ruleId}
          {change.kind !== "report" && version ? " (v" + version + ")" : ""}</span>
        {rule && change.kind !== "report" && <p>{ruleSentence(rule, roles)}</p>}
        <button type="button" className="button quiet" aria-label={"Remove agenda item " + change.id}
          onClick={() => update({ ...civics, agenda: civics.agenda.filter((c) => c.id !== change.id) })}>Remove</button>
      </li>)}</ol>
      {ruleIds.length > 0 && <fieldset className="civic-schedule"><legend>Schedule a repeal or a violation report</legend>
        <Pick title="Kind" value={item.kind} choices={[["repeal", "Repeal"], ["report", "Report a violation"]]} onChange={(kind) => setItem({ ...item, kind, by: "" })} />
        <Pick title="Rule" value={item.ruleId || ruleIds[0] || ""} choices={ruleIds.map((id) => [id, id] as const)} onChange={(ruleId) => setItem({ ...item, ruleId })} />
        <NumberField title="At tick" value={item.tick} min={0} max={100000} onChange={(tick) => setItem({ ...item, tick })} />
        <Pick title="Made by" value={item.by} onChange={(by) => setItem({ ...item, by })}
          choices={[["", "First who may"], ...(item.kind === "report" ? officers : lawmakers).map((p) => [p.id, p.name] as const)]} />
        {item.kind === "report" && <Text title="Note" value={item.note} onChange={(note) => setItem({ ...item, note })} />}
        <button type="button" className="button outline" onClick={addItem}>Add to the agenda</button>
      </fieldset>}
    </section>
  </>;
}

/** Opens the rulebook editor; a save validates the whole project before it changes. */
export function openRulebookEditor(project: Society, saved: () => void): void {
  const draft: Box<Civics> = { current: structuredClone(project.civics ?? startingCivics(project)) };
  modal("Rulebook", <Rulebook project={project} draft={draft} />, "Save rulebook", () => {
    saveCivics(project, draft.current);
    saved();
  }, null, "civic-dialog");
}
