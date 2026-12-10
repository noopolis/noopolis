// Said at Play: agents with an LLM body think only on a model set up in Settings > Providers. Without one they stand
// still, so the clock offers to set one up, or to run them on rules for now.
import * as React from "react";
import { setAgentMind, type Society } from "@noopolis/model";
import { Action, Icon } from "@noopolis/ui/react";
import { editProject, needsModel, useConfiguredModels } from "../shared/index.ts";

const dismissed = new Set<string>();

export function ModelNotice({ project, running }: { project: Society; running: boolean }): React.JSX.Element | null {
  useConfiguredModels();
  const [, setShown] = React.useState(0);
  const waiting = project.people.filter((person) => needsModel(project, person));
  if (!running || !waiting.length || dismissed.has(project.id)) return null;
  const names = waiting.slice(0, 3).map((person) => person.name).join(", ") + (waiting.length > 3 ? " and " + (waiting.length - 3) + " more" : "");
  const onRules = (): void => editProject((society) => {
    const ids = new Set(waiting.map((person) => person.id));
    for (const person of society.people) if (ids.has(person.id)) setAgentMind(person, { body: "mechanical" });
    return waiting.length === 1 ? waiting[0]?.name + " runs on rules." : waiting.length + " agents run on rules.";
  });
  return (
    <div className="live-model-notice" role="status">
      <p><Icon name="alert" /><span><b>{waiting.length === 1 ? "1 agent needs a model" : waiting.length + " agents need a model"}</b> to think: {names}. Until then they stand still.</span></p>
      <div className="live-model-actions">
        <Action action="app-settings" id="providers" label="Set up a model" className="button ink" />
        <button type="button" className="button outline" onClick={onRules}>Run them on rules</button>
        <button type="button" className="icon-btn" aria-label="Dismiss" title="Dismiss"
          onClick={() => { dismissed.add(project.id); setShown((n) => n + 1); }}><Icon name="x" /></button>
      </div>
    </div>
  );
}
