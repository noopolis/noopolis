// The right-hand V33 Docked Inspector Sheet:
// - People render the V33 Person sheet (live activity pulse, 2-column tile grid, Configure tile hub, back-navigable sub-sheets).
// - Places, households, organizations, and society render V33 docked sheets with clean tabs and quick interior/chat actions.
// - Drafts and Inside-the-head views keep their dedicated flows inside the same V33 docked sheet surface.
import * as React from "react";
import { entity, isSimulation, kind, type GraphNode, type Person, type Relation, type Society, type Team } from "@noopolis/model";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon, PanelBody, PanelHeader, PanelTabs } from "@noopolis/ui/react";
import { groupIcon, hasChat, installLiveObserve, onLiveFrame, type InspectorTab, type ViewState } from "../shared/index.ts";
import { enrichLiveFrame, getAgentPov, recordLiveFrame, resumeProfiles, showProfileReplay, subscribeAgentPov } from "./agent-pov.ts";
import { Overview } from "./Overview.tsx";
import { NewAgentPanel } from "./AgentStep.tsx";
import { AddPlace } from "./AddPlace.tsx";
import { AddResident } from "./AddResident.tsx";
import { cancelDraft } from "./draft-actions.ts";
import { GroupMembers } from "./GroupMembers.tsx";
import { GroupOverview } from "./GroupOverview.tsx";
import { GroupPlaceTab } from "./GroupPlaceTab.tsx";
import { GroupWork } from "./GroupWork.tsx";
import { NewGroupPanel, typeWord } from "./NewGroupPanel.tsx";
import { groupKindTitle } from "./place-kind.ts";
import { PersonSheet } from "./PersonSheet.tsx";
import { PlaceHub, placeViewTitle, type PlaceView } from "./PlaceHub.tsx";
import { takeOpenedMoment } from "./decision-state.ts";
import { personSheetMeta, personViewFromTab, tabForPersonView, type PersonViewId } from "./person-sheet.ts";
import { TiesTab } from "./TiesTab.tsx";
import { SimulationPanel } from "./SimulationPanel.tsx";
import { BodyLooksCard } from "./BodyLooksCard.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

// Here, not in the barrel: the build drops a module's load-time calls unless one of its exports is used.
installLiveObserve({ enrich: enrichLiveFrame, record: recordLiveFrame, resume: resumeProfiles, replay: showProfileReplay });

const InsideHead = React.lazy(() => import("./InsideHead.tsx").then((module) => ({ default: module.InsideHead })));
const loading = (what: string): React.JSX.Element => <PanelBody><p aria-busy="true">{"Loading " + what}</p></PanelBody>;

interface SavedEntry { source?: unknown }
const savedFrom = (list: unknown[], source: string): boolean =>
  list.some((entry) => !!entry && typeof entry === "object" && (entry as SavedEntry).source === source);

interface GroupContentProps {
  s: Society;
  n: GraphNode;
  ui: ViewState;
  type: "society" | "team";
  relations: Relation[];
  data: LibraryWorkspace;
}

function GroupContent({ s, n, ui, type, relations, data }: GroupContentProps): React.JSX.Element {
  if (ui.tab === "relations") return <TiesTab s={s} n={n} relations={relations} target={ui.connectTarget} />;
  const group = type === "team" && n.id !== s.rootGroupId ? n as Team : null;
  if (group && ui.tab === "place") return <GroupPlaceTab s={s} team={group} ui={ui} />;
  if (type === "team" && ui.tab === "members") return <GroupMembers s={s} team={n as Team} ui={ui} />;
  if (type === "team" && ui.tab === "dynamics") return <GroupWork s={s} team={n as Team} folder={ui.folder} data={data} />;
  if (ui.tab === "simulation" && (n === s || n.id === s.rootGroupId)) return <PanelBody><SimulationPanel s={s} /><BodyLooksCard s={s} /></PanelBody>;
  if (ui.tab === "tools") return <PanelBody><ToolsPanel s={s} n={n} data={data} /></PanelBody>;
  if (group) return <GroupOverview s={s} team={group} showInterior={ui.view !== "map"} />;
  return <PanelBody><Overview s={s} n={n} folder={ui.folder} showInterior={ui.view !== "map"} /></PanelBody>;
}

