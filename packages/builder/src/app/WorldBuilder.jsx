import * as React from "react";
import { routineCandidates } from "../daily-routines.js";
import { checkWorldInput } from "../live-engine.js";
import { sessionInput } from "../live-input.js";
import { validateSociety } from "../model.js";
import { projectFiles } from "../spawnfile.js";
import { readWorldActivities } from "../world-activities.js";
import { planWorldDraft, sizeWorldDraft } from "../world-builder.js";
import { populationInfo } from "../world-population.js";
import { readWorldTransport } from "../world-transport.js";
import { Icon } from "./Controls.jsx";
import { WorldDailyLife } from "./WorldDailyLife.jsx";
import { WorldPlacement } from "./WorldPlacement.jsx";
import { WorldTransportFields } from "./WorldTransportFields.jsx";

function attempt(operation) {
  try { return { value: operation() }; }
  catch (error) { return { error: error.message }; }
}

function CountField({ label, value, change, min, max }) {
  return <label className="field"><span>{label}</span>
    <input type="number" step="1" min={min} max={max} required value={value}
      onChange={event => change(event.target.value)} /></label>;
}

function WorldBuilder({ project, persist, close }) {
  const dialog = React.useRef(null), operation = React.useRef(null), current = React.useRef(project);
  current.current = project;
  const [counts, setCounts] = React.useState({});
  const [transport, setTransport] = React.useState({});
  const [facilities, setFacilities] = React.useState({}), [activities, setActivities] = React.useState({});
  const [fillExisting, setFillExisting] = React.useState(false);
  const [issue, setIssue] = React.useState(""), [checking, setChecking] = React.useState(false);
  const deferred = React.useDeferredValue(counts);
  const initial = React.useMemo(() => populationInfo(project), [project]);
  const dailyLife = React.useMemo(() => readWorldActivities(project), [project]);
  const populated = React.useMemo(() => attempt(() => sizeWorldDraft(project, deferred, initial, facilities)), [project, deferred, initial, facilities]);
  const base = populated.value;
  const capacity = React.useMemo(() => base && attempt(() => readWorldTransport(base, { capacity: true })), [base]);
  const proposal = React.useMemo(() => base && attempt(() => planWorldDraft(project, base, transport, fillExisting, activities)),
    [project, base, transport, fillExisting, activities]);
  const proposed = proposal?.value;
  const preview = proposed || base || project;
  const totals = React.useMemo(() => populationInfo(preview), [preview]);
  const eligible = React.useMemo(() => routineCandidates(project).length, [project]);
  const issueText = populated.error || capacity?.error || proposal?.error || issue;
  const journeys = preview.people.reduce((sum, person) => sum + (person.trips?.length || 0), 0);
  const removed = [["houses", "house"], ["agents", "agent"]].map(([key, noun]) => [initial[key] - totals[key], noun])
    .filter(([n]) => n > 0).map(([n, noun]) => n + " generated " + noun + (n === 1 ? "" : "s")).join(" and ");
  React.useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => { operation.current?.abort(); if (el.open) el.close(); };
  }, []);
  function editCount(field, value) {
    setIssue("");
    setCounts(old => ({ ...old, [field]: value }));
  }
  function place(id, activity, enabled) {
    setIssue("");
    setFacilities(old => ({ ...old, [id]: enabled }));
    if (!enabled) setActivities(old => { const next = { ...old }; delete next[activity]; return next; });
  }
  async function save(event) {
    event.preventDefault();
    if (!proposed || deferred !== counts || operation.current) return;
    if (proposed === project) { dialog.current.close(); return; }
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
      if (!request.signal.aborted) setIssue(error.message);
    } finally {
      operation.current = null;
      if (!request.signal.aborted) setChecking(false);
    }
  }
  return <dialog ref={dialog} className="world-builder" aria-labelledby="world-builder-title" onClose={close}>
    <form onSubmit={save}>
      <header className="form-head"><div><h2 id="world-builder-title">World builder</h2><p>{project.name}</p></div>
        <button type="button" className="icon-btn" aria-label="Close world builder" onClick={() => dialog.current.close()}><Icon name="x" /></button></header>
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
      <footer className="form-foot"><button className="button quiet" type="button" onClick={() => dialog.current.close()}>Cancel</button>
        <button className="button ink" type="submit" disabled={checking || !proposed || !!capacity?.error || deferred !== counts}>
          {checking ? "Checking simulation…" : "Apply to world"}</button></footer>
    </form>
  </dialog>;
}

export function WorldBuilderLauncher({ project, persist }) {
  const [open, setOpen] = React.useState(() => new URL(location.href).searchParams.get("builder") === "world");
  function toggle(show) {
    const url = new URL(location.href);
    if (show) url.searchParams.set("builder", "world");
    else url.searchParams.delete("builder");
    if (url.href !== location.href) history.replaceState(history.state, "", url);
    setOpen(show);
  }
  return <>
    <button type="button" className="button project-action world-builder-launch" aria-label="World builder"
      title="World builder" aria-haspopup="dialog" onClick={() => toggle(true)}><Icon name="globe" />
      <span className="builder-full-label">World builder</span><span className="builder-short-label">Build</span></button>
    {open && <WorldBuilder key={project.id} project={project} persist={persist} close={() => toggle(false)} />}
  </>;
}
