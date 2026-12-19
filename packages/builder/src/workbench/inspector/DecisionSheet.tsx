// V33 What changed? on the person sheet (Design-Board decisions: decision, known, the recorded fact, Moment saved).
// The observer reads every record of this person in this browser's run; their own view keeps what reached them. Each
// fact opens its record, a moment saves to the address and reopens there. Nothing here runs or changes the session.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { momentUrl, recentDeeds } from "../shared/index.ts";
import { povRecords, type AgentPovSnapshot } from "./agent-pov.ts";
import { POV_KEEP } from "./pov-history.ts";
import { EvidenceBar } from "./EvidenceBar.tsx";
import { decisionEvidence, type EvidenceFact, type EvidenceView } from "./decision-evidence.ts";
import { decisionState, setDecisionState } from "./decision-state.ts";
import { firstNameOf, type PersonViewId } from "./person-sheet.ts";

export type DecisionViewId = "decision" | "known" | "decision-fact" | "decision-saved";

export interface DecisionSheetProps {
  view: DecisionViewId;
  society: Society;
  person: Person;
  pov: AgentPovSnapshot;
  onNavigate(view: PersonViewId): void;
}

const viewOf = (view: EvidenceView): PersonViewId => (view === "own" ? "known" : "decision");

function FactRow({ fact, onOpen }: { fact: EvidenceFact; onOpen(fact: EvidenceFact): void }): React.JSX.Element {
  return (
    <button type="button" className="v33-evidence-fact" data-fact={fact.id} data-source={fact.source} onClick={() => onOpen(fact)}>
      <i><Icon name={fact.icon} /></i>
      <span><b>{fact.title}</b><small>{fact.body}</small></span>
      <time>{fact.time}</time>
      <Icon name="right" />
    </button>
  );
}

function Verdict({ title, note }: { title: string; note: string }): React.JSX.Element {
  return <div className="v33-evidence-verdict"><strong>{title}</strong><small>{note}</small></div>;
}

