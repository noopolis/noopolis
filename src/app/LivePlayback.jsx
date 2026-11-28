import * as React from "react";
import { createPortal } from "react-dom";
import { projectFiles } from "../spawnfile.js";
import { sessionInput } from "../live-input.js";
import { cityEnvironment } from "../city-environment.js";
import { openWorldWorker } from "../live-engine.js";
import { LiveSettings } from "./LiveSettings.jsx";
import { LiveTransit, LiveVehicles } from "./LiveVehicles.jsx";
import { readPublicTransport } from "../public-transport.js";
import { frameTransition } from "../live-motion.js";
import { mergeRoadChanges } from "../street-road-changes.js";
import { saveDownload } from "../io.js";

function inputFor(project) {
  try {
    if (!project.people.length && !project.worldFiles?.Simfile && !cityEnvironment(project)) return {};
    const input = sessionInput(projectFiles(project));
    return { key: JSON.stringify(input), input };
  } catch (error) { return { error: error.message }; }
}

function pilot(input) {
  return new Promise((resolve, reject) => {
    const worker = openWorldWorker();
    const timer = setTimeout(() => finish(new Error("The session took too long to open.")), 15000);
    function finish(error) { clearTimeout(timer); worker.terminate(); if (error) reject(error); else resolve(); }
    worker.onerror = e => finish(new Error(e.message || "Could not start the simulation."));
    worker.onmessage = ({ data }) => finish(data.type === "error" ? new Error(data.message) : null);
    worker.postMessage({ type: "open", input });
  });
}

function eventLines(data, project, input) {
  const name = id => project.people.find(p => p.id === id)?.name || id;
  const place = id => input.places[id]?.label || id;
  const lines = data.messages.map(m => m.status === "delivered" ? name(m.from) + " · " + m.text : name(m.from) + " · Message refused (" + m.reason + ")");
  for (const e of data.events) {
    if (e.kind === "presence.left") lines.push(name(e.actor) + " left " + place(e.target));
    else if (e.kind === "presence.arrived") lines.push(name(e.actor) + " arrived at " + place(e.target));
    else if (e.kind === "navigation.closed" || e.kind === "navigation.opened")
      lines.push((input.settings.roadLabels?.[e.target] || e.target) + (e.kind === "navigation.closed" ? " closed" : " reopened"));
    else if (e.kind === "world.dm" || e.kind === "world.message") lines.push("World · " + (e.payload.content || e.payload.value));
    else if (e.kind === "rule.fired") lines.push(e.actor.replaceAll("_", " "));
  }
  for (const act of data.actResults)
    if (act.status === "rejected") lines.push("Action refused · " + (act.reason || act.code));
  return lines.map(text => ({ tick: data.frame.tick, text }));
}
const weatherText = (w, phase) => w.rain >= .35 ? "Rain" : w.rain >= .05 ? "Drizzle" : w.wind > .6 ? "Windy"
  : w.cloud > .45 ? "Cloudy" : (phase === "night" || w.sun < .4) ? "Clear" : "Sunny";
const timeText = localMinutes => {
  const minutes = Math.floor(localMinutes % 1440);
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
};

