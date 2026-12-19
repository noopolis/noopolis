// V33 Civic / Government Docked Sheet. It opens on the hub (CivicHub: government models, how laws pass, the
// constitution); its rows open the editors: governance chain, constitution summary, town hall seating, the
// plain-word rulebook, roles and permissions, and scheduled changes. Each change saves immediately and a playing
// city carries on with the updated rules.
import * as React from "react";
import { civicIdFrom, civicRoles, clockTime, ruleSentence, saveCivics, startingCivics, weekdayName, weekdayOf, type Society } from "@noopolis/model";
import { Action, Icon, PanelHeader } from "@noopolis/ui/react";
import { liveMoment, onLiveFrame } from "../shared/index.ts";
import { AgendaEditor } from "./AgendaEditor.tsx";
import { CivicHub, type CivicSection } from "./CivicHub.tsx";
import { summarizeCivicSheet } from "./civic-sheet.ts";
import { RoleEditor } from "./RoleEditor.tsx";
import { RuleEditor, type Later } from "./RuleEditor.tsx";
import { SeatEditor } from "./SeatEditor.tsx";
import { closablePlaces, draftOf, effectPreview, newDraft, ruleText, touched, type RuleDraft, type RuleKind } from "./rule-drafts.ts";

export interface GovernmentPanelProps {
  project: Society;
  // Where it opens: "seat", a rule kind to start ("quiet", "closing", "words"), else ("start" or none) the hub.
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
  return <section className="civic-panel-section v33-civic-card" aria-label="Rules">
    <div className="v33-civic-section-head">
      <h3>Rules</h3>
      <span className="v33-civic-badge">{rules.length}</span>
    </div>
    {moment && <p className="civic-hint">In the city now: {weekdayName(weekdayOf(moment.day))} {clockTime(moment.minute)}.</p>}
    {!rules.length && <p className="civic-hint">No rules yet. Start with one of these:</p>}
    <ol className="civic-rules" aria-label="Rulebook">{rules.map((rule, index) => <li key={rule.id} aria-label={"Rule " + rule.title}>
        <div className="civic-rule-head"><b>{rule.title}</b> <small className="civic-version">version {rule.version}</small></div>
        <p>{ruleSentence(rule, roles)}</p>
        {rule.effect && <p className="civic-hint">{effectPreview(rule, touched(project, rule))}</p>}
        <div className="civic-row">
          <button type="button" className="button quiet" onClick={() => setEditing({ index, draft: draftOf(rule) })}>Change</button>
          <button type="button" className="button quiet" aria-label={"Remove rule " + rule.title} onClick={() => remove(index)}>Remove</button>
        </div>
      </li>)}</ol>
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
  // "all" (the outline's Open government and rules) shows every editor with nothing picked.
  const [section, setSection] = React.useState<CivicSection | "all" | null>(() =>
    (start === "seat" ? "seat" : isKind(start) ? "rules" : start === "all" ? "all" : null));
  React.useEffect(() => {
    const root = scroll.current;
    if (!section || section === "all") return;
    if (section === "seat") root?.querySelector<HTMLElement>("select")?.focus();
    else root?.querySelector<HTMLElement>(section === "roles" ? ".v33-civic-roles > summary" : '[aria-label="Rules"] button')?.focus();
    root?.querySelector<HTMLElement>(section === "roles" ? ".v33-civic-roles" : section === "rules" ? '[aria-label="Rules"]' : "select")
      ?.scrollIntoView({ block: "nearest" });
  }, [section]);
  const summary = summarizeCivicSheet(project);

  if (!section) return <aside className="inspector v33-sheet government-panel" data-v33-sheet="civic" data-v33-view="hub" role="region" aria-labelledby="government-title">
    <PanelHeader className="v33-sheet-head has-back" title="Change government model" subtitle={summary.subtitle} titleId="government-title"
      avatar={<Action action="close-government" label="Close government and rules" icon="left" only className="v33-sheet-back" />} />
    <div className="government-scroll" ref={scroll}>
      <CivicHub project={project} open={setSection} />
    </div>
    <footer className="v33-civic-foot">
      <button type="button" className="v33-cta-btn" data-civic-nav="rules" onClick={() => setSection("rules")}>Compose a constitution ›</button>
    </footer>
  </aside>;

  return <aside className="inspector v33-sheet government-panel" data-v33-sheet="civic" data-v33-view={section} role="region" aria-labelledby="government-title">
    <PanelHeader className="v33-sheet-head has-back" title="Government and rules" subtitle={summary.subtitle} titleId="government-title"
      avatar={<button type="button" className="v33-sheet-back" aria-label="Back to Change government model" title="Back to Change government model"
        onClick={() => setSection(null)}><Icon name="left" /></button>}>
      <Action action="close-government" label="Close government and rules" icon="x" only />
    </PanelHeader>
    <div className="government-scroll" ref={scroll}>
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="v33-chain" aria-label="Governance structure">
        {summary.chain.map((step) => (
          <span key={step.detail} className="v33-chain-node">
            <Icon name={step.icon} />
            <strong className="t-clip" title={step.label}>{step.label}</strong>
            <small>{step.detail}</small>
          </span>
        ))}
      </div>

      <div className="v33-spec-list" aria-label="Constitution summary">
        {summary.specs.map((spec) => (
          <div key={spec.key} className="v33-spec-row is-static">
            <span className="v33-spec-key">{spec.key}</span>
            <strong className="v33-spec-val">{spec.value}</strong>
          </div>
        ))}
      </div>

      <div className="v33-civic-card">
        <SeatEditor project={project} apply={apply} />
      </div>
      <Rules project={project} apply={apply} start={start} />
      <details className="civic-panel-section v33-civic-details v33-civic-roles" open={section === "roles" || undefined}>
        <summary><span>Roles and permissions</span><small>{summary.roleCount}</small></summary>
        <RoleEditor project={project} apply={apply} />
      </details>
      <details className="civic-panel-section v33-civic-details">
        <summary><span>Scheduled changes</span><small>{summary.agendaCount}</small></summary>
        <AgendaEditor project={project} apply={apply} />
      </details>
    </div>
  </aside>;
}
