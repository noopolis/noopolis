// One rule in plain words, edited in place beside the city: quiet hours, a closing time, or a rule written out. The
// preview shows the sentence everyone reads and whose day it changes, while you type.
import * as React from "react";
import { civicRoles, holders, populationWeekdays, ruleSentence, weekdayName, type PopulationWeekday, type Society } from "@noopolis/model";
import { Checks, NumberField, Pick, Text } from "./controls.tsx";
import { closablePlaces, namesText, ready, ruleText, touched, type RuleDraft } from "./rule-drafts.ts";

export interface RuleEditorProps {
  project: Society;
  draft: RuleDraft;
  // Saving an existing rule makes its next version.
  editing: boolean;
  // `later` schedules the rule for a lawmaker to bring in at a tick of the session instead of now.
  onSave(draft: RuleDraft, later?: Later): void;
  onCancel(): void;
}

export interface Later { tick: number; by: string }

const deontics = [["must", "must"], ["may", "may"], ["must-not", "must not"]] as const;

function Clock({ title, value, onChange }: { title: string; value: string; onChange(value: string): void }): React.JSX.Element {
  return <label className="field civic-clock"><span>{title}</span>
    <input type="time" aria-label={title} value={value} step={60} required onChange={(e) => e.currentTarget.value && onChange(e.currentTarget.value)} />
  </label>;
}

function Days({ days, onChange }: { days: readonly PopulationWeekday[]; onChange(days: PopulationWeekday[]): void }): React.JSX.Element {
  const toggle = (day: PopulationWeekday) => onChange(days.includes(day) ? days.filter((d) => d !== day) : [...days, day]);
  return <fieldset className="civic-days"><legend>On these days {days.length ? "" : "(every day)"}</legend>
    {populationWeekdays.map((day) => <button key={day} type="button" className="chip" aria-pressed={days.includes(day)} aria-label={weekdayName(day)}
      onClick={() => toggle(day)}>{weekdayName(day).slice(0, 3)}</button>)}
  </fieldset>;
}

export function RuleEditor({ project, draft: start, editing, onSave, onCancel }: RuleEditorProps): React.JSX.Element {
  const [draft, setDraft] = React.useState(start);
  const lawmakers = holders(project, "enact");
  const [later, setLater] = React.useState<Later | null>(null);
  const set = (patch: Partial<RuleDraft>) => setDraft({ ...draft, ...patch });
  const roles = civicRoles(project);
  const places = closablePlaces(project);
  const placeName = (id: string) => places.find(([key]) => key === id)?.[1] ?? id;
  const text = ruleText(draft, "draft", placeName);
  const ok = ready(draft);
  const people = ok ? touched(project, text) : [];
  const kindName = { quiet: "Quiet hours", closing: "Closing time", words: "Rule in words" }[draft.kind];
  return <section className="civic-rule-editor" aria-label={(editing ? "Change rule: " : "New rule: ") + kindName}>
    <h4>{editing ? "Change " + (start.title || "the rule") : "New rule: " + kindName}</h4>
    <Text title="Name of the rule" value={draft.title} maxLength={80} onChange={(title) => set({ title })} />
    {draft.kind === "closing" && <Pick title="Place that closes" value={draft.place} choices={places} onChange={(place) => set({ place })} />}
    {draft.kind === "closing" && <Days days={draft.days} onChange={(days) => set({ days })} />}
    {draft.kind !== "words" && <>
      {draft.kind === "closing" && <label className="choice"><input type="checkbox" checked={draft.allDay} onChange={(e) => set({ allDay: e.currentTarget.checked })} />All day</label>}
      {!draft.allDay && <div className="civic-row">
        <Clock title={draft.kind === "quiet" ? "Home from" : "Closed from"} value={draft.from} onChange={(from) => set({ from })} />
        <Clock title="Until" value={draft.to} onChange={(to) => set({ to })} />
      </div>}
    </>}
    <Checks legend={"Who it applies to" + (draft.attributes.length ? "" : " (everyone)")} values={draft.attributes}
      choices={roles.map((role) => [role.id, role.name] as const)} onChange={(attributes) => set({ attributes })} />
    {draft.kind === "words" && <>
      <Pick title="They" value={draft.deontic} choices={deontics} onChange={(value) => set({ deontic: deontics.find(([key]) => key === value)?.[0] ?? "must" })} />
      <Text title="Do what" value={draft.aim} onChange={(aim) => set({ aim })} placeholder="keep bike lanes clear" />
      <Text title="When and where" value={draft.conditions} onChange={(conditions) => set({ conditions })} placeholder="in residential streets" />
    </>}
    <Text title="Or else (optional)" value={draft.orElse} onChange={(orElse) => set({ orElse })} placeholder="a fine of 20 credits" />
    <output className="civic-preview" aria-label="Preview" aria-live="polite">
      <b>{ok ? ruleSentence(text, roles) : draft.kind === "words" ? "Give the rule a name and say what people do." : "Give the rule a name and its hours."}</b>
      {ok && draft.kind !== "words" && <span>{people.length ? "Changes the day of " + namesText(people) + "." : "Nobody's day changes yet."}</span>}
      {ok && draft.kind === "words" && <span>People read this rule; the city does not enforce it.</span>}
    </output>
    {lawmakers.length > 0 && <fieldset className="civic-when"><legend>When it starts</legend>
      <label className="choice"><input type="radio" name="civic-when" checked={!later} onChange={() => setLater(null)} />Now</label>
      <label className="choice"><input type="radio" name="civic-when" checked={!!later} onChange={() => setLater({ tick: 1, by: lawmakers[0]?.id ?? "" })} />Later in the session</label>
      {later && <div className="civic-row">
        <NumberField title="At tick" value={later.tick} min={0} max={100000} onChange={(tick) => setLater({ ...later, tick })} />
        <Pick title="Made by" value={later.by} choices={lawmakers.map((p) => [p.id, p.name] as const)} onChange={(by) => setLater({ ...later, by })} />
      </div>}
    </fieldset>}
    <div className="civic-row">
      <button type="button" className="button ink" disabled={!ok} onClick={() => onSave(draft, later ?? undefined)}>
        {later ? "Schedule it" : editing ? "Save as a new version" : "Add to the rulebook"}</button>
      <button type="button" className="button quiet" onClick={onCancel}>Cancel</button>
    </div>
  </section>;
}
