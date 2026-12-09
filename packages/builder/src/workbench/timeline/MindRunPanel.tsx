// Mind run settings. Models and keys come from Settings > Providers; the run's default model is for agents
// without one of their own and for the narrator voice.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Action } from "../../ui/components.ts";
import { agentModels, mindWorker, ModelChoice, onMindEvent, startProfileRun, stopProfileRun, useConfiguredModels } from "../shared/index.ts";

type Phase = "idle" | "running" | "waiting";
type Line = { agent: string; text: string; kind?: string };
type Status = { phase: Phase; agent: string; tick: number; holding: boolean; lines: Line[]; note: string };

const holdClock = (holding: boolean): void => {
  window.dispatchEvent(new CustomEvent("noopolis-mind-hold", { detail: holding }));
};

const hooked = new Set<string>();

type Recorded = { agent: string; asked: number; applied: number };

export function MindRunPanel({ project, cityTick }: { project: Society; cityTick: number }): React.JSX.Element {
  const projectId = project.id, people = project.people;
  const configured = useConfiguredModels();
  const [model, setModel] = React.useState("");
  const chosen = configured.some((row) => row.ref === model) ? model : configured[0]?.ref ?? "";
  const city = React.useRef(cityTick);
  city.current = cityTick;
  const liveTick = (): number => Number(document.querySelector(".live-dock")?.getAttribute("data-live-tick") ?? city.current);
  const pending = React.useRef<{ agent: string; asked: number }[]>([]);
  const [records, setRecords] = React.useState<Recorded[]>([]);
  const [status, setStatus] = React.useState<Status>({ phase: "idle", agent: "", tick: 0, holding: false, lines: [], note: "" });
  const [mode, setMode] = React.useState("profiles");
  const names = React.useMemo(() => new Map(people.map((person) => [person.id, person.name])), [people]);
  React.useEffect(() => onMindEvent((project, event) => {
    if (project !== projectId) return;
    if (event.kind === "state") {
      setStatus((old) => ({ ...old, phase: event.phase === "idle" ? "idle" : "running", holding: event.holding === true, note: event.note ?? "" }));
      return;
    }
    const who = names.get(event.agent ?? "") ?? event.agent ?? "";
    const quoted = "\u201c" + (event.text ?? "") + "\u201d";
    const text = event.kind === "voice" ? quoted : event.kind === "say" ? "says at " + (event.where ?? "") + ": " + quoted : (event.text ?? "") + " (" + (event.reason ?? "") + ")";
    setStatus((old) => ({ ...old, lines: [...old.lines, { agent: who, text, kind: event.kind }].slice(-30) }));
  }), [projectId, names]);
  const [wait, setWait] = React.useState(false);
  const waitRef = React.useRef(wait);
  waitRef.current = wait;

  function worker(): Worker {
    const current = mindWorker(projectId);
    if (!hooked.has(projectId)) {
      hooked.add(projectId);
      current.addEventListener("message", (message: MessageEvent<Status & { kind?: string }>) => {
        const next = message.data;
        if (next.kind) return;
        if (next.phase === "waiting" && next.agent && !pending.current.some((row) => row.agent === next.agent))
          pending.current.push({ agent: next.agent, asked: liveTick() });
        if (next.lines.length && pending.current.length) {
          const applied = liveTick();
          const done = pending.current.splice(0);
          setRecords((old) => [...old, ...done.map((row) => ({ ...row, applied }))]);
        }
        setStatus(next);
        holdClock(waitRef.current && next.phase !== "idle");
      });
    }
    return current;
  }

  function start(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    pending.current = [];
    setRecords([]);
    if (mode === "profiles") {
      const { missing } = agentModels(project, chosen);
      if (missing.length) {
        setStatus((old) => ({ ...old, note: "No model for " + missing.join(", ") + ". Add one in Settings > Providers." }));
        return;
      }
      const count = startProfileRun(project, { model: chosen, wait });
      setStatus({ phase: "running", agent: "", tick: 0, holding: false, lines: [], note: count ? "started" : "no profiles" });
      return;
    }
    if (wait) holdClock(true);
    worker().postMessage({ type: "start", societyId: projectId, mode, key: "", wait });
  }

  function stop(): void {
    stopProfileRun(projectId);
    worker().postMessage({ type: "stop" });
    holdClock(false);
  }

  const running = status.phase !== "idle";
  const waitingOn = status.phase === "waiting" && status.agent ? names.get(status.agent) ?? status.agent : "";
  return (
    <form className="live-settings mind-run" aria-label="Mind run" data-mind-tick={status.tick} data-mind-holding={status.holding} data-mind-mode={mode} data-mind-status={status.phase} data-mind-note={status.note} onSubmit={start}>
      <div className="mind-run-status" data-mind-log data-phase={running ? "running" : "idle"}>
        <span className="mind-now-dot" aria-hidden="true" />
        <b>{running ? "Running" : "Idle"}</b>
        <span className="t-clip">{running ? (waitingOn ? "Waiting on " + waitingOn : "Not waiting") : "Start a run to wake the minds"}</span>
        <time>tick {status.tick}</time>
      </div>
      <div className="mind-run-group">
        <span className="mind-run-caption">Who decides</span>
        <div className="mind-actors" role="radiogroup" aria-label="Actors">
          {([["profiles", "Profiles"], ["deterministic", "Deterministic"], ["stochastic", "Stochastic"], ["llm", "Model"]] as const).map(([value, text]) => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}>{text}</button>
          ))}
        </div>
      </div>
      <div className="mind-run-card">
        <label className="mind-switch">
          <span><b>Wait for agents</b><small>Hold the city clock until each mind answers.</small></span>
          <input name="wait" type="checkbox" role="switch" checked={wait} onChange={(event) => { setWait(event.target.checked); holdClock(event.target.checked); }} />
        </label>
        <div className="mind-run-row">
          <label htmlFor="mind-run-model">Default model</label>
          <ModelChoice id="mind-run-model" name="model" label="Default model" value={chosen} onChange={setModel} />
        </div>
      </div>
      <small className="mind-run-note">
        For agents without a model of their own, and the narrator voice. Models and keys live in this browser only.{" "}
        <Action action="app-settings" id="providers" label="Providers" className="button quiet mind-run-providers" />
      </small>
      {running
        ? <button type="button" className="button outline" onClick={stop}>Stop</button>
        : <button type="submit" className="button ink">Start mind run</button>}
      {(status.lines.length > 0 || records.length > 0) && <span className="mind-run-caption">Activity</span>}
      <ul className="live-log mind-run-log" data-mind-lines>
        {status.lines.map((line, index) => <li key={line.agent + index} data-kind={line.kind}><b>{line.agent}</b><span>{line.text}</span></li>)}
        {records.map((row) => <li key={row.agent + row.asked} data-asked-tick={row.asked} data-applied-tick={row.applied}><b>{row.agent}</b><span>asked {row.asked}, applied {row.applied}</span></li>)}
      </ul>
    </form>
  );
}
