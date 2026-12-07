// Right-hand frosted-glass World builder drawer: population, transit, places and routines
// edited directly over the live 3D simulation without blocking the canvas.
import * as React from "react";
import { validateSociety, type CivicPlaceKind, type Society } from "@noopolis/model";
import { projectFiles } from "../../simulation/export/index.ts";
import { checkWorldInput, sessionInput } from "../../simulation/live/index.ts";
import {
  expandStreetLayoutForBuses, placeCivicPlaces, planWorldDraft, populationInfo, readWorldActivities, readWorldTransport, routineCandidates, sizeWorldDraft,
  type ActivityChoices, type Facility, type FacilityChoices, type WorldActivity, type WorldTotals,
} from "../../simulation/world/index.ts";
import { Icon } from "../../ui/components.ts";
import { worldActionTone } from "../../ui/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import type { ServicePatch } from "../shared/index.ts";
import { WorldCivicPlaces } from "./WorldCivicPlaces.tsx";
import { WorldPlacement } from "./WorldPlacement.tsx";
import { WorldDailyLife } from "./WorldDailyLife.tsx";
import { WorldTransportFields } from "./WorldTransportFields.tsx";

// Saves the checked draft as the project.
export type PersistDraft = (markDirty: boolean, draft: Society) => void;

type BuilderTab = "population" | "transit" | "places" | "routines";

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
      <input type="number" step="1" min={min} max={max} required value={String(value)}
        onChange={(event) => change(event.target.value)} />
    </label>
  );
}

export interface WorldBuilderDrawerProps { project: Society; persist: PersistDraft; close(): void }

export function WorldBuilderDrawer({ project, persist, close }: WorldBuilderDrawerProps): React.JSX.Element {
  const operation = React.useRef<AbortController | null>(null);
  const current = React.useRef(project);
  current.current = project;

  const [activeTab, setActiveTab] = React.useState<BuilderTab>("population");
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

  const hasChanges =
    Object.keys(counts).length > 0 || Object.keys(transport).length > 0 || Object.keys(facilities).length > 0 ||
    Object.keys(activities).length > 0 || fillExisting || civic.length > 0;

  const availableTabs: readonly (readonly [BuilderTab, string])[] = [
    ["population", "Population"],
    ...(capacity?.value ? ([["transit", "Transit"]] as const) : []),
    ...(initial.supportsHouses ? ([["places", "Places"]] as const) : []),
    ...((initial.supportsHouses && dailyLife.supported) || eligible > 0 ? ([["routines", "Routines"]] as const) : []),
  ];
  const visibleTab = availableTabs.some(([id]) => id === activeTab) ? activeTab : "population";

  React.useEffect(() => {
    window.dispatchEvent(new CustomEvent("noopolis:world-builder-tab-active", { detail: { tab: visibleTab } }));
  }, [visibleTab]);
  React.useEffect(() => {
    const onTab = (event: Event): void => {
      const tab = event instanceof CustomEvent ? (event.detail as { tab?: string } | null)?.tab : undefined;
      if (tab === "population" || tab === "transit" || tab === "places" || tab === "routines") setActiveTab(tab);
    };
    window.addEventListener("noopolis:world-builder-tab", onTab);
    return () => window.removeEventListener("noopolis:world-builder-tab", onTab);
  }, []);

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
    <aside className="inspector world-builder-drawer" role="region" aria-labelledby="world-builder-title"
      onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <form className="wb-form" onSubmit={save}>
        <header className="inspect-bar">
          <div className="inspect-who">
            <span className="inspect-avatar inspect-avatar-glyph" aria-hidden="true"><Icon name="globe" /></span>
            <div className="inspect-titles">
              <h2 id="world-builder-title" className="t-clip">World builder</h2>
              <p className="t-clip">{project.name}</p>
            </div>
          </div>
          <div className="inspect-actions">
            <button type="button" className="icon-btn" aria-label="Close world builder" title="Close world builder" onClick={close}>
              <Icon name="x" />
            </button>
          </div>
        </header>

        <nav className="tabs wb-tabs" role="tablist" aria-label="World builder sections">
          {availableTabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={visibleTab === id}
              className={visibleTab === id ? "current" : ""} onClick={() => setActiveTab(id)}>
              {label}
            </button>
          ))}
        </nav>

        <div className="wb-scroll">
          <div className="wb-tab-body">
            {visibleTab === "population" && (
              <>
                <dl className="activity-summary-strip wb-summary-strip" aria-live="polite">
                  {totals.supportsHouses && (
                    <div className="stat-tile"><dt>{totals.houses === 1 ? "House" : "Houses"}</dt><dd>{totals.houses}</dd></div>
                  )}
                  <div className="stat-tile"><dt>{totals.agents === 1 ? "Agent" : "Agents"}</dt><dd>{totals.agents}</dd></div>
                  <div className="stat-tile"><dt>Trips</dt><dd>{journeys}</dd></div>
                </dl>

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
                    <div className="wb-option-card">
                      <label className="wb-check-row">
                        <input type="checkbox" checked={fillExisting} onChange={(e) => { setIssue(""); setFillExisting(e.target.checked); }} />
                        <span>Add daily routines for {eligible} {eligible === 1 ? "agent" : "agents"} without trips</span>
                      </label>
                    </div>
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