export function DecisionSheet({ view, society, person, pov, onNavigate }: DecisionSheetProps): React.JSX.Element {
  const first = firstNameOf(person.name);
  const state = decisionState(person.id);
  const evidenceView: EvidenceView = view === "known" ? "own" : view === "decision" ? "observer" : state.origin;
  const deeds = recentDeeds(society.id, person.id);
  // Every record this browser keeps, not only the live view's latest 60, so an older saved moment keeps its own.
  const records = povRecords(society, person.id);
  const time = state.cutoff === undefined ? pov.time
    : records.find((entry) => entry.tick <= state.cutoff!)?.time ?? pov.time;
  // At the keep limit the oldest records are gone: a moment from before them cannot show what it held.
  const dropped = records.length >= POV_KEEP && state.cutoff !== undefined && (records.at(-1)?.tick ?? 0) > state.cutoff;
  const evidence = decisionEvidence({ name: person.name, feed: records, deeds, view: evidenceView, time, tick: pov.tick, cutoff: state.cutoff });
  const openFact = (fact: EvidenceFact): void => {
    setDecisionState(person.id, { origin: evidenceView, fact });
    onNavigate("decision-fact");
  };
  const switchTo = (next: EvidenceView): void => {
    setDecisionState(person.id, { origin: next });
    onNavigate(viewOf(next));
  };
  const save = (): void => {
    const saved = { person: person.id, view: evidenceView, tick: evidence.through };
    history.replaceState(history.state, "", momentUrl(saved, location.href));
    setDecisionState(person.id, { origin: evidenceView, saved, cutoff: saved.tick });
    onNavigate("decision-saved");
  };
  const reading = view === "decision" || view === "known";
  const bar = (
    <EvidenceBar name={first} moment={time + " · " + (state.cutoff === undefined ? "Live" : "Recorded")} onPerson={() => onNavigate("overview")}
      action={reading ? { id: "save", label: "Save moment", icon: "document", run: save }
        : { id: "evidence", label: "Evidence", icon: "eye", run: () => onNavigate(viewOf(state.origin)) }} />
  );

  if (view === "decision-fact" && state.fact) {
    const fact = state.fact;
    return (
      <>{bar}<PanelBody label={fact.source} foot={
        <button type="button" className="v33-evidence-back" onClick={() => onNavigate(viewOf(state.origin))}>
          <Icon name="left" />Back to evidence
        </button>
      }>
        <div className="v33-evidence">
          <Verdict title="Recorded fact" note={fact.time + " · " + fact.source} />
          <div className="v33-evidence-bubble"><Icon name={fact.icon} /><b>{fact.speaker}</b><span>{fact.text}</span></div>
          <small className="v33-evidence-note">{fact.note}</small>
          {!fact.mind && (
            <button type="button" className="v33-evidence-link" data-v33-decision="view-at-fact" onClick={() => {
              setDecisionState(person.id, { origin: "own", cutoff: fact.tick, fact: null });
              onNavigate("known");
            }}>
              <span>{first + "’s view at this fact"}</span><small>{fact.time}</small><Icon name="right" />
            </button>
          )}
        </div>
      </PanelBody></>
    );
  }

  if (view === "decision-saved" && state.saved) {
    const saved = state.saved, own = saved.view === "own";
    return (
      <>{bar}<PanelBody label="Moment saved" foot={
        <button type="button" className="v33-cta-btn" data-v33-decision="reopen" onClick={() => {
          setDecisionState(person.id, { origin: saved.view, cutoff: saved.tick, fact: null });
          onNavigate(viewOf(saved.view));
        }}>
          <Icon name="eye" />Reopen saved moment
        </button>
      }>
        <div className="v33-evidence">
          <Verdict title={time + " · " + (own ? first + "’s view" : evidence.verdict)} note={(own ? "Resident" : "Observer") + " · " + evidence.facts.length + (evidence.facts.length === 1 ? " recorded fact" : " recorded facts")} />
          {evidence.facts.slice(-2).map((fact) => <FactRow key={fact.id} fact={fact} onOpen={openFact} />)}
          <p>Bookmark this address to reopen the same evidence here.</p>
          <small className="v33-evidence-note">
            {own ? "Local link · Only " + first + "’s records through " + time + "." : "Local link · Records from this browser through " + time + ". Later actions unknown."}
          </small>
        </div>
      </PanelBody></>
    );
  }

  const own = evidenceView === "own";
  return (
    <>{bar}<PanelBody label="What changed?" foot={own
      ? <div className="v33-evidence-foot"><small>Resident view · Observer notes hidden</small></div>
      : <div className="v33-evidence-foot"><small>{state.cutoff === undefined ? "Live · Follows the clock" : "Cut at " + time}</small></div>}>
      <div className="v33-evidence" data-evidence-view={evidenceView} data-facts={evidence.facts.length}>
        <div className="v33-evidence-views" role="group" aria-label="Whose evidence">
          <button type="button" aria-pressed={!own} onClick={() => switchTo("observer")}><Icon name="eye" />Observer</button>
          <button type="button" aria-pressed={own} onClick={() => switchTo("own")}><Icon name="agent" />{first + "’s view"}</button>
        </div>
        <Verdict title={evidence.verdict} note={evidence.note} />
        <div className="v33-evidence-trace">
          {evidence.facts.map((fact) => <FactRow key={fact.id} fact={fact} onOpen={openFact} />)}
          {evidence.gaps.map((gap) => (
            <div key={gap.title} className="v33-evidence-fact is-unknown">
              <i><Icon name="clock" /></i>
              <span><b>{gap.title}</b><small>{gap.body}</small></span>
              <time>Unknown</time>
            </div>
          ))}
        </div>
        <small className="v33-evidence-note">{evidence.footnote}</small>
        {dropped && (
          <small className="v33-evidence-note" data-v33-decision="dropped">
            {"This browser keeps the latest " + POV_KEEP + " records of " + first + ". Older ones from this moment are gone."}
          </small>
        )}
        {state.cutoff !== undefined && pov.tick < state.cutoff && (
          <small className="v33-evidence-note" data-v33-decision="ahead">
            This run has not reached the saved moment yet. Records show as the session plays or resumes.
          </small>
        )}
        {state.cutoff !== undefined && (
          <button type="button" className="v33-evidence-link" data-v33-decision="follow-clock" onClick={() => {
            setDecisionState(person.id, { cutoff: undefined });
            onNavigate(viewOf(evidenceView));
          }}>
            <span>Follow the clock again</span><small>{pov.time}</small><Icon name="right" />
          </button>
        )}
      </div>
    </PanelBody></>
  );
}