// The setup panel of the new group or agent being added, with Cancel in the header.
function DraftPanel({ s, ui, data }: { s: Society; ui: ViewState; data: LibraryWorkspace }): React.JSX.Element | null {
  const draft = ui.draft;
  const node = draft && (draft.kind === "group" ? s.teams.find((team) => team.id === draft.id) : s.people.find((p) => p.id === draft.id));
  if (!draft || !node) return null;
  const group = draft.kind === "group" ? node as Team : null;
  // The V33 Build flows: New resident in a simulation, New home and New shop from the Build panel.
  const flow = draft.kind === "agent" ? (isSimulation(s) ? "resident" : null) : draft.build ?? null;
  if (flow) return (
    <aside className="inspector v33-sheet is-draft" id="inspector" data-entity={draft.id} data-draft={draft.kind} data-v33-flow={flow} aria-label="Inspector">
      {draft.kind === "agent" ? <AddResident s={s} ui={ui} draft={draft} data={data} />
        : <AddPlace s={s} ui={ui} draft={draft} flow={flow === "home" ? "home" : "shop"} />}
    </aside>
  );
  return (
    <aside className="inspector v33-sheet is-draft" id="inspector" data-entity={draft.id} data-draft={draft.kind} aria-label="Inspector">
      <PanelHeader title={group ? "New " + typeWord(s, group) : "New agent"} subtitle={node.name + " · not added yet"}
        icon={group ? groupIcon(group) : "person"}>
        <button type="button" className="icon-btn" aria-label="Cancel" title="Cancel" onClick={() => cancelDraft(ui)}><Icon name="x" /></button>
      </PanelHeader>
      {draft.kind === "group" ? <NewGroupPanel s={s} ui={ui} draft={draft} /> : <NewAgentPanel s={s} ui={ui} draft={draft} />}
    </aside>
  );
}

// Drafts and the inner council take the whole sheet; the entity sheet below keeps its hooks in one stable order.
export function Inspector({ data, project, ui }: { data: LibraryWorkspace; project: Society; ui: ViewState }): React.JSX.Element {
  const draft = ui.draft;
  const inline = draft?.kind === "agent" && draft.inline && ui.selected === draft.group && ui.tab === "members";
  if (draft && !inline) return <DraftPanel s={project} ui={ui} data={data} />;
  if (ui.inside?.heads.length) {
    return (
      <aside className="inspector v33-sheet is-inside" id="inspector" data-inside={ui.inside.heads.join(" ")} data-heads={ui.inside.heads.length} aria-label="Inside the head">
        <React.Suspense fallback={loading("the inner council")}><InsideHead society={project} view={ui.inside} /></React.Suspense>
      </aside>
    );
  }

  return <EntityInspector data={data} project={project} ui={ui} />;
}

