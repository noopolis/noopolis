// Right-hand V33 World builder sheet: population, transit, places and routines edited directly over the live 3D
// simulation without blocking the canvas, under a live preview of what applying the draft changes. Opened from Add a
// system's Public transport or Population, it is a sheet of build mode: the Building bar and the playback lock stay, and
// Back returns to Add a system.
import * as React from "react";
import { validateSociety, type CivicPlaceKind, type Society } from "@noopolis/model";
import { projectFiles } from "../../simulation/export/index.ts";
import { checkWorldInput, sessionInput } from "../../simulation/live/index.ts";
import {
  expandStreetLayoutForBuses, placeCivicPlaces, planWorldDraft, populationInfo, readWorldActivities, readWorldTransport, routineCandidates, sizeWorldDraft,
  type ActivityChoices, type Facility, type FacilityChoices, type WorldActivity, type WorldTotals,
} from "../../simulation/world/index.ts";
import { Card, Icon, NumberInput, PanelHeader, PanelTabs } from "@noopolis/ui/react";
import { worldActionTone } from "@noopolis/ui";
import { skins } from "../../worlds/contract/index.ts";
import { buildingMode, holdBuilding, useBuildSurface, type ServicePatch } from "../shared/index.ts";
import { OPEN_ADD_SYSTEM_EVENT } from "./add-system-model.ts";
import { WorldCivicPlaces } from "./WorldCivicPlaces.tsx";
import { WorldPlacement } from "./WorldPlacement.tsx";
import { WorldDailyLife } from "./WorldDailyLife.tsx";
import { WorldTransportFields } from "./WorldTransportFields.tsx";
import { WorldBuilderPreview, type BuilderSection } from "./WorldBuilderPreview.tsx";

// Saves the checked draft as the project.
export type PersistDraft = (markDirty: boolean, draft: Society) => void;

type BuilderTab = BuilderSection;
const isBuilderTab = (value: string | undefined): value is BuilderTab =>
  value === "population" || value === "transit" || value === "places" || value === "routines";

