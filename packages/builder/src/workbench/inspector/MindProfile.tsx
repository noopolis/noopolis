// An agent's Mind tab: how its mind is set up, saved in the project. What it thinks with (simple rules or an AI
// model), its model, memory and dreaming, and its voice. What it remembers and said have their own tabs. Loaded on
// demand.
import * as React from "react";
import { isSimulation, ownChoice, setAgentMind, type AgentBody, type Person, type Society } from "@noopolis/model";
import { Card, Note, Row, PanelBody, Section, SegmentedTabs, ToggleSwitch } from "@noopolis/ui/react";
import { agentMind, editProject, useTechnicalDetails, type AgentMind } from "../shared/index.ts";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { InnerMind } from "./InnerMind.tsx";
import { MindRuntime, ModelPick } from "./MindRuntime.tsx";
import { VoicePicker } from "./MindPresets.tsx";

// Plain names by default; the technical ones with Settings > General > Technical details.
const bodies = (technical: boolean): { value: AgentBody; label: string }[] => [
  { value: "mechanical", label: technical ? "Mechanical" : "Routine" },
  { value: "llm", label: technical ? "LLM agent" : "AI model" },
];

const BODY_NOTES: Record<AgentBody, string> = {
  mechanical: "Follows its daily routine by set rules. Needs no model and costs nothing to run.",
  llm: "A model decides what they do and say, and they keep memories.",
};

const isBody = (value: string): value is AgentBody => value === "mechanical" || value === "llm";

export function MindProfile({ society, person, data }: { society: Society; person: Person; data: LibraryWorkspace }): React.JSX.Element {
  const mind = agentMind(society, person);
  const technical = useTechnicalDetails();
  const [error, setError] = React.useState("");

  // Saved in the project: an AI model body runs on Daimon, simple rules drop the runtime.
  function change(next: Partial<AgentMind>): void {
    try {
      editProject((draft) => {
        const agent = draft.people.find((p) => p.id === person.id);
        if (!agent) throw Error("This agent is no longer in the project.");
        setAgentMind(agent, { ...mind, ...next });
      });
      setError("");
    } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
  }

  return (
    <PanelBody label="Mind">
      <section className="mind-profile ds-stack" aria-label={"Mind of " + person.name} data-mind-body={mind.body} data-mind-voice={mind.voice ? "narrator" : "none"}>
        {isSimulation(society) && <Section title="Thinks with" label="Thinks with">
          {ownChoice(society) && <Note>People decide for themselves here, without a model. This setting counts again when that is off in Simulation.</Note>}
          <SegmentedTabs label="Thinks with" value={mind.body} options={bodies(technical)} onChange={(value) => { if (isBody(value)) change({ body: value }); }} />
          <Card>
            <p className="ds-card-note">{BODY_NOTES[mind.body]}</p>
            {mind.body === "llm" && <ModelPick society={society} person={person} />}
            {mind.body === "mechanical" && (
              <Row label="Rules" htmlFor="mind-rules">
                <select id="mind-rules" className="ds-inline" aria-label="Rules" value={mind.rules}
                  onChange={(event) => change({ rules: event.target.value === "stochastic" ? "stochastic" : "deterministic" })}>
                  <option value="deterministic">{technical ? "Deterministic" : "Fixed"}</option>
                  <option value="stochastic">{technical ? "Seeded stochastic" : "Varied"}</option>
                </select>
              </Row>
            )}
            <div className="ds-switches">
              <ToggleSwitch label="Narrator" description="A model sums up in one short line what they just did and why."
                checked={mind.voice} onCheckedChange={(checked) => change({ voice: checked })} />
            </div>
          </Card>
        </Section>}
        {isSimulation(society) && <InnerMind society={society} person={person} llm={mind.body === "llm"} />}
        {!isSimulation(society) && <Section title="Model" label="Model"><Card><ModelPick society={society} person={person} /></Card></Section>}
        <MindRuntime society={society} person={person} llm={mind.body === "llm"} />
        <VoicePicker person={person} data={data} />
        {error && <p className="ds-error" role="alert">{error}</p>}
      </section>
    </PanelBody>
  );
}
