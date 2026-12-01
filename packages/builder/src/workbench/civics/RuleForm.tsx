// One rule in the ADICO grammar, with the sentence it reads as. The rule can go into the opening rulebook or be
// scheduled: an agent who may enact makes the change at a tick of the run.
import * as React from "react";
import { deontics, ruleSentence, type CivicRole, type Person, type RuleText } from "@noopolis/model";
import { Checks, NumberField, Pick, Text } from "./controls.tsx";

export interface Schedule { tick: number; by: string }

export interface RuleFormProps {
  rule: RuleText;
  roles: readonly CivicRole[];
  // Agents who may enact; empty hides scheduling.
  lawmakers: readonly Person[];
  // Whether the rule is new (enact) or already in the code (amend).
  fresh: boolean;
  onKeep(rule: RuleText): void;
  onSchedule(rule: RuleText, when: Schedule): void;
  onCancel(): void;
}

const deonticNames: Readonly<Record<(typeof deontics)[number], string>> = { must: "must", may: "may", "must-not": "must not" };

export function RuleForm({ rule: start, roles, lawmakers, fresh, onKeep, onSchedule, onCancel }: RuleFormProps): React.JSX.Element {
  const [rule, setRule] = React.useState(start);
  const [when, setWhen] = React.useState<Schedule>({ tick: 1, by: lawmakers[0]?.id ?? "" });
  const set = (patch: Partial<RuleText>) => setRule({ ...rule, ...patch });
  const ready = rule.title.trim() !== "" && rule.aim.trim() !== "";
  return <section className="civic-rule-form" aria-label="Rule">
    <Text title="Title" value={rule.title} maxLength={80} onChange={(title) => set({ title })} />
    <Checks legend="Applies to (Attributes; none means everyone)" values={rule.attributes} choices={roles.map((r) => [r.id, r.name] as const)}
      onChange={(attributes) => set({ attributes })} />
    <Pick title="Deontic" value={rule.deontic} choices={deontics.map((d) => [d, deonticNames[d]] as const)}
      onChange={(value) => set({ deontic: deontics.find((d) => d === value) ?? "must" })} />
    <Text title="Aim (the action)" value={rule.aim} onChange={(aim) => set({ aim })} placeholder="keep bike lanes clear" />
    <Text title="Conditions (when and where)" value={rule.conditions} onChange={(conditions) => set({ conditions })} placeholder="after 22:00 in residential streets" />
    <Text title="Or else (the sanction)" value={rule.orElse} onChange={(orElse) => set({ orElse })} placeholder="a fine of 20 credits" />
    <output className="civic-sentence" aria-label="Sentence preview">{ready ? ruleSentence(rule, roles) : "Give the rule a title and an aim."}</output>
    <div className="civic-row">
      <button type="button" className="button outline" disabled={!ready} onClick={() => onKeep(rule)}>{fresh ? "Add to the opening rulebook" : "Save the opening text"}</button>
      <button type="button" className="button quiet" onClick={onCancel}>Cancel</button>
    </div>
    {lawmakers.length > 0 && <fieldset className="civic-schedule"><legend>Or have a lawmaker {fresh ? "enact" : "amend"} it during the run</legend>
      <NumberField title="At tick" value={when.tick} min={0} max={100000} onChange={(tick) => setWhen({ ...when, tick })} />
      <Pick title="Made by" value={when.by} choices={lawmakers.map((p) => [p.id, p.name] as const)} onChange={(by) => setWhen({ ...when, by })} />
      <button type="button" className="button outline" disabled={!ready || !when.by} onClick={() => onSchedule(rule, when)}>
        {fresh ? "Schedule enactment" : "Schedule amendment"}</button>
    </fieldset>}
  </section>;
}
