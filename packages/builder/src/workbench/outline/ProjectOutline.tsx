// The project outline: the world the open project runs in (a world preset first, which sets layout and skin in one
// click, then layout, skin and behavior on their own, all from the registries, with one line on what the behavior
// changes: travel modes and corridor rules), and everything its
// simulation contains (organizations, teams, households, agents, places, transport) with counts. Rows focus their
// node; groups and agents rename in place; an organization is removed after an in-panel confirmation, with undo.
import * as React from "react";
import {
  behaviorSummary, corridorRuleLines, organizationRemoval, projectBehavior, projectOutline, removeOrganization, renameNode, resolvedSkin,
  restoreSociety, sceneLayout, validateSociety, type BehaviorSettings, type OrganizationRemoval, type OutlineItem, type OutlineKind, type Society,
} from "@noopolis/model";
import { Action, Icon } from "../../ui/components.ts";
import { behaviors, blueprints, dressingOf, layouts, skins, word } from "../../worlds/contract/index.ts";
import { WorldCover, type ViewState } from "../shared/index.ts";
import { OutlineRows } from "./OutlineTree.tsx";

export type OutlineAction = (name: string, id?: string, options?: { target?: string }) => unknown;

export interface ProjectOutlineProps {
  project: Society;
  ui: ViewState;
  onAction: OutlineAction;
  // Saves the edited project and restarts the live session from it.
  persist(): void;
  // Sections another feature renders under the look, such as the government; the app hands them in.
  sections?: React.ReactNode;
}

const titles: Readonly<Record<OutlineKind, string>> = {
  organization: "organization", team: "team", household: "household", agent: "agent", place: "place", transport: "transport",
};
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface Undo { snapshot: Society; name: string }

// The project's effective behavior, or none while it names a preset the Library lacks (validation reports that).
function effectiveBehavior(project: Society): BehaviorSettings | undefined {
  try {
    return projectBehavior(project, behaviors.preset);
  } catch {
    return undefined;
  }
}

export function ProjectOutline({ project, ui, onAction, persist, sections: slots }: ProjectOutlineProps): React.JSX.Element {
  const [pending, setPending] = React.useState<OrganizationRemoval | null>(null);
  const [undo, setUndo] = React.useState<Undo | null>(null);
  const [notice, setNotice] = React.useState("");
  const [error, setError] = React.useState("");
  const skin = resolvedSkin(project), definition = skins.get(skin), dressing = dressingOf(definition);
  const layout = sceneLayout(project), engine = definition?.engine;
  const sections = projectOutline(project);
  const heading = (kind: OutlineKind): string =>
    kind === "transport" ? "Transport systems" : capital(word(dressing, titles[kind])) + "s";
  const sameEngine = skins.all.filter((candidate) => candidate.engine === engine);
  const otherEngines = skins.all.filter((candidate) => candidate.engine !== engine);
  const sameLayouts = layouts.forEngine(engine), otherLayouts = layouts.all.filter((candidate) => candidate.engine !== engine);
  const behavior = effectiveBehavior(project), rules = behavior && behaviorSummary(behavior);

  function rename(id: string, name: string): boolean {
    try {
      renameNode(project, id, name);
      setError("");
      persist();
      return true;
    } catch (failure) {
      setError(message(failure));
      return false;
    }
  }
  function ask(item: OutlineItem): void {
    try {
      setPending(organizationRemoval(project, item.id));
      setError("");
    } catch (failure) {
      setError(message(failure));
    }
  }
  function remove(plan: OrganizationRemoval): void {
    const snapshot = structuredClone(project);
    try {
      removeOrganization(project, plan.organization.id);
      validateSociety(project);
    } catch (failure) {
      restoreSociety(project, snapshot);
      setError(message(failure));
      return;
    }
    setPending(null);
    setNotice("");
    setUndo({ snapshot, name: plan.organization.name });
    persist();
  }
  function restore(state: Undo): void {
    restoreSociety(project, state.snapshot);
    setUndo(null);
    setNotice(state.name + " is back in the simulation.");
    persist();
  }

  return <aside className="project-outline" aria-label="Project outline" data-skin={skin} data-layout={layout} data-behavior={project.behavior ?? ""}>
    <header className="outline-bar">
      <b>Outline</b>
      <Action action="outline" label="Close outline" icon="x" only />
    </header>
    <div className="outline-scroll">
      <section className="outline-look" aria-label="World">
        <div className="outline-cover"><WorldCover key={skin + "/" + layout + "/" + project.teams.length + "/" + project.people.length} project={project} kind={skin}
          label={project.name + " in the " + (definition?.name ?? skin) + " skin"} /></div>
        <label className="outline-choice outline-preset">
          <span>World preset</span>
          <select aria-label="World preset" value={project.blueprint ?? ""}
            onChange={(event) => event.currentTarget.value && onAction("apply-blueprint", event.currentTarget.value, { target: project.id })}>
            <option value="">Custom</option>
            {blueprints.all.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
          </select>
        </label>
        <label className="outline-choice">
          <span>Layout</span>
          <select aria-label="Layout" value={layout} onChange={(event) => onAction("set-layout", event.currentTarget.value, { target: project.id })}>
            <optgroup label="Laid out by this skin's engine">
              {sameLayouts.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
            </optgroup>
            <optgroup label="Another engine (changes the skin)">
              {otherLayouts.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
            </optgroup>
          </select>
        </label>
        <label className="outline-choice">
          <span>Skin (looks only)</span>
          <select aria-label="Skin" value={skin} onChange={(event) => onAction("apply-skin", event.currentTarget.value, { target: project.id })}>
            <optgroup label="Dresses this layout">
              {sameEngine.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
            </optgroup>
            <optgroup label="Lays the world out again">
              {otherEngines.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
            </optgroup>
          </select>
        </label>
        {layout !== skin && <p className="outline-note">{definition?.name} looks on the {layouts.get(layout)?.name} layout.</p>}
        <label className="outline-choice">
          <span>Behavior</span>
          <select aria-label="Behavior" value={project.behavior ?? ""} onChange={(event) => onAction("set-behavior", event.currentTarget.value)}>
            {behaviors.choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {behavior && rules && <p className="outline-note outline-rules" title={corridorRuleLines(behavior).join("\n")}>{rules}</p>}
      </section>
      {slots}
      {error && <p className="outline-error" role="alert">{error}</p>}
      {pending && <section className="outline-confirm" role="group" aria-label={"Remove " + pending.organization.name}>
        <h3>Remove {pending.organization.name}?</h3>
        <p>{pending.summary}</p>
        <div className="outline-confirm-actions">
          <button type="button" className="button danger" onClick={() => remove(pending)}>Remove organization</button>
          <button type="button" className="button" onClick={() => setPending(null)}>Cancel</button>
        </div>
      </section>}
      {(undo || notice) && <div className="outline-undo" role="status">
        {undo ? <><span>Removed {undo.name}.</span>
          <button type="button" className="button" onClick={() => restore(undo)}><Icon name="undo" />Undo</button></> : <span>{notice}</span>}
      </div>}
      {sections.map((section) => <details key={section.kind} className="outline-section" data-section={section.kind}
        open={section.kind !== "agent" && section.kind !== "household"}>
        <summary><span>{heading(section.kind)}</span><span className="outline-count">{section.items.length}</span></summary>
        {section.items.length
          ? <OutlineRows items={section.items} selected={ui.selected} onRename={rename} onRemove={ask} />
          : <p className="outline-empty">None in this world.</p>}
      </details>)}
    </div>
  </aside>;
}
