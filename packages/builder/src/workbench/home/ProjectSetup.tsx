// Steps 2 and 3 of a new simulation: configure its name and start, then review and create it. One card holds the
// start's picture, the name, the kind, a summary, the world and session buttons (each opens its chooser under the card)
// and the step's main button. The state lives here, keyed by kind, so it survives the step from configure to review.
import * as React from "react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon } from "@noopolis/ui/react";
import { Back, reviewId, setupKinds, Steps, type SetupKind, type SetupStep } from "./home-parts.tsx";
import { useSocietyStart, type CreateProject } from "./NewSimulation.tsx";
import { sessionLine, startLine, startSummary, useSessionClock, type SetupStart } from "./setup-start.ts";
import { useTemplateStart } from "./TemplateStart.tsx";

interface SetupProps { data: LibraryWorkspace; kind: SetupKind; step: SetupStep; onCreate: CreateProject }

const SocietySetup = (props: Omit<SetupProps, "kind">): React.JSX.Element =>
  <SetupCard {...props} kind="society" start={useSocietyStart(props.data, props.onCreate)} />;
const TeamSetup = (props: SetupProps & { kind: "team" | "organization" }): React.JSX.Element =>
  <SetupCard {...props} start={useTemplateStart(props.data, props.kind, props.onCreate)} />;

export function ProjectSetup(props: SetupProps): React.JSX.Element {
  const { kind } = props;
  return kind === "society" ? <SocietySetup key={kind} {...props} /> : <TeamSetup key={kind} {...props} kind={kind} />;
}

function SetupCard({ kind, step, start }: SetupProps & { start: SetupStart }): React.JSX.Element {
  const [name, setName] = React.useState("");
  const [open, setOpen] = React.useState<"" | "world" | "session">("");
  const meta = setupKinds.find((each) => each.id === kind) ?? setupKinds[0]!;
  const review = step === "review";
  const title = name.trim() || start.defaultName;
  const noun = meta.name.toLowerCase();
  const toggle = (panel: "world" | "session"): void => setOpen((was) => (was === panel ? "" : panel));
  const summary = startSummary(kind, start.design) + " · " + meta.line;
  const clock = useSessionClock(start.design);
  const createLabel = start.sample ? "Open sample" : "Create " + (kind === "society" ? "simulation" : noun);
  return (
    <>
      <Back to={review ? kind : "new"} />
      <Steps at={review ? 2 : 1} />
      <h1 id="starter-title" className="v33h-title" tabIndex={-1}>{(review ? "Review your " : "Configure your ") + noun}</h1>
      <form id="blank-project" className="v33h-setup" data-kind={kind} data-step={step}
        onSubmit={(event) => {
          event.preventDefault();
          if (review) start.create(title);
          else event.currentTarget.querySelector<HTMLButtonElement>("[data-review]")?.click();
        }}>
        <div className="v33h-setup-art">{start.cover}</div>
        <div className="v33h-setup-body">
          {review ? (
            <>
              <small id="v33h-name-label">Preview · {start.sample ? "Sample configuration" : "Empty start"}</small>
              <strong className="v33h-name" aria-labelledby="v33h-name-label" data-simulation={kind}>{title}</strong>
            </>
          ) : (
            <label className="v33h-name-field">
              <small>Simulation name</small>
              <span className="v33h-name-edit">
                <input name="name" className="v33h-name" autoComplete="off" maxLength={120} placeholder={start.defaultName}
                  value={name} onChange={(event) => setName(event.currentTarget.value)} />
                {/* The name's own width, invisible, then the pencil right after it. */}
                <span className="v33h-name-pencil" aria-hidden="true"><span>{title}</span><Icon name="edit" /></span>
              </span>
            </label>
          )}
          <div className="v33h-kind" role="group" aria-label="What you are building">
            {setupKinds.map((each) => (
              <Action key={each.id} action="starter" id={review && each.id === kind ? reviewId(kind) : each.id} label={each.name}
                aria-pressed={each.id === kind} />
            ))}
          </div>
          <p className="v33h-summary">{summary}</p>
          <button type="button" className="v33h-row" aria-expanded={open === "world"} aria-controls="v33h-world" onClick={() => toggle("world")}>
            {startLine(start.world, clock)} ›
          </button>
          <button type="button" className="v33h-row" aria-expanded={open === "session"} aria-controls="v33h-session" onClick={() => toggle("session")}>
            {sessionLine(clock)} ›
          </button>
          {review
            ? <button key="create" type="submit" className="v33h-cta v33h-primary">{createLabel} ›</button>
            : <button key="review" type="button" className="v33h-cta v33h-primary" data-review="" data-action="starter" data-id={reviewId(kind)}>Review setup ›</button>}
        </div>
      </form>
      <section id="v33h-world" className="v33h-panel" hidden={open !== "world"} aria-label={kind === "society" ? "Where it happens" : "How it starts"}>
        {open === "world" && start.picker}
      </section>
      <section id="v33h-session" className="v33h-panel v33h-session" hidden={open !== "session"} aria-label="Session">
        <p>{sessionLine(clock)}. The session runs in this browser; agents with a model think through Settings › Providers.</p>
        <div className="v33h-links">
          <Action action="app-settings" id="providers" label="Providers" className="v33h-quiet" />
          <Action action="starter" id="presets" label="Choose a preset" className="v33h-quiet" />
          <Action action="starter" id="folder" label="Open a folder" className="v33h-quiet" />
        </div>
      </section>
    </>
  );
}