export function LivePlayback({ project, revision, target, handle, persist }) {
  const prepared = React.useMemo(() => inputFor(project), [project, revision]);
  const worker = React.useRef(null), busy = React.useRef(false);
  const recorder = React.useRef(null);
  const [recording, setRecording] = React.useState(false);
  const frameRef = React.useRef(null);
  const previousFrame = React.useRef(null);
  const playback = React.useRef({});
  const roads = React.useRef({ edits: [], preview: null });
  const panelRef = React.useRef(null);
  const [output, setOutput] = React.useState(null), [error, setError] = React.useState("");
  const [running, setRunning] = React.useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches), [looping, setLooping] = React.useState(true);
  const [visible, setVisible] = React.useState(() => !document.hidden);
  React.useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  const [speed, setSpeed] = React.useState(1), [panel, setPanel] = React.useState("");
  const [entries, setEntries] = React.useState([]);
  const trigger = React.useRef(null), settingsTrigger = React.useRef(null), heading = React.useRef(null);
  const projectRef = React.useRef(project);
  projectRef.current = project;
  React.useEffect(() => {
    const panel = target?.closest(".map-panel");
    if (!panel) return;
    panelRef.current = panel;
    const changeRoad = ({ detail }) => worker.current?.postMessage({ type: "road", id: detail.id, closed: detail.closed });
    panel.addEventListener("noopolis-road-change", changeRoad);
    return () => { panel.removeEventListener("noopolis-road-change", changeRoad); panelRef.current = null; };
  }, [target]);
  function show(frame, animate) {
    const preview = roads.current.preview;
    handle.current?.setLiveFrame(frame && preview ? { ...frame, ...preview } : frame, animate);
  }
  React.useEffect(() => {
    setOutput(null); setError(""); setEntries([]); previousFrame.current = null; frameRef.current = null; playback.current = {};
    roads.current = { edits: [], preview: null };
    if (!prepared.input) { handle.current?.setLiveFrame(null); return; }
    let engine;
    try { engine = openWorldWorker(); }
    catch (err) { setError(err.message); return; }
    worker.current = engine;
    busy.current = true;
    engine.onmessage = ({ data }) => {
      if (data.type === "road-error") {
        panelRef.current?.querySelector("#orbit")?.dispatchEvent(new CustomEvent("noopolis-road-error", { detail: data }));
        return;
      }
      if (data.type === "road-changed") {
        roads.current.edits = mergeRoadChanges(roads.current.edits, [data.change]);
        roads.current.preview = { closedRoads: data.closedRoads, roadsNextPass: data.nextPass };
        show(playback.current.shown || frameRef.current);
        const design = projectRef.current;
        design.liveSession ??= {};
        design.liveSession.roadChanges = mergeRoadChanges(design.liveSession.roadChanges, [data.change]);
        persist(false, { keepPlaying: true });
        return;
      }
      busy.current = false;
      if (data.type === "error") { setError(data.message); setRunning(false); return; }
      roads.current.preview = null;
      if (!data.frame.daylight && Number.isFinite(data.localMinute)) data.frame = { ...data.frame, localMinute: data.localMinute };
      previousFrame.current = frameRef.current;
      frameRef.current = data.frame;
      const lines = eventLines(data, projectRef.current, prepared.input);
      setEntries(old => [...(data.frame.tick === 0 ? [] : old), ...lines].slice(-80));
      setOutput(data);
    };
    engine.onerror = event => { busy.current = false; setError(event.message || "The world worker could not open."); setRunning(false); };
    engine.postMessage({ type: "open", input: prepared.input });
    return () => { engine.terminate(); worker.current = null; recorder.current?.terminate(); recorder.current = null; };
  }, [prepared.key, project.id, handle]);
  React.useEffect(() => { setRecording(false); }, [prepared.key]);
  React.useEffect(() => { if (target) show(playback.current.shown || frameRef.current); }, [target, handle]);
  React.useLayoutEffect(() => {
    if (!target || !output || !visible) return;
    const state = playback.current;
    if (state.frame !== output.frame) {
      state.frame = output.frame;
      state.fraction = 0;
      state.blend = !matchMedia("(prefers-reduced-motion: reduce)").matches && frameTransition(previousFrame.current, output.frame,
        !!target.closest(".map-panel")?.querySelector("[data-idle-actors]"));
    } else if (!running && state.shown) {
      show(state.shown);
      return;
    }
    if (!running || !state.blend || state.fraction >= 1) {
      state.shown = output.frame;
      state.fraction = 1;
      show(output.frame);
      return;
    }
    let raf = 0, drawn = -Infinity;
    const start = performance.now() - state.fraction * 650 / speed;
    const paint = now => {
      const part = Math.min(1, (now - start) / (650 / speed));
      if (part >= 1 || now - drawn >= 16) {
        state.fraction = part;
        state.shown = state.blend(part);
        show(state.shown, true);
        drawn = now;
      }
      if (part < 1) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [target, output, running, speed, handle, visible]);
  function command(type) {
    if (busy.current || !worker.current) return;
    busy.current = true;
    worker.current.postMessage({ type });
  }
  React.useEffect(() => {
    if (!visible || !target || !running || !output || error) return;
    if (output.done && !looping) {
      if (!busy.current) setRunning(false);
      return;
    }
    const clock = setTimeout(() => command(output.done ? "loop" : "step"), 650 / speed);
    return () => clearTimeout(clock);
  }, [target, running, output, looping, speed, error, visible]);
  React.useEffect(() => {
    if (!panel) return;
    heading.current?.focus({ preventScroll: true });
    const escape = e => { if (e.key === "Escape" && !e.target.closest?.("dialog")) { e.stopPropagation(); close(); } };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [panel]);
  function close() {
    (panel === "settings" ? settingsTrigger : trigger).current?.focus();
    setPanel("");
  }
  function downloadRun() {
    if (recorder.current) return;
    const runner = openWorldWorker(), chunks = [];
    recorder.current = runner;
    setRecording(true);
    const finish = () => { runner.terminate(); recorder.current = null; setRecording(false); };
    runner.onmessage = ({ data }) => {
      if (data.type === "chunk") { chunks.push(data.chunk); return; }
      if (data.type === "complete") saveDownload(project.id + "-session.jsonl", new Blob(chunks), "application/x-ndjson");
      else setError(data.message);
      finish();
    };
    runner.onerror = e => { setError(e.message || "The recording could not finish."); finish(); };
    runner.postMessage({ type: "record", input: prepared.input, roadChanges: roads.current.edits });
  }
  if (!target || (!prepared.input && !prepared.error)) return null;
  const failure = prepared.error || error;
  const w = output?.frame.weather;
  const phase = output?.frame.daylight?.phase;
  const sky = [phase && phase[0].toUpperCase() + phase.slice(1), w && weatherText(w, phase)].filter(Boolean).join(" · ");
  async function save(next) {
    const { input, error: invalid } = inputFor(next);
    if (invalid) throw Error(invalid);
    await pilot(input);
    const placesChanged = JSON.stringify(project.outdoorPlaces || []) !== JSON.stringify(next.outdoorPlaces || []);
    const transportChanged = JSON.stringify(readPublicTransport(project)) !== JSON.stringify(readPublicTransport(next));
    for (const key of ["worldFiles", "liveSession", "liveWeather", "liveDecisions", "outdoorPlaces"]) {
      if (next[key] === undefined) delete project[key];
      else project[key] = next[key];
    }
    for (const updated of next.people) {
      const current = project.people.find(person => person.id === updated.id);
      if (updated.trips && JSON.stringify(updated.trips) !== JSON.stringify(current.trips)) current.trips = updated.trips;
    }
    persist(placesChanged || transportChanged);
    setRunning(true);
  }
  return createPortal(<div className="live-dock" aria-label="Live simulation" data-live-tick={output?.frame.tick} data-live-loop={output?.frame.loop}>
    <div className="live-strip">
      {!failure && <button type="button" className="live-play" aria-label={running ? "Pause live simulation" : "Play live simulation"} onClick={() => {
        if (!running && output?.done) command("restart");
        setRunning(!running);
      }}><span aria-hidden="true">{running ? "Ⅱ" : "▶"}</span></button>}
      <button type="button" ref={trigger} aria-label="Show session activity" aria-expanded={panel === "activity"} onClick={() => setPanel(panel === "activity" ? "" : "activity")}>
        <span className={"live-dot" + (running && !failure ? " on" : "")} />{failure ? "Session issue" : output ? timeText(output.localMinute ?? prepared.input.settings.startMinute + output.simTime / 60) : "Opening"}
        {sky && <span className="live-sky">{sky}</span>}</button>
      <button type="button" ref={settingsTrigger} aria-label="Edit live session" aria-expanded={panel === "settings"} onClick={() => setPanel(panel === "settings" ? "" : "settings")}>Session</button>
    </div>
    {panel && <section className="live-popover" role="region" aria-label={panel === "activity" ? "Session activity" : "Session settings"}>
      <header><h2 tabIndex="-1" ref={heading}>{panel === "activity" ? "Session activity" : "Session settings"}</h2><button type="button" aria-label="Close session panel" onClick={close}>×</button></header>
      {failure && <p role="alert">{failure}</p>}
      {panel === "settings" && prepared.input && <LiveSettings project={project} input={prepared.input} onSave={save} close={close} />}
      {panel === "activity" && output && <><div className="live-transport">
        <button type="button" onClick={() => command("restart")}>Restart</button>
        <label>Speed<select value={speed} onChange={e => setSpeed(Number(e.target.value))}>{[0.5, 1, 2, 4].map(n => <option value={n} key={n}>{n}×</option>)}</select></label>
        <label><input type="checkbox" checked={looping} onChange={e => setLooping(e.target.checked)} /> Loop</label>
      </div><p>Tick {output.frame.tick + 1} of {prepared.input.settings.ticks} · Pass {output.frame.loop + 1}</p>
      <LiveVehicles project={project} input={prepared.input} target={target} frame={output.frame} close={close} />
      <LiveTransit frame={output.frame} stops={prepared.input.transitStops} minutesPerTick={prepared.input.minutesPerTick} />
      {w && <dl className="live-conditions">{["sun", "cloud", "rain", "wet", "wind"].map(key =>
        <div key={key}><dt>{key === "wet" ? "Wet ground" : key}</dt><dd>{Math.round(w[key] * 100)}%</dd></div>)}
        <div><dt>Wind direction</dt><dd>{Math.round(w.direction)}°</dd></div></dl>}
      {!!output.warnings.length && <details><summary>World notes ({output.warnings.length})</summary>{output.warnings.map((line, i) => <p key={i}>{line}</p>)}</details>}
      <ol className="live-log">{entries.slice(-12).reverse().map((e, i) => <li key={i}><span>{e.tick}</span>{e.text}</li>)}</ol>
      <button className="button outline" type="button" disabled={recording} onClick={downloadRun} title="Record the current design from tick zero as JSONL">{recording ? "Recording…" : "Download session"}</button></>}
    </section>}
  </div>, target);
}