type Attempt<T> = { value: T; error?: undefined } | { value?: undefined; error: string };
function attempt<T>(operation: () => T): Attempt<T> {
  try { return { value: operation() }; }
  catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

interface CountFieldProps { label: string; value: unknown; change(value: string): void; min: number; max: number }
function CountField({ label, value, change, min, max }: CountFieldProps): React.JSX.Element {
  return (
    <label className="field">
      <span>{label}</span>
      <NumberInput step="1" min={min} max={max} required value={String(value)}
        onChange={(event) => change(event.target.value)} />
    </label>
  );
}

export interface WorldBuilderDrawerProps {
  project: Society;
  persist: PersistDraft;
  /** The section a Build category asked for: population, transit, places or routines. */
  tab?: string | undefined;
  close(): void;
}

export function WorldBuilderDrawer({ project, persist, tab, close }: WorldBuilderDrawerProps): React.JSX.Element {
  const operation = React.useRef<AbortController | null>(null);
  // Build mode only when Add a system opened it; the standalone editor stays as it was.
  const [fromBuild] = React.useState(() => buildingMode() === "systems");
  useBuildSurface(fromBuild, close);
  const back = (): void => {
    const release = holdBuilding();
    close();
    window.dispatchEvent(new Event(OPEN_ADD_SYSTEM_EVENT));
    requestAnimationFrame(() => requestAnimationFrame(release));
  };
  const current = React.useRef(project);
  current.current = project;

  const [activeTab, setActiveTab] = React.useState<BuilderTab>(isBuilderTab(tab) ? tab : "population");
  React.useEffect(() => { if (isBuilderTab(tab)) setActiveTab(tab); }, [tab]);
  const [counts, setCounts] = React.useState<WorldTotals>({});
  const [transport, setTransport] = React.useState<ServicePatch>({});
  const [facilities, setFacilities] = React.useState<FacilityChoices>({});
  const [activities, setActivities] = React.useState<ActivityChoices>({});
  const [fillExisting, setFillExisting] = React.useState(false);
  const [civic, setCivic] = React.useState<CivicPlaceKind[]>([]);
  const [issue, setIssue] = React.useState("");
  const [checking, setChecking] = React.useState(false);
  const [expandingLayout, setExpandingLayout] = React.useState(false);
  const expandTimer = React.useRef<number | null>(null);

  const deferred = React.useDeferredValue(counts);
  const initial = React.useMemo(() => populationInfo(project), [project]);
  const dailyLife = React.useMemo(() => readWorldActivities(project), [project]);
  const populated = React.useMemo(
    () => attempt(() => sizeWorldDraft(project, deferred, initial, facilities)),
    [project, deferred, initial, facilities],
  );
  const base = populated.value;
  const capacity = React.useMemo(() => base && attempt(() => readWorldTransport(base, { capacity: true })), [base]);
  const proposal = React.useMemo(
    () => base && attempt(() => planWorldDraft(project, base, transport, fillExisting, activities)),
    [project, base, transport, fillExisting, activities],
  );
  // Civic places go on top of the planned draft, each taking one of its working residents as staff.
  const civicNames = React.useMemo(
    () => Object.fromEntries(Object.entries(skins.resolve(project).places).map(([kind, dressing]) => [kind, dressing.name])),
    [project],
  );
  const placed = React.useMemo(() => {
    const draft = proposal?.value;
    return draft && civic.length ? attempt(() => placeCivicPlaces(draft, civic, civicNames)) : proposal;
  }, [proposal, civic, civicNames]);

  const proposed = placed?.value;
  const preview = proposed || base || project;
  const totals = React.useMemo(() => populationInfo(preview), [preview]);
  const eligible = React.useMemo(() => routineCandidates(project).length, [project]);
  const issueText = populated.error || capacity?.error || placed?.error || issue;
  const journeys = preview.people.reduce((sum, person) => sum + (person.trips?.length || 0), 0);
  const removed = ([["houses", "house"], ["agents", "agent"]] as const)
    .map(([key, noun]): [number, string] => [initial[key] - totals[key], noun])
    .filter(([n]) => n > 0)
    .map(([n, noun]) => n + " generated " + noun + (n === 1 ? "" : "s"))
    .join(" and ");

  const pending = Object.keys(counts).length + Object.keys(transport).length + Object.keys(facilities).length +
    Object.keys(activities).length + (fillExisting ? 1 : 0) + civic.length;
  const hasChanges = pending > 0;
  const tripsBefore = React.useMemo(() => project.people.reduce((sum, person) => sum + (person.trips?.length || 0), 0), [project]);
  const stats = [
    ...(totals.supportsHouses ? [{ label: totals.houses === 1 ? "House" : "Houses", value: totals.houses, before: initial.houses }] : []),
    { label: totals.agents === 1 ? "Agent" : "Agents", value: totals.agents, before: initial.agents },
    { label: "Trips", value: journeys, before: tripsBefore },
  ];

  const availableTabs: readonly (readonly [BuilderTab, string])[] = [
    ["population", "Population"],
    ...(capacity?.value ? ([["transit", "Transit"]] as const) : []),
    ...(initial.supportsHouses ? ([["places", "Places"]] as const) : []),
    ...((initial.supportsHouses && dailyLife.supported) || eligible > 0 ? ([["routines", "Routines"]] as const) : []),
  ];
  const visibleTab = availableTabs.some(([id]) => id === activeTab) ? activeTab : "population";


  React.useEffect(() => () => {
    operation.current?.abort();
    if (expandTimer.current !== null) window.clearTimeout(expandTimer.current);
  }, []);

  function expandStreetLayout(targetBuses: number): void {
    if (expandingLayout || !initial.supportsHouses) return;
    setIssue("");
    setExpandingLayout(true);
    const snapshot = { houses: totals.houses, agents: totals.agents };
    const snapFacilities = facilities;
    expandTimer.current = window.setTimeout(() => {
      expandTimer.current = null;
      const result = expandStreetLayoutForBuses(current.current, initial, snapshot, targetBuses, snapFacilities);
      setExpandingLayout(false);
      if (!result) {
        setIssue(`The city is near its ${initial.maxAgents}-agent size limit and cannot add enough bus bays for ${targetBuses} buses.`);
        return;
      }
      setCounts((old) => ({ ...old, houses: result.houses, agents: result.agents }));
    }, 0);
  }

  function editCount(field: keyof WorldTotals, value: string): void {
    setIssue("");
    setCounts((old) => ({ ...old, [field]: value }));
  }

  function place(id: Facility, activity: WorldActivity, enabled: boolean): void {
    setIssue("");
    setFacilities((old) => ({ ...old, [id]: enabled }));
    if (!enabled) setActivities((old) => { const next = { ...old }; delete next[activity]; return next; });
  }

  function resetDraft(): void {
    setCounts({});
    setTransport({});
    setFacilities({});
    setActivities({});
    setFillExisting(false);
    setCivic([]);
    setIssue("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!proposed || deferred !== counts || operation.current) return;
    if (proposed === project) { close(); return; }
    const request = new AbortController();
    operation.current = request;
    setChecking(true);
    setIssue("");
    try {
      validateSociety(proposed);
      const files = projectFiles(proposed);
      if (files["live-session.json"]) await checkWorldInput(sessionInput(files), request.signal);
      request.signal.throwIfAborted();
      if (current.current !== project) {
        throw Error("This project changed while the simulation was opening. Check your changes and apply again.");
      }
      persist(true, proposed);
      resetDraft();
      close();
    } catch (error) {
      if (!request.signal.aborted) setIssue(error instanceof Error ? error.message : String(error));
    } finally {
      operation.current = null;
      if (!request.signal.aborted) setChecking(false);
    }
  }

  return (
    <aside className="inspector world-builder-drawer v33-builder-sheet" role="region" aria-labelledby="world-builder-title"
      onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <form className="wb-form" onSubmit={save}>
        <PanelHeader title="World builder" subtitle={project.name} icon="globe" titleId="world-builder-title">
          {fromBuild && (
            <button type="button" className="icon-btn" aria-label="Back to Add a system" title="Back to Add a system" onClick={back}>
              <Icon name="left" />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="Close world builder" title="Close world builder" onClick={close}>
            <Icon name="x" />
          </button>
        </PanelHeader>

        <PanelTabs className="wb-tabs" tabs={availableTabs.map(([id, label]) => ({ id, label }))} current={visibleTab} label="World builder sections"
          onPick={setActiveTab} />

        <div className="wb-scroll">
          <WorldBuilderPreview section={visibleTab} stats={stats} pending={pending} />
          <div className="wb-tab-body">
            {visibleTab === "population" && (
              <>
                <section className="wb-section" aria-label="Population counts">
                  <div className="activity-section-head"><h3 className="t-caption activity-section-title">Size</h3></div>
                  <div className="builder-counts">
                    {initial.supportsHouses && (
                      <CountField label="Houses" value={counts.houses ?? totals.houses}
                        change={(v) => editCount("houses", v)} min={initial.minHouses} max={initial.maxHouses} />
                    )}
                    <CountField label="Agents" value={counts.agents ?? totals.agents}
                      change={(v) => editCount("agents", v)} min={initial.minAgents} max={initial.maxAgents} />
                  </div>
                  <small className="wb-hint">
                    {initial.supportsHouses ? "New residents get a home and a daytime place." : "New agents join the teams and rooms in this project."}
                  </small>
                </section>

                {removed && <p className="wb-notice">Applying removes {removed} from this project.</p>}
                <WorldPlacement project={project} />
              </>
            )}

            {visibleTab === "transit" && capacity?.value && (
              <WorldTransportFields
                settings={capacity.value}
                patch={transport}
                update={(patch) => { setIssue(""); setTransport((old) => ({ ...old, ...patch })); }}
                canExpandLayout={initial.supportsHouses && totals.houses < initial.maxHouses && totals.agents < initial.maxAgents}
                expandingLayout={expandingLayout}
                onExpandLayout={expandStreetLayout}
              />
            )}

            {visibleTab === "places" && initial.supportsHouses && (
              <>
                <WorldDailyLife installed={initial.facilities} additions={facilities} settings={dailyLife} choices={activities}
                  section="places" onPlace={place} onRoutine={(id, enabled) => { setIssue(""); setActivities((old) => ({ ...old, [id]: enabled })); }} />
                <WorldCivicPlaces names={civicNames} chosen={civic} onToggle={(kind, enabled) => {
                  setIssue("");
                  setCivic((old) => (enabled ? [...old.filter((k) => k !== kind), kind] : old.filter((k) => k !== kind)));
                }} />
              </>
            )}

            {visibleTab === "routines" && (
              <>
                {initial.supportsHouses && (
                  <WorldDailyLife installed={initial.facilities} additions={facilities} settings={dailyLife} choices={activities}
                    section="routines" onPlace={place} onRoutine={(id, enabled) => { setIssue(""); setActivities((old) => ({ ...old, [id]: enabled })); }} />
                )}
                {eligible > 0 && (
                  <section className="wb-section" aria-label="Additional routines">
                    <div className="activity-section-head"><h3 className="t-caption activity-section-title">Unscheduled residents</h3></div>
                    <Card><div className="wb-option-body">
                      <label className="wb-check-row">
                        <input type="checkbox" checked={fillExisting} onChange={(e) => { setIssue(""); setFillExisting(e.target.checked); }} />
                        <span>Add daily routines for {eligible} {eligible === 1 ? "agent" : "agents"} without trips</span>
                      </label>
                    </div></Card>
                  </section>
                )}
              </>
            )}
          </div>
        </div>

        {issueText && <p className="wb-notice form-error" role="alert">{issueText}</p>}

        <footer className="wb-foot">
          <button type="button" className="button outline" disabled={!hasChanges || checking} onClick={resetDraft}>Reset</button>
          <button className="button ink" type="submit"
            disabled={!hasChanges || checking || !proposed || !!capacity?.error || deferred !== counts}>
            {checking ? "Checking simulation…" : "Apply to world"}
          </button>
        </footer>
      </form>
    </aside>
  );
}

export interface WorldBuilderToggleProps { open: boolean; onToggle(): void }

export function WorldBuilderToggle({ open, onToggle }: WorldBuilderToggleProps): React.JSX.Element {
  return (
    <button type="button" className="button project-action world-builder-launch" data-tone={worldActionTone}
      aria-label="World builder" title="World builder" aria-pressed={open} onClick={onToggle}>
      <Icon name="globe" />
      <span className="builder-full-label">World builder</span>
      <span className="builder-short-label">Build</span>
    </button>
  );
}
