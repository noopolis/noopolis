// The World builder dialog: population, transport, places and routines, previewed before they apply.
import * as React from "react";
import { validateSociety, type CivicPlaceKind, type Society } from "@noopolis/model";
import { projectFiles } from "../../simulation/export/index.ts";
import { checkWorldInput, sessionInput } from "../../simulation/live/index.ts";
import {
  placeCivicPlaces, planWorldDraft, populationInfo, readWorldActivities, readWorldTransport, routineCandidates, sizeWorldDraft,
  type ActivityChoices, type Facility, type FacilityChoices, type WorldActivity, type WorldTotals,
} from "../../simulation/world/index.ts";
import { Icon } from "../../ui/components.ts";
import { worldActionTone } from "../../ui/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import type { ServicePatch } from "../shared/index.ts";
import { WorldCivicPlaces } from "./WorldCivicPlaces.tsx";
import { WorldDailyLife } from "./WorldDailyLife.tsx";
import { WorldPlacement } from "./WorldPlacement.tsx";
import { WorldTransportFields } from "./WorldTransportFields.tsx";

// Saves the checked draft as the project.
export type PersistDraft = (markDirty: boolean, draft: Society) => void;

type Attempt<T> = { value: T; error?: undefined } | { value?: undefined; error: string };
function attempt<T>(operation: () => T): Attempt<T> {
  try { return { value: operation() }; }
  catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
}

interface CountFieldProps { label: string; value: unknown; change(value: string): void; min: number; max: number }
function CountField({ label, value, change, min, max }: CountFieldProps): React.JSX.Element {
  return <label className="field"><span>{label}</span>
    <input type="number" step="1" min={min} max={max} required value={String(value)}
      onChange={event => change(event.target.value)} /></label>;
}

interface WorldBuilderProps { project: Society; persist: PersistDraft; close(): void }

