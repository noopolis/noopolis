// V33 Person / Agent Docked Sheet: live activity pulse strip, compact 2-column tile grid
// (Mind, Phone, Needs, Wallet, Today, Live activity), Configure tile hub, and focused sub-sheets.
import * as React from "react";
import { agentBody, innerParts, isSimulation, memoryEntries, personTitle, worksAt, type Person, type Relation, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Card, Icon, PanelBody, Row, Section } from "@noopolis/ui/react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import type { ViewState } from "../shared/index.ts";
import { AgentBank } from "./AgentBank.tsx";
import { AgentPovPanel } from "./AgentPovPanel.tsx";
import { DecisionSheet } from "./DecisionSheet.tsx";
import type { AgentPovSnapshot } from "./agent-pov.ts";
import { LiveHoldingSection } from "./LiveHolding.tsx";
import { MindCognitionFeed } from "./MindCognitionFeed.tsx";
import { PlaceBranch } from "./PlaceBranch.tsx";
import { PersonConfigureDetail, PersonProfileBanner } from "./PersonConfigureDetail.tsx";
import { RecentLines } from "./RecentLines.tsx";
import { RemoveAgentButton } from "./ProfileTab.tsx";
import { nextPlan } from "./whereabouts-summary.ts";
import {
  configureTileSummaries,
  firstNameOf,
  needSummaryLabel,
  personPulseSummary,
  walletSummaryLabel,
  type PersonViewId,
} from "./person-sheet.ts";

const TalkTab = React.lazy(() => import("./MindActivity.tsx").then((m) => ({ default: m.TalkTab })));
const PhoneTab = React.lazy(() => import("./PhoneTab.tsx").then((m) => ({ default: m.PhoneTab })));
const loading = (what: string): React.JSX.Element => <PanelBody><p aria-busy="true">{"Loading " + what}</p></PanelBody>;

export interface PersonSheetProps {
  view: PersonViewId;
  society: Society;
  person: Person;
  pov: AgentPovSnapshot;
  relations: Relation[];
  ui: ViewState;
  data: LibraryWorkspace;
  onNavigate(view: PersonViewId): void;
}

const needTone = (key: "energy" | "hunger" | "social" | "mood", value: number): "positive" | "warning" | "negative" | "info" => {
  if (key === "hunger") return value >= 72 ? "negative" : value >= 48 ? "warning" : "positive";
  if (key === "social") return value <= 25 ? "negative" : value <= 45 ? "warning" : "info";
  return value <= 30 ? "negative" : value <= 55 ? "warning" : "positive";
};

