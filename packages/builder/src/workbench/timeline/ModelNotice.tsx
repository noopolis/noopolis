// Said at Play: agents with an LLM body think only on a model set up in Settings > Providers. Without one they stand
// still, so the clock offers to set one up, or to run them on rules for now. With no model at all, it says plainly
// that everyone runs on rules: they keep their daily routine but do not talk or make choices of their own. Where people
// decide for themselves it says that instead, since no model is asked.
import * as React from "react";
import { agentBody, isSimulation, ownChoice, setAgentMind, type Society } from "@noopolis/model";
import { Action, Icon } from "@noopolis/ui/react";
import { editProject, needsModel, openProvidersAt, useConfiguredModels } from "../shared/index.ts";

const dismissed = new Set<string>();

export function ModelNotice({ project, running }: { project: Society; running: boolean }): React.JSX.Element | null {
  const models = useConfiguredModels();
  const [, setShown] = React.useState(0);
  const waiting = project.people.filter((person) => needsModel(project, person));
  const dismiss = (): void => { dismissed.add(project.id); setShown((n) => n + 1); };
  const close = <button type="button" className="icon-btn" aria-label="Dismiss" title="Dismiss" onClick={dismiss}><Icon name="x" /></button>;
  if (!running || dismissed.has(project.id)) return null;
  if (ownChoice(project)) return (
    <div className="live-model-notice" data-tone="info" role="status">
      <p><Icon name="people" /><span><b>People decide for themselves:</b> each one chooses what to do and say from their own needs, habits, ties and what they notice. Open a person to see why. No model is needed.</span></p>
      <div className="live-model-actions">{close}</div>
    </div>
  );
  const onRules = project.people.filter((person) => agentBody(project, person) === "mechanical");
  if (project.civics?.hearing && onRules.length === project.people.length) return (
    <div className="live-model-notice" data-tone="info" role="status">
      <p>Rules-based hearing. Members use tagged memories and individual thresholds. See Session for votes and visits.</p>
      {close}
    </div>
  );
  if (!waiting.length && !models.length && isSimulation(project) && onRules.length) return (
    <div className="live-model-notice" data-tone="info" role="status">
      <p><Icon name="people" /><span><b>{onRules.length === project.people.length ? "Everyone runs" : onRules.length + " of " + project.people.length + " agents run"} on rules:</b> they keep their daily routine but do not talk or make choices of their own. Set up a model to let them think.</span></p>
      <div className="live-model-actions">
        <Action action="app-settings" id="providers" label="Set up a model" className="button ink" />
        {close}
      </div>
    </div>
  );
  if (!waiting.length) return null;
  const names = waiting.slice(0, 3).map((person) => person.name).join(", ") + (waiting.length > 3 ? " and " + (waiting.length - 3) + " more" : "");
  const toRules = (): void => editProject((society) => {
    const ids = new Set(waiting.map((person) => person.id));
    for (const person of society.people) if (ids.has(person.id)) setAgentMind(person, { body: "mechanical" });
    return waiting.length === 1 ? waiting[0]?.name + " runs on rules." : waiting.length + " agents run on rules.";
  });
  return (
    <div className="live-model-notice" role="status">
      <p><Icon name="alert" /><span><b>{waiting.length === 1 ? "1 agent needs a model" : waiting.length + " agents need a model"}</b> to think: {names}. Configure one in the Providers tab (you can at least install a local browser model).</span></p>
      <div className="live-model-actions">
        <Action action="app-settings" id="providers" label="Open Providers" className="button ink" onClick={() => openProvidersAt("browser")} />
        <button type="button" className="button outline" onClick={toRules}>Run them on rules</button>
        {close}
      </div>
    </div>
  );
}