function EntityInspector({ data, project, ui }: { data: LibraryWorkspace; project: Society; ui: ViewState }): React.JSX.Element {
  const [followingId, setFollowingId] = React.useState<string | null>(
    () => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["following"] ?? null,
  );
  const [isFpv, setIsFpv] = React.useState<boolean>(
    () => document.querySelector<HTMLButtonElement>(".map-dock .first-person")?.getAttribute("aria-pressed") === "true",
  );
  const [, setPovVersion] = React.useState(0);

  React.useEffect(() => {
    const onState = (event: Event): void => {
      const detail = (event as CustomEvent<{ id?: string | null }>).detail;
      setFollowingId(detail?.id ?? null);
    };
    window.addEventListener("noopolis:follow-state", onState);
    return () => window.removeEventListener("noopolis:follow-state", onState);
  }, []);

  React.useEffect(() => subscribeAgentPov(() => setPovVersion((n) => n + 1)), []);
  React.useEffect(() => onLiveFrame((id) => { if (id === project.id) setPovVersion((n) => n + 1); }), [project.id]);

  React.useEffect(() => {
    const btn = document.querySelector<HTMLButtonElement>(".map-dock .first-person");
    if (!btn) return;
    const sync = (): void => setIsFpv(btn.getAttribute("aria-pressed") === "true");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(btn, { attributes: true, attributeFilter: ["aria-pressed"] });
    return () => observer.disconnect();
  }, [project.id, ui.selected]);

  const node = entity(project, ui.selected) || project;
  const type = kind(project, node);
  const agent = type === "person";
  const team = type === "team";
  const person = agent ? node as Person : null;
  const group = team ? node as Team : null;

  // Synchronize local V33 person sub-sheet state with entity selection and external ui.tab changes.
  const [personView, setPersonView] = React.useState<PersonViewId>(() => {
    const moment = person ? takeOpenedMoment(person.id) : null;
    return moment ? (moment.view === "own" ? "known" : "decision") : personViewFromTab(ui.tab);
  });
  const lastSelection = React.useRef<{ entityId: string | undefined; tab: InspectorTab | undefined }>({
    entityId: person?.id,
    tab: ui.tab,
  });
  let activePersonView = personView;
  if (person) {
    if (lastSelection.current.entityId !== person.id) {
      const moment = takeOpenedMoment(person.id);
      activePersonView = moment ? (moment.view === "own" ? "known" : "decision") : personViewFromTab(ui.tab);
      lastSelection.current = { entityId: person.id, tab: ui.tab };
      if (activePersonView !== personView) setPersonView(activePersonView);
    } else if (lastSelection.current.tab !== ui.tab) {
      activePersonView = personViewFromTab(ui.tab);
      lastSelection.current.tab = ui.tab;
      if (activePersonView !== personView) setPersonView(activePersonView);
    }
  }

  // A place opens on its V33 hub; Settings and People show its sections, with Back to the hub.
  const [placeSections, setPlaceSections] = React.useState<string | null>(null);
  const placeOpen = !!group && group.id !== project.rootGroupId && (placeSections === group.id || ui.tab !== "about");
  const openPlace = (tab: InspectorTab, sections: boolean): void => {
    ui.tab = tab;
    setPlaceSections(sections && group ? group.id : null);
  };
  // The hub's own views (Visitor history, What if) belong to the place they were opened on.
  const [placeViewOf, setPlaceViewOf] = React.useState<{ id: string; view: PlaceView } | null>(null);
  React.useEffect(() => setPlaceViewOf(null), [ui.selected]);
  const placeView: PlaceView = group && placeViewOf?.id === group.id ? placeViewOf.view : "hub";
  const showPlaceView = (view: PlaceView): void => setPlaceViewOf(group ? { id: group.id, view } : null);

  const navigatePerson = React.useCallback((next: PersonViewId): void => {
    const mappedTab = tabForPersonView(next) ?? "about";
    ui.tab = mappedTab;
    lastSelection.current.tab = mappedTab;
    setPersonView(next);
  }, [ui]);

  const relations = project.relations.filter((r) => r.from === node.id || r.to === node.id);
  const saved = savedFrom(agent ? data.savedAgents : data.favourites, project.id + "/" + node.id);
  const noun = agent ? "agent" : group ? (group.groupType || "group").toLowerCase() : "society";
  const isFollowing = Boolean(person && followingId === person.id);
  const pov = person ? getAgentPov(project, person) : null;
  const personMeta = person && pov ? personSheetMeta(activePersonView, person, project, pov) : null;

  const own = group && group.id !== project.rootGroupId;
  const chat = hasChat(project, group);
  const chatOpen = chat && ui.chatOpen === group.id;

  const groupTabs: [InspectorTab, string][] = [
    ["about", "Overview"],
    ...(own ? [["place", "Place"], ["members", "Members"], ["dynamics", "How they work"]] as [InspectorTab, string][] : []),
    ["relations", "Ties"],
    ...(own ? [] : [["tools", "Tools"] as [InspectorTab, string]]),
    ...(node === project || node.id === project.rootGroupId ? [["simulation", "Simulation"] as [InspectorTab, string]] : []),
  ];

  function toggleFollow(): void {
    if (!person) return;
    window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: person.id, name: person.name } }));
  }

  function toggleFpv(): void {
    if (!person) return;
    if (!isFollowing) {
      window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: person.id, name: person.name } }));
    }
    document.querySelector<HTMLButtonElement>(".map-dock .first-person")?.click();
  }

  const sheetKind = person ? "person" : own ? "place" : "society";
  const headerTitle = personMeta ? personMeta.title : node.name;
  // A place reads as its kind and the district it sits in, as in the V33 Place sheet (Shop · Centrum).
  const district = group?.parentId && group.parentId !== project.rootGroupId ? entity(project, group.parentId)?.name : undefined;
  const headerSub = personMeta ? personMeta.subtitle : group ? [groupKindTitle(group), district].filter(Boolean).join(" · ") : "Society";
  const backTarget = personMeta?.backTo ?? null;
  const placeHub = sheetKind === "place" && !placeOpen;
  const placeSub = placeHub && group ? placeViewTitle(group, placeView) : null;

  return (
    <aside
      className="inspector v33-sheet"
      id="inspector"
      data-entity={ui.selected ?? undefined}
      data-tab={ui.tab}
      data-v33-sheet={sheetKind}
      data-v33-view={person ? activePersonView : placeHub ? placeView : ui.tab}
      aria-label="Inspector"
    >
      <div className="v33-sheet-handle" aria-hidden="true" />
      <PanelHeader
        className={backTarget || (sheetKind === "place" && (placeOpen || placeSub)) ? "v33-sheet-head has-back" : "v33-sheet-head"}
        title={placeSub?.title ?? headerTitle}
        subtitle={placeSub?.subtitle ?? headerSub}
        avatar={
          backTarget ? (
            <button
              type="button"
              className="v33-sheet-back"
              aria-label={personMeta?.backLabel || "Back"}
              title={personMeta?.backLabel || "Back"}
              onClick={() => navigatePerson(backTarget)}
            >
              <Icon name="left" />
            </button>
          ) : placeSub ? (
            <button type="button" className="v33-sheet-back" aria-label={"Back to " + node.name} title={"Back to " + node.name}
              onClick={() => showPlaceView("hub")}>
              <Icon name="left" />
            </button>
          ) : sheetKind === "place" && placeOpen ? (
            <button type="button" className="v33-sheet-back" aria-label={"Back to " + node.name} title={"Back to " + node.name}
              onClick={() => openPlace("about", false)}>
              <Icon name="left" />
            </button>
          ) : undefined
        }
        icon={group ? groupIcon(group) : "globe"}
      >
        {person && activePersonView !== "configure" && !activePersonView.startsWith("cfg-") && (
          <button
            type="button"
            className={"inspect-follow-btn" + (isFollowing ? " is-active" : "")}
            aria-pressed={isFollowing}
            aria-label={(isFollowing ? "Stop following " : "Follow ") + person.name}
            title={(isFollowing ? "Stop following " : "Follow ") + person.name}
            onClick={toggleFollow}
          >
            <Icon name="globe" />
            <span>{isFollowing ? "Following" : "Follow"}</span>
          </button>
        )}
        {person && isSimulation(project) && activePersonView === "live" && (
          <button
            type="button"
            className={"inspect-follow-btn v33-fpv-btn" + (isFpv ? " is-active" : "")}
            aria-pressed={isFpv}
            aria-label={(isFpv ? "Exit first-person view for " : "First-person view for ") + person.name}
            title={isFpv ? "Back to sky (F)" : "See through " + person.name + "'s eyes (F)"}
            onClick={toggleFpv}
          >
            <Icon name="eye" />
            <span>FPV</span>
          </button>
        )}
        {chat && !placeHub && (
          <button type="button" className={"inspect-follow-btn" + (chatOpen ? " is-active" : "")} data-action="chat" data-id={group.id}
            aria-pressed={chatOpen} title={(chatOpen ? "Close the chat of " : "Read everything said in ") + group.name}>
            <Icon name="chat" /><span>Chat</span>
          </button>
        )}
        {!agent && !own && <Action action="edit-society" label={"Edit " + noun} icon="edit" id={node.id} only />}
        {(person ? activePersonView === "configure" : !placeHub) && (
          <Action
            action={agent ? "save-agent" : "favourite"}
            id={node.id}
            icon="star"
            label={saved ? "Update saved " + noun : "Save " + noun + " to My library"}
            className={saved ? "starred" : ""}
            only
          />
        )}
        <Action action="close-inspector" icon="x" label="Close inspector" only />
      </PanelHeader>
      {person && pov ? (
        <PersonSheet
          view={activePersonView}
          society={project}
          person={person}
          pov={pov}
          relations={relations}
          ui={ui}
          data={data}
          onNavigate={navigatePerson}
        />
      ) : (
        placeHub && group ? <PlaceHub s={project} team={group} view={placeView} onView={showPlaceView} showInterior={ui.view !== "map"}
          openSections={(tab) => openPlace(tab ?? "about", true)} /> : <>
          <PanelTabs tabs={groupTabs.map(([id, label]) => ({ id, label }))} current={ui.tab} label="Inspector sections" action="tab" />
          <GroupContent s={project} n={node} ui={ui} type={type as "society" | "team"} relations={relations} data={data} />
        </>
      )}
    </aside>
  );
}