/** What if for a person compares one change at their workplace from the paused moment, as the place's own What if does. */
function PersonWhatIf({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const work = worksAt(society, person);
  if (work) return <PlaceBranch s={society} team={work} />;
  return (
    <PanelBody label={"What if for " + person.name}>
      <p className="v33-branch-note" data-v33-branch="no-workplace">{firstNameOf(person.name)} has no workplace. Open a place and choose What if to compare one change there.</p>
    </PanelBody>
  );
}

/** One end of the day rail: the home or workplace it names opens that place (the city scopes to it). */
function PulseEnd({ label, id }: { label: string; id: string | undefined }): React.JSX.Element {
  return id
    ? <button type="button" className="v33-pulse-link t-clip" data-action="select" data-id={id} title={label}>{label}</button>
    : <span className="t-clip" title={label}>{label}</span>;
}

function NeedsSubSheet({ society, person, pov, onNavigate }: {
  society: Society;
  person: Person;
  pov: AgentPovSnapshot;
  onNavigate(view: PersonViewId): void;
}): React.JSX.Element {
  const { needs } = pov;
  const meters: readonly { key: "energy" | "hunger" | "social" | "mood"; label: string; value: number }[] = [
    { key: "energy", label: "Energy", value: Math.round(needs.energy) },
    { key: "hunger", label: "Hunger", value: Math.round(needs.hunger) },
    { key: "social", label: "Social", value: Math.round(needs.social) },
    { key: "mood", label: "Mood", value: Math.round(needs.mood) },
  ];
  return (
    <PanelBody label="Needs">
      <Section title="Current vitals">
        <Card>
          <div className="pov-needs-bars" aria-label="Agent needs">
            {meters.map((m) => (
              <div key={m.key} className="pov-need" data-tone-level={needTone(m.key, m.value)}>
                <div className="pov-need-meta">
                  <span className="pov-need-label">{m.label}</span>
                  <span className="pov-need-val">{m.value}</span>
                </div>
                <div className="pov-need-track" role="progressbar" aria-label={m.label} aria-valuenow={m.value} aria-valuemin={0} aria-valuemax={100}>
                  <span className="pov-need-fill" style={{ width: `${m.value}%` }} />
                </div>
              </div>
            ))}
          </div>
          {pov.desire && <Row label="Current desire">{pov.desire}</Row>}
        </Card>
      </Section>
      <LiveHoldingSection society={society} person={person} />
      <button type="button" className="v33-row" data-action="tab" data-id="live" onClick={() => onNavigate("live")}>
        <i><Icon name="globe" /></i>
        <span><b>Open live activity stream</b><small>Perceptions, thoughts, and actions</small></span>
        <Icon name="right" />
      </button>
    </PanelBody>
  );
}

function WalletSubSheet({ society, person, pov, onNavigate }: {
  society: Society;
  person: Person;
  pov: AgentPovSnapshot;
  onNavigate(view: PersonViewId): void;
}): React.JSX.Element {
  const { needs } = pov;
  const hasBudget = needs.budget !== undefined;
  return (
    <PanelBody label="Wallet">
      {hasBudget && (
        <Section title="Live balance">
          <Card>
            <Row label="Current credits"><strong>{Math.round(needs.budget ?? 0)} credits</strong></Row>
            <Row label="Earned today">{Math.round(needs.earnedToday ?? 0)} credits</Row>
            <Row label="Spent today">{Math.round(needs.spentToday ?? 0)} credits</Row>
          </Card>
        </Section>
      )}
      <AgentBank s={society} person={person} />
      <button type="button" className="v33-row" onClick={() => onNavigate("cfg-tools")}>
        <i><Icon name="layers" /></i>
        <span><b>Starting items &amp; cards</b><small>Cash, phone, cards, and tools</small></span>
        <Icon name="right" />
      </button>
    </PanelBody>
  );
}

function TodaySubSheet({ society, person, onNavigate }: {
  society: Society;
  person: Person;
  onNavigate(view: PersonViewId): void;
}): React.JSX.Element {
  const starting = memoryEntries(person.seed ?? "");
  return (
    <PanelBody label="Today">
      <RecentLines society={society} person={person} deeds />
      <div className="v33-tiles">
        <button type="button" className="v33-row" data-action="tab" data-id="routine" onClick={() => onNavigate("cfg-routine")}>
          <i><Icon name="clock" /></i>
          <span><b>Routine</b><small>Day &amp; month calendar</small></span>
        </button>
        <button type="button" className="v33-row" data-action="tab" data-id="memories" onClick={() => onNavigate("cfg-memory")}>
          <i><Icon name="memory" /></i>
          <span><b>Memory</b><small>{starting.length} starting {starting.length === 1 ? "note" : "notes"}</small></span>
        </button>
      </div>
      {starting.length > 0 && (
        <Section title="Starting notes">
          <div className="v33-spec-list">
            {starting.slice(0, 5).map((note, idx) => (
              <div key={idx} className="v33-spec-row is-static">
                <span className="v33-spec-key">{note}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </PanelBody>
  );
}

function MindSubSheet({ society, person, pov, onNavigate }: {
  society: Society;
  person: Person;
  pov: AgentPovSnapshot;
  onNavigate(view: PersonViewId): void;
}): React.JSX.Element {
  const recent = pov.feed.slice(0, 4);
  const iconFor = (kind: string): IconName => (kind === "speech" ? "chat" : kind === "feeling" ? "vitals" : kind === "tool" ? "layers" : "clock");
  return (
    <div className="v33-mind-wrap">
      <div className="v33-flow-card">
        {recent.map((entry) => (
          <div key={entry.id} className="v33-flow-row">
            <i><Icon name={iconFor(entry.kind)} /></i>
            <span className="t-clip" title={entry.text}>{entry.text}</span>
            <small>{entry.time}</small>
          </div>
        ))}
        <button type="button" className="v33-row v33-inline-action" data-action="tab" data-id="memory" onClick={() => onNavigate("cfg-model")}>
          <i><Icon name="settings" /></i>
          <span><b>Decision settings</b><small>Rules, AI model &amp; inner parts</small></span>
          <Icon name="right" />
        </button>
        {agentBody(society, person) === "llm" && innerParts(person).length > 0 && (
          <div className="v33-links"><button type="button" data-action="inside" data-id={"enter:" + person.id}>Inner parts ›</button></div>
        )}
      </div>
      <MindCognitionFeed society={society} person={person} next={pov.live ? nextPlan(society, person, pov) : undefined} />
      <React.Suspense fallback={loading("conversations")}>
        <TalkTab society={society} person={person} />
      </React.Suspense>
    </div>
  );
}

export function PersonSheet({ view, society, person, pov, relations, ui, data, onNavigate }: PersonSheetProps): React.JSX.Element {
  const first = firstNameOf(person.name);
  const role = personTitle(society, person) || "Agent";
  const liveStatus = pov.live ? `${pov.mood} · ${pov.place || "Moving"}` : "Ready in world";

  if (view === "live") return <AgentPovPanel society={society} person={person} />;
  if (view === "whatif") return <PersonWhatIf society={society} person={person} />;
  if (view === "decision" || view === "known" || view === "decision-fact" || view === "decision-saved")
    return <DecisionSheet view={view} society={society} person={person} pov={pov} onNavigate={onNavigate} />;
  if (view === "phone") {
    return (
      <React.Suspense fallback={loading("the phone")}>
        <PhoneTab society={society} person={person} />
      </React.Suspense>
    );
  }
  if (view === "mind") return <MindSubSheet society={society} person={person} pov={pov} onNavigate={onNavigate} />;
  if (view === "needs") return <NeedsSubSheet society={society} person={person} pov={pov} onNavigate={onNavigate} />;
  if (view === "wallet") return <WalletSubSheet society={society} person={person} pov={pov} onNavigate={onNavigate} />;
  if (view === "today") return <TodaySubSheet society={society} person={person} onNavigate={onNavigate} />;

  if (view === "configure") {
    const tiles = configureTileSummaries(society, person);
    return (
      <PanelBody
        label={"Configure " + first}
        foot={
          <div className="v33-sheet-foot-split">
            <RemoveAgentButton person={person} />
            <button type="button" className="v33-cta-btn" data-v33-person-nav="preview" onClick={() => onNavigate("cfg-preview")}>
              <span>Review profile</span>
              <Icon name="right" />
            </button>
          </div>
        }
      >
        <PersonProfileBanner society={society} person={person} subtitle={[role, worksAt(society, person)?.name].filter(Boolean).join(" · ")}
          liveStatus={liveStatus} />
        <div className="v33-tiles" role="group" aria-label={"Configure " + first}>
          {tiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              className="v33-row"
              data-v33-config-tile={tile.id}
              data-action={tile.tab ? "tab" : undefined}
              data-id={tile.tab}
              onClick={() => onNavigate(tile.view)}
            >
              <i><Icon name={tile.icon} /></i>
              <span><b>{tile.title}</b><small>{tile.sub}</small></span>
            </button>
          ))}
        </div>
      </PanelBody>
    );
  }

  if (view.startsWith("cfg-")) {
    return (
      <PersonConfigureDetail
        view={view}
        society={society}
        person={person}
        relations={relations}
        ui={ui}
        data={data}
        subtitle={role}
        liveStatus={liveStatus}
        onNavigate={onNavigate}
      />
    );
  }

  // Root V33 Person overview sheet (Design-Board v33-desktop-today.jpg): the pulse, six tiles, Configure and two links.
  const pulse = personPulseSummary(society, person, pov);
  const memCount = memoryEntries(person.seed ?? "").length;
  const sim = isSimulation(society);

  const rootTiles: readonly {
    id: string;
    title: string;
    sub: string;
    icon: IconName;
    view: PersonViewId;
    tab?: string | undefined;
  }[] = [
    { id: "mind", title: "Mind", sub: pov.mood, icon: "nodes", view: "mind", tab: "talk" },
    sim
      ? { id: "phone", title: "Phone", sub: "Screen & chats", icon: "phone", view: "phone", tab: "phone" }
      : { id: "talk", title: "Talk", sub: "Messages", icon: "chat", view: "mind", tab: "talk" },
    { id: "needs", title: "Needs", sub: needSummaryLabel(pov.needs), icon: "vitals", view: "needs" },
    { id: "wallet", title: "Wallet", sub: walletSummaryLabel(society, person, pov), icon: "bank", view: "wallet" },
    { id: "today", title: "Today", sub: memCount > 0 ? `${memCount} ${memCount === 1 ? "memory" : "memories"}` : "Routine & notes", icon: "clock", view: "today" },
    { id: "live", title: "Live activity", sub: "See their view", icon: "globe", view: "live", tab: "live" },
  ];

  return (
    <PanelBody label={person.name}>
      <div className="v33-pulse" data-mind-now data-tick={pov.live ? pov.tick : ""}>
        <strong className="v33-pulse-head t-clip" title={pulse.headline}>{pulse.headline}</strong>
        <small className="t-clip" title={pulse.subline}>{pulse.subline}</small>
        <div className="v33-rail" aria-hidden="true">
          <span className="v33-rail-fill" style={{ width: `${pulse.progressPercent}%` }} />
        </div>
        <div className="v33-pulse-ends">
          <PulseEnd label={pulse.startLabel} id={pulse.startId} />
          <PulseEnd label={pulse.endLabel} id={pulse.endId} />
        </div>
      </div>

      <div className="v33-tiles" role="group" aria-label={person.name + " overview"}>
        {rootTiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className="v33-row"
            data-v33-tile={tile.id}
            data-action={tile.tab ? "tab" : undefined}
            data-id={tile.tab}
            onClick={() => onNavigate(tile.view)}
          >
            <i><Icon name={tile.icon} /></i>
            <span><b>{tile.title}</b><small>{tile.sub}</small></span>
          </button>
        ))}
      </div>

      <button
        type="button"
        className="v33-row v33-configure-entry"
        data-v33-person-nav="configure"
        onClick={() => onNavigate("configure")}
      >
        <i><Icon name="settings" /></i>
        <span><b>{"Configure " + first}</b><small>Profile, behavior, memory &amp; tools</small></span>
        <Icon name="right" />
      </button>

      <div className="v33-links">
        <button type="button" data-v33-person-nav="decision" onClick={() => onNavigate("decision")}>Key decision ›</button>
        <button type="button" data-v33-person-nav="what-if" onClick={() => onNavigate("whatif")}>What if ›</button>
        {innerParts(person).length > 0 && (
          <button type="button" data-action="inside" data-id={"enter:" + person.id}>Inside ›</button>
        )}
      </div>
    </PanelBody>
  );
}