function WorldBuilder({ project, persist, close }: WorldBuilderProps): React.JSX.Element {
  const dialog = React.useRef<HTMLDialogElement>(null), operation = React.useRef<AbortController | null>(null), current = React.useRef(project);
  current.current = project;
  const [counts, setCounts] = React.useState<WorldTotals>({});
  const [transport, setTransport] = React.useState<ServicePatch>({});
  const [facilities, setFacilities] = React.useState<FacilityChoices>({}), [activities, setActivities] = React.useState<ActivityChoices>({});
  const [fillExisting, setFillExisting] = React.useState(false), [civic, setCivic] = React.useState<CivicPlaceKind[]>([]);
  const [issue, setIssue] = React.useState(""), [checking, setChecking] = React.useState(false);
  const deferred = React.useDeferredValue(counts);
  const initial = React.useMemo(() => populationInfo(project), [project]);
  const dailyLife = React.useMemo(() => readWorldActivities(project), [project]);
  const populated = React.useMemo(() => attempt(() => sizeWorldDraft(project, deferred, initial, facilities)), [project, deferred, initial, facilities]);
  const base = populated.value;
  const capacity = React.useMemo(() => base && attempt(() => readWorldTransport(base, { capacity: true })), [base]);
  const proposal = React.useMemo(() => base && attempt(() => planWorldDraft(project, base, transport, fillExisting, activities)),
    [project, base, transport, fillExisting, activities]);
  // Civic places go on top of the planned draft, each taking one of its working residents as staff.
  const civicNames = React.useMemo(() => Object.fromEntries(Object.entries(skins.resolve(project).places)
    .map(([kind, dressing]) => [kind, dressing.name])), [project]);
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
  const removed = ([["houses", "house"], ["agents", "agent"]] as const).map(([key, noun]): [number, string] => [initial[key] - totals[key], noun])
    .filter(([n]) => n > 0).map(([n, noun]) => n + " generated " + noun + (n === 1 ? "" : "s")).join(" and ");
  React.useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => { operation.current?.abort(); if (el?.open) el.close(); };
  }, []);
  function editCount(field: keyof WorldTotals, value: string): void {
    setIssue("");
    setCounts(old => ({ ...old, [field]: value }));
  }
  function place(id: Facility, activity: WorldActivity, enabled: boolean): void {
    setIssue("");
    setFacilities(old => ({ ...old, [id]: enabled }));
    if (!enabled) setActivities(old => { const next = { ...old }; delete next[activity]; return next; });
  }
  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!proposed || deferred !== counts || operation.current) return;
    if (proposed === project) { dialog.current?.close(); return; }
    const request = new AbortController();
    operation.current = request;
    setChecking(true);
    setIssue("");
    try {
      validateSociety(proposed);
      const files = projectFiles(proposed);
      if (files["live-session.json"]) await checkWorldInput(sessionInput(files), request.signal);
      request.signal.throwIfAborted();
      if (current.current !== project) throw Error("This project changed while the simulation was opening. Check the preview and apply again.");
      persist(true, proposed);
      dialog.current?.close();
    } catch (error) {
      if (!request.signal.aborted) setIssue(error instanceof Error ? error.message : String(error));
    } finally {
      operation.current = null;
      if (!request.signal.aborted) setChecking(false);
    }
  }
  return <dialog ref={dialog} className="world-builder" aria-labelledby="world-builder-title" onClose={close}>
    <form onSubmit={save}>
      <header className="form-head"><div><h2 id="world-builder-title">World builder</h2><p>{project.name}</p></div>
        <button type="button" className="icon-btn" aria-label="Close world builder" onClick={() => dialog.current?.close()}><Icon name="x" /></button></header>
      <div className="world-builder-body">
        <div className="builder-controls">
          <fieldset className="builder-section"><legend>Population</legend>
            <div className="builder-counts">
              {initial.supportsHouses && <CountField label="Houses" value={counts.houses ?? totals.houses}
                change={v => editCount("houses", v)} min={initial.minHouses} max={initial.maxHouses} />}
              <CountField label="Agents" value={counts.agents ?? totals.agents}
                change={v => editCount("agents", v)} min={initial.minAgents} max={initial.maxAgents} />
            </div>
            <small>{initial.supportsHouses ? "New residents get a home and a daytime place."
              : "New agents join the teams and rooms in this project."}</small>
          </fieldset>
          {capacity?.value && <WorldTransportFields settings={capacity.value} patch={transport}
            update={patch => { setIssue(""); setTransport(old => ({ ...old, ...patch })); }} />}
          {initial.supportsHouses && <WorldDailyLife installed={initial.facilities} additions={facilities}
            settings={dailyLife} choices={activities} onPlace={place}
            onRoutine={(id, enabled) => { setIssue(""); setActivities(old => ({ ...old, [id]: enabled })); }} />}
          {initial.supportsHouses && <WorldCivicPlaces names={civicNames} chosen={civic} onToggle={(kind, enabled) => {
            setIssue("");
            setCivic(old => enabled ? [...old.filter(k => k !== kind), kind] : old.filter(k => k !== kind));
          }} />}
          {eligible > 0 && <label className="builder-routines"><input type="checkbox" checked={fillExisting}
            onChange={e => { setIssue(""); setFillExisting(e.target.checked); }} />
            <span>Add daily routines for {eligible} {eligible === 1 ? "agent" : "agents"} without trips</span></label>}
        </div>
        <section className="builder-placement" aria-label="Placement preview"><h3>Placement preview</h3>
          <WorldPlacement project={preview} />
          <div className="builder-totals" aria-live="polite">
            {totals.supportsHouses && <span><b>{totals.houses}</b> {totals.houses === 1 ? "house" : "houses"}</span>}
            <span><b>{totals.agents}</b> {totals.agents === 1 ? "agent" : "agents"}</span>
            {journeys > 0 && <span><b>{journeys}</b> scheduled trips</span>}
          </div>
        </section>
      </div>
      {removed && <p className="builder-notice">Applying removes {removed} from this project.</p>}
      {issueText && <p className="builder-notice form-error" role="alert">{issueText}</p>}
      <footer className="form-foot"><button className="button quiet" type="button" onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="button ink" type="submit" disabled={checking || !proposed || !!capacity?.error || deferred !== counts}>
          {checking ? "Checking simulation…" : "Apply to world"}</button></footer>
    </form>
  </dialog>;
}

export function WorldBuilderLauncher({ project, persist }: { project: Society; persist: PersistDraft }): React.JSX.Element {
  const [open, setOpen] = React.useState(() => new URL(location.href).searchParams.get("builder") === "world");
  function toggle(show: boolean): void {
    const url = new URL(location.href);
    if (show) url.searchParams.set("builder", "world");
    else url.searchParams.delete("builder");
    if (url.href !== location.href) history.replaceState(history.state, "", url);
    setOpen(show);
  }
  return <>
    <button type="button" className="button project-action world-builder-launch" data-tone={worldActionTone} aria-label="World builder"
      title="World builder" aria-haspopup="dialog" onClick={() => toggle(true)}><Icon name="globe" />
      <span className="builder-full-label">World builder</span><span className="builder-short-label">Build</span></button>
    {open && <WorldBuilder key={project.id} project={project} persist={persist} close={() => toggle(false)} />}
  </>;
}
