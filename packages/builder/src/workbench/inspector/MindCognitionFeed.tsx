// A person's live inner state: what their body is doing now and how it feels, the plan they follow, and the stream of
// private thoughts, surprises, beliefs and dreams as the mind run posts them.
import * as React from "react";
import { agentBody, type Person, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Empty, Icon } from "@noopolis/ui/react";
import { cognitionOf, onCognition, onReplayTick, type CognitionEvent, type CognitionKind, type MindCognition } from "../shared/index.ts";

const KINDS: Record<CognitionKind, { icon: IconName; label: string }> = {
  s2: { icon: "nodes", label: "Private thought" },
  surprise: { icon: "alert", label: "Surprise" },
  belief: { icon: "memory", label: "Belief" },
  plan: { icon: "target", label: "Plan" },
  body: { icon: "vitals", label: "Body" },
  dream: { icon: "moon", label: "Dream" },
  task: { icon: "hand", label: "Task" },
};

/** A person's inner entries at the moment the timeline shows, kept current as they arrive and the timeline moves. */
export function useMindCognition(projectId: string, agent: string): MindCognition {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onCognition(bump), []);
  React.useEffect(() => onReplayTick(bump), []);
  return cognitionOf(projectId, agent);
}

/** Why the stream is empty, in plain words. */
export const quietMind = (society: Society, person: Person): string => agentBody(society, person) === "llm"
  ? "Awake in System 1 — private S2 thoughts, surprises, belief revisions, and tasks will stream here live."
  : "Running on fixed Routine rules — switch to AI model in Decision settings to enable live thoughts and autonomy.";

/** Entries in turn, newest first, each with its kind, the lens behind it and the stance it settled on. */
export function CognitionStream({ person, entries }: { person: Person; entries: readonly CognitionEvent[] }): React.JSX.Element {
  return (
    <ol className="cognition-stream" aria-label={"What goes through " + person.name + "'s mind"}>
      {entries.map((entry) => {
        const { icon, label } = KINDS[entry.kind];
        return (
          <li key={entry.id} className="cognition-row" data-kind={entry.kind}>
            <i><Icon name={icon} /></i>
            <div>
              <div className="cognition-head">
                <b>{label}</b>
                {entry.lens && entry.lens !== "none" && <small className="cognition-lens">{entry.lens}</small>}
                {entry.score !== undefined && <small>{entry.score.toFixed(2)}</small>}
                <time>{entry.time}</time>
              </div>
              {entry.title && entry.title !== label && entry.title !== entry.text && <strong>{entry.title}</strong>}
              <p>{entry.text}</p>
              {entry.stance && <small className="cognition-stance">{"Stance: " + entry.stance}</small>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const line = (entry: CognitionEvent): string => [entry.title, entry.text].filter(Boolean).join(" · ");

export function MindCognitionFeed({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const { entries, activeTask, activePlan, bodyState } = useMindCognition(society.id, person.id);
  // The task and body note stand in the pills and the plan in its card, so the stream holds only what passes through the mind.
  const stream = entries.filter((entry) => entry.kind !== "task" && entry.kind !== "body" && entry.id !== activePlan?.id);
  return (
    <section className="mind-cognition" data-mind-cognition={person.id} aria-label={person.name + "'s live mind"}>
      {(activeTask || bodyState) && (
        <div className="cognition-pills">
          {activeTask && <span className="cognition-pill" data-kind="task" title={"Since " + activeTask.time}><Icon name={KINDS.task.icon} />{line(activeTask)}</span>}
          {bodyState && <span className="cognition-pill" data-kind="body" title={"At " + bodyState.time}><Icon name={KINDS.body.icon} />{bodyState.text}</span>}
        </div>
      )}
      {activePlan && (
        <div className="cognition-plan">
          <small>Active plan</small>
          <b>{activePlan.title}</b>
          {activePlan.text && activePlan.text !== activePlan.title && <p>{activePlan.text}</p>}
        </div>
      )}
      {stream.length > 0 && <CognitionStream person={person} entries={stream} />}
      {entries.length === 0 && !activeTask && !activePlan && !bodyState && <Empty icon="nodes">{quietMind(society, person)}</Empty>}
    </section>
  );
}
