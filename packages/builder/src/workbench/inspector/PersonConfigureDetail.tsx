// Focused V33 Configure sub-sheets for an agent: Identity, Personality, Routine, Memory,
// Tools, Relationships, Appearance, Decision model, and Review profile summary.
// Every field edits and persists through the exact same handlers as the original tabs.
import * as React from "react";
import { isSimulation, livesAt, worksAt, type GraphNode, type Person, type Relation, type Society } from "@noopolis/model";
import { Card, DocRow, Icon, PanelBody, Section } from "@noopolis/ui/react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Portrait, type ViewState } from "../shared/index.ts";
import { AppearancePicker } from "./AppearancePicker.tsx";
import { AgentOutfit } from "./AgentOutfit.tsx";
import { BodyCard } from "./LookTab.tsx";
import {
  IdentityCard,
  Memberships,
  openAppearanceDescription,
  openPersonProse,
  PortraitPicker,
  RemoveAgentButton,
  TraitsEditor,
} from "./ProfileTab.tsx";
import { Routine } from "./Routine.tsx";
import { TiesTab } from "./TiesTab.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";
import { Whereabouts } from "./Whereabouts.tsx";
import { configureTileSummaries, type PersonViewId } from "./person-sheet.ts";

const MindProfile = React.lazy(() => import("./MindProfile.tsx").then((m) => ({ default: m.MindProfile })));
const MemoryTab = React.lazy(() => import("./MemoryTab.tsx").then((m) => ({ default: m.MemoryTab })));
const loading = (what: string): React.JSX.Element => <PanelBody><p aria-busy="true">{"Loading " + what}</p></PanelBody>;

export interface PersonConfigureDetailProps {
  view: PersonViewId;
  society: Society;
  person: Person;
  relations: Relation[];
  ui: ViewState;
  data: LibraryWorkspace;
  subtitle: string;
  liveStatus: string;
  onNavigate(view: PersonViewId): void;
}

export function PersonProfileBanner({
  society,
  person,
  subtitle,
  liveStatus,
}: {
  society: Society;
  person: Person;
  subtitle: string;
  liveStatus: string;
}): React.JSX.Element {
  return (
    <div className="v33-profile-card">
      {/* The design's picture of them at work, their own portrait on it. */}
      <span className="v33-profile-art" data-art={livesAt(society, person) && !worksAt(society, person) ? "home" : "third"}>
        <span className="v33-preset-face"><Portrait agent={person} society={society} /></span>
      </span>
      <div className="v33-profile-copy">
        <strong className="t-clip" title={person.name}>{person.name}</strong>
        <small className="t-clip" title={subtitle}>{subtitle}</small>
        <span className="v33-profile-live">
          <i className="v33-status-dot" aria-hidden="true" />
          <span className="t-clip" title={liveStatus}>{liveStatus}</span>
        </span>
      </div>
    </div>
  );
}

