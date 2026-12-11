// Government and rules, in a panel beside the city, never over it: the town hall and who governs there, the
// rulebook in plain words, and the role catalog and scheduled changes for those who want them. Each change saves
// at once, and a city that is playing carries on from where it is with the new rules.
import * as React from "react";
import { civicIdFrom, civicRoles, clockTime, ruleSentence, saveCivics, startingCivics, weekdayName, weekdayOf, type Society } from "@noopolis/model";
import { Action, PanelHeader } from "@noopolis/ui/react";
import { liveMoment, onLiveFrame } from "../shared/index.ts";
import { AgendaEditor } from "./AgendaEditor.tsx";
import { RoleEditor } from "./RoleEditor.tsx";
import { RuleEditor, type Later } from "./RuleEditor.tsx";
import { SeatEditor } from "./SeatEditor.tsx";
import { closablePlaces, draftOf, newDraft, ruleText, touched, namesText, type RuleDraft, type RuleKind } from "./rule-drafts.ts";

export interface GovernmentPanelProps {
  project: Society;
  // Where it opens: "seat", a rule kind to start ("quiet", "closing", "words") or the whole panel.
  start?: string | undefined;
  persist(): void;
}

interface Editing { index: number | null; draft: RuleDraft }
const kinds: readonly RuleKind[] = ["quiet", "closing", "words"];
const isKind = (value: string | undefined): value is RuleKind => kinds.some((kind) => kind === value);

/** The live city's day and minute, redrawn as the minute turns while it plays. */
function useLiveMinute(projectId: string): ReturnType<typeof liveMoment> {
  const [moment, setMoment] = React.useState(() => liveMoment(projectId));
  React.useEffect(() => onLiveFrame((id) => {
    const next = id === projectId ? liveMoment(projectId) : undefined;
    if (next) setMoment((old) => (old && old.day === next.day && Math.floor(old.minute) === Math.floor(next.minute) ? old : next));
  }), [projectId]);
  return moment;
}

function Rules({ project, apply, start }: { project: Society; apply(change: () => void): void; start?: string | undefined }): React.JSX.Element {
  const [editing, setEditing] = React.useState<Editing | null>(() => (isKind(start) ? { index: null, draft: newDraft(start, project) } : null));
  const rules = project.civics?.rulebook.rules ?? [];
  const roles = civicRoles(project);
  const places = closablePlaces(project);
  const placeName = (id: string) => places.find(([key]) => key === id)?.[1] ?? id;
  const moment = useLiveMinute(project.id);
  function save(draft: RuleDraft, later?: Later): void {
    apply(() => {
      const civics = structuredClone(project.civics ?? startingCivics(project));
      const index = editing?.index ?? null, old = index === null ? undefined : civics.rulebook.rules[index];
      const id = old?.id ?? civicIdFrom(draft.title, civics.rulebook.rules.map((rule) => rule.id));
      const text = ruleText(draft, id, placeName);
      if (later) {
        // A lawmaker brings it in at that day and time; the agenda plays it and the Laws panel shows it.
        const kind = old ? "amend" : "enact";
        civics.agenda.push({ kind, id: civicIdFrom(kind + "-" + id, civics.agenda.map((c) => c.id)), day: later.day, time: later.time, by: later.by, rule: text });
        saveCivics(project, civics);
        return;
      }
      const changed = !old || JSON.stringify({ ...old, version: 0 }) !== JSON.stringify({ ...text, version: 0 });
      const rule = { ...text, version: (old?.version ?? 0) + (changed ? 1 : 0) };
      if (index === null) civics.rulebook.rules.push(rule);
      else civics.rulebook.rules[index] = rule;
      saveCivics(project, civics);
    });
    setEditing(null);
  }
  const remove = (index: number) => apply(() => {
    const civics = structuredClone(project.civics ?? startingCivics(project));
    civics.rulebook.rules.splice(index, 1);
    saveCivics(project, civics);
  });
  return <section className="civic-panel-section" aria-label="Rules">
    <h3>Rules</h3>
    {moment && <p className="civic-hint">In the city now: {weekdayName(weekdayOf(moment.day))} {clockTime(moment.minute)}.</p>}
    {!rules.length && <p className="civic-hint">No rules yet. Start with one of these:</p>}
    <ol className="civic-rules" aria-label="Rulebook">{rules.map((rule, index) => {
      const people = touched(project, rule);
      return <li key={rule.id} aria-label={"Rule " + rule.title}>
        <div className="civic-rule-head"><b>{rule.title}</b> <small className="civic-version">version {rule.version}</small></div>
        <p>{ruleSentence(rule, roles)}</p>
        {rule.effect && <p className="civic-hint">{people.length ? "Changes the day of " + namesText(people) + "." : "Nobody's day changes yet."}</p>}
        <div className="civic-row">
          <button type="button" className="button quiet" onClick={() => setEditing({ index, draft: draftOf(rule) })}>Change</button>
          <button type="button" className="button quiet" aria-label={"Remove rule " + rule.title} onClick={() => remove(index)}>Remove</button>
        </div>
      </li>;
    })}</ol>
    {editing ? <RuleEditor key={editing.index ?? "new-" + editing.draft.kind} project={project} draft={editing.draft} editing={editing.index !== null}
      onSave={save} onCancel={() => setEditing(null)} />
      : <div className="civic-row civic-templates" role="group" aria-label="Add a rule">
        <button type="button" className="button outline" onClick={() => setEditing({ index: null, draft: newDraft("quiet", project) })}>+ Quiet hours</button>
        <button type="button" className="button outline" onClick={() => setEditing({ index: null, draft: newDraft("closing", project) })}>+ Closing time</button>
        <button type="button" className="button outline" onClick={() => setEditing({ index: null, draft: newDraft("words", project) })}>+ Rule in words</button>
      </div>}
  </section>;
}

export function GovernmentPanel({ project, start, persist }: GovernmentPanelProps): React.JSX.Element {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const [error, setError] = React.useState("");
  const apply = (change: () => void): void => {
    try { change(); setError(""); persist(); redraw(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  };
  const scroll = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { if (start === "seat") scroll.current?.querySelector<HTMLElement>("select")?.focus(); }, [start]);
  return <aside className="inspector government-panel" role="region" aria-labelledby="government-title">
    <PanelHeader title="Government and rules" subtitle={project.name} icon="document" titleId="government-title">
      <Action action="close-government" label="Close government and rules" icon="x" only />
    </PanelHeader>
    <div className="government-scroll" ref={scroll}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <SeatEditor project={project} apply={apply} />
      <Rules project={project} apply={apply} start={start} />
      <details className="civic-panel-section"><summary>Roles and permissions</summary><RoleEditor project={project} apply={apply} /></details>
      <details className="civic-panel-section"><summary>Scheduled changes</summary><AgendaEditor project={project} apply={apply} /></details>
    </div>
  </aside>;
}
