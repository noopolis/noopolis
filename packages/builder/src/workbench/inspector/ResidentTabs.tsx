// The New resident Configure step's sections (Design-Board v33 addpersonprofile, addpersonmind, addpersonmemory,
// addpersonroutine, addpersonties, addpersonlook): Profile is the flow's own field grid; the other five are the same
// editors a resident's Configure sheet opens, on the draft, so nothing set here differs from editing them later.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { PanelBody, Section } from "@noopolis/ui/react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { AgentOutfit } from "./AgentOutfit.tsx";
import { AppearancePicker } from "./AppearancePicker.tsx";
import { BodyCard } from "./LookTab.tsx";
import { Routine } from "./Routine.tsx";
import { TiesTab } from "./TiesTab.tsx";

const MindProfile = React.lazy(() => import("./MindProfile.tsx").then((m) => ({ default: m.MindProfile })));
const MemoryTab = React.lazy(() => import("./MemoryTab.tsx").then((m) => ({ default: m.MemoryTab })));

export const RESIDENT_TABS = [["profile", "Profile"], ["mind", "Mind"], ["memory", "Memory"], ["routine", "Routine"], ["ties", "Ties"], ["look", "Look"]] as const;
export type ResidentTab = typeof RESIDENT_TABS[number][0];

export function ResidentTabList({ tab, onTab }: { tab: ResidentTab; onTab(tab: ResidentTab): void }): React.JSX.Element {
  return <div className="v33-resident-tabs" role="tablist" aria-label="Resident sections">
    {RESIDENT_TABS.map(([id, label]) => <button key={id} type="button" role="tab" id={"resident-tab-" + id} aria-selected={tab === id}
      aria-controls="resident-tab-panel" onClick={() => onTab(id)}>{label}</button>)}
  </div>;
}

/** One of the five sections past Profile, each the editor the resident's Configure sheet uses. */
export function ResidentTabPanel({ tab, s, person, ui, data, foot }: {
  tab: Exclude<ResidentTab, "profile">; s: Society; person: Person; ui: ViewState; data: LibraryWorkspace; foot: React.ReactNode;
}): React.JSX.Element {
  const relations = s.relations.filter((r) => r.from === person.id || r.to === person.id);
  const loading = <PanelBody><p aria-busy="true">Loading</p></PanelBody>;
  return <>
    <div className="v33-resident-panel" role="tabpanel" id="resident-tab-panel" aria-labelledby={"resident-tab-" + tab} data-resident-tab={tab}>
      <React.Suspense fallback={loading}>
        {tab === "mind" ? <MindProfile society={s} person={person} data={data} />
          : tab === "memory" ? <MemoryTab society={s} person={person} ui={ui} data={data} />
          : tab === "routine" ? <Routine society={s} person={person} />
          : tab === "ties" ? <TiesTab s={s} n={person} relations={relations} target={ui.connectTarget} />
          : <PanelBody label="Look">
            <Section title="Body" label="Body"><BodyCard society={s} person={person} /></Section>
            <Section title="Appearance" label="Appearance"><AppearancePicker person={person} /></Section>
            <AgentOutfit s={s} person={person} />
          </PanelBody>}
      </React.Suspense>
    </div>
    <footer className="ds-panel-foot">{foot}</footer>
  </>;
}