export function PersonConfigureDetail({
  view,
  society,
  person,
  relations,
  ui,
  data,
  subtitle,
  liveStatus,
  onNavigate,
}: PersonConfigureDetailProps): React.JSX.Element | null {
  if (view === "cfg-routine") return <Routine society={society} person={person} />;
  if (view === "cfg-memory") {
    return (
      <React.Suspense fallback={loading("memories")}>
        <MemoryTab society={society} person={person} ui={ui} data={data} />
      </React.Suspense>
    );
  }
  if (view === "cfg-relationships") {
    return <TiesTab s={society} n={person} relations={relations} target={ui.connectTarget} />;
  }
  if (view === "cfg-model") {
    return (
      <React.Suspense fallback={loading("decision model")}>
        <MindProfile society={society} person={person} data={data} />
      </React.Suspense>
    );
  }

  const reviewFoot = (
    <div className="v33-sheet-foot-row">
      <button type="button" className="v33-cta-btn" data-v33-person-nav="preview" onClick={() => onNavigate("cfg-preview")}>
        <span>Review profile</span>
        <Icon name="right" />
      </button>
    </div>
  );

  if (view === "cfg-identity") {
    return (
      <PanelBody label="Identity" foot={<RemoveAgentButton person={person} />}>
        <PersonProfileBanner society={society} person={person} subtitle={subtitle} liveStatus={liveStatus} />
        <Section title="Identity">
          <IdentityCard society={society} person={person} />
          <PortraitPicker society={society} person={person} />
        </Section>
        {isSimulation(society) && (
          <Section title="Home and work">
            <Whereabouts society={society} person={person} />
          </Section>
        )}
        <Section title="Places and groups">
          <Memberships society={society} person={person} />
        </Section>
      </PanelBody>
    );
  }

  if (view === "cfg-personality") {
    return (
      <PanelBody label="Personality" foot={reviewFoot}>
        <PersonProfileBanner society={society} person={person} subtitle={subtitle} liveStatus={liveStatus} />
        <Section title="Personality traits">
          <TraitsEditor person={person} />
        </Section>
        <Section title="Background & instructions">
          <Card className="insp-docs">
            <DocRow
              title="Story"
              preview={person.story}
              missing="No story yet"
              hint="Their background and how they see things."
              onEdit={() => openPersonProse(person, "story", "Story", "Their background and how they see things. They read it before they act.")}
            />
            <DocRow
              title="Standing instructions"
              preview={person.instructions}
              missing="No instructions"
              hint="What they always do or avoid."
              onEdit={() => openPersonProse(person, "instructions", "Standing instructions", "What they always do or avoid. They read it before they act.")}
            />
          </Card>
        </Section>
        <button type="button" className="v33-row" onClick={() => onNavigate("cfg-model")}>
          <i><Icon name="nodes" /></i>
          <span><b>Decision model &amp; inner mind</b><small>Rules, AI model, narrator &amp; inner parts</small></span>
          <Icon name="right" />
        </button>
      </PanelBody>
    );
  }

  if (view === "cfg-tools") {
    return (
      <PanelBody label="Tools" foot={reviewFoot}>
        <ToolsPanel s={society} n={person as GraphNode} data={data} />
      </PanelBody>
    );
  }

  if (view === "cfg-appearance") {
    return (
      <PanelBody label="Appearance" foot={reviewFoot}>
        <Section title="Body" label="Body">
          <BodyCard society={society} person={person} />
        </Section>
        {isSimulation(society) && (
          <Section title="Appearance" label="Appearance">
            <AppearancePicker person={person} />
          </Section>
        )}
        <Section title="Description">
          <Card className="insp-docs">
            <DocRow
              title="Appearance in words"
              preview={person.appearance?.description ?? ""}
              missing="Not described"
              hint="Hair, skin, glasses and clothes in plain words."
              onEdit={() => openAppearanceDescription(person)}
            />
          </Card>
        </Section>
        {isSimulation(society) && <AgentOutfit s={society} person={person} />}
      </PanelBody>
    );
  }

  if (view === "cfg-preview") {
    const tiles = configureTileSummaries(society, person);
    return (
      <PanelBody
        label="Review profile"
        foot={
          <div className="v33-sheet-foot-row">
            <button type="button" className="v33-cta-btn" data-v33-person-nav="overview" onClick={() => onNavigate("overview")}>
              <span>Return to {person.name}</span>
              <Icon name="right" />
            </button>
          </div>
        }
      >
        <PersonProfileBanner society={society} person={person} subtitle={subtitle} liveStatus={liveStatus} />
        <div className="v33-spec-list" role="list" aria-label="Profile summary">
          {tiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              role="listitem"
              className="v33-spec-row"
              data-summary={tile.id}
              onClick={() => onNavigate(tile.view)}
            >
              <span className="v33-spec-key">{tile.title}</span>
              <strong className="v33-spec-val t-clip" title={tile.sub}>{tile.sub}</strong>
              <Icon name={tile.icon} />
            </button>
          ))}
        </div>
      </PanelBody>
    );
  }

  return null;
}
