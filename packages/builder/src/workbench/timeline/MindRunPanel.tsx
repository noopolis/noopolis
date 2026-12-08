// Mind run settings. The key stays in this form and the worker. It is never written to storage.
import * as React from "react";
import models from "./mind-models.json" with { type: "json" };

type Phase = "idle" | "running" | "waiting";
type Line = { agent: string; text: string };
type Status = { phase: Phase; agent: string; tick: number; holding: boolean; lines: Line[]; note: string };

const holdClock = (holding: boolean): void => {
  window.dispatchEvent(new CustomEvent("noopolis-mind-hold", { detail: holding }));
};

const workers = new Map<string, Worker>();
const groups = models.reduce<Record<string, string[]>>((all, model) => {
  (all[model.provider] ??= []).push(model.id);
  return all;
}, {});

type Recorded = { agent: string; asked: number; applied: number };

export function MindRunPanel({ projectId, cityTick }: { projectId: string; cityTick: number }): React.JSX.Element {
  const keyRef = React.useRef<HTMLInputElement>(null);
  const city = React.useRef(cityTick);
  city.current = cityTick;
  const liveTick = (): number => Number(document.querySelector(".live-dock")?.getAttribute("data-live-tick") ?? city.current);
  const pending = React.useRef<{ agent: string; asked: number }[]>([]);
  const [records, setRecords] = React.useState<Recorded[]>([]);
  const [status, setStatus] = React.useState<Status>({ phase: "idle", agent: "", tick: 0, holding: false, lines: [], note: "" });
  const [mode, setMode] = React.useState("llm");
  const [wait, setWait] = React.useState(false);
  const waitRef = React.useRef(wait);
  waitRef.current = wait;
  const [showKey, setShowKey] = React.useState(false);

  function worker(): Worker {
    let current = workers.get(projectId);
    if (!current) {
      current = new Worker(new URL("../../../scripts/mind-session-worker.ts", import.meta.url), { type: "module" });
      workers.set(projectId, current);
      current.onmessage = (message: MessageEvent<Status>) => {
        const next = message.data;
        if (next.phase === "waiting" && next.agent && !pending.current.some((row) => row.agent === next.agent))
          pending.current.push({ agent: next.agent, asked: liveTick() });
        if (next.lines.length && pending.current.length) {
          const applied = liveTick();
          const done = pending.current.splice(0);
          setRecords((old) => [...old, ...done.map((row) => ({ ...row, applied }))]);
        }
        setStatus(next);
        holdClock(waitRef.current && next.phase !== "idle");
      };
    }
    return current;
  }

  function start(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const key = keyRef.current?.value ?? "";
    const model = new FormData(event.currentTarget).get("model");
    pending.current = [];
    setRecords([]);
    if (wait) holdClock(true);
    worker().postMessage({ type: "start", societyId: projectId, mode, key, wait, model: String(model ?? "faux-1") });
  }

  function stop(): void {
    worker().postMessage({ type: "stop" });
    holdClock(false);
  }

  const waitingOn = status.phase === "waiting" && status.agent ? status.agent : "none";
  const label = status.phase === "idle" ? "Idle · tick " + status.tick : "Running · tick " + status.tick + " · waiting on " + waitingOn;
  return (
    <form className="live-settings" aria-label="Mind run" data-mind-tick={status.tick} data-mind-holding={status.holding} data-mind-mode={mode} data-mind-status={status.phase} data-mind-note={status.note} onSubmit={start}>
      <p data-mind-log>{label}</p>
      <div className="mind-actors" role="radiogroup" aria-label="Actors">
        {([["deterministic", "Deterministic"], ["stochastic", "Stochastic"], ["llm", "Model"]] as const).map(([value, text]) => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}>{text}</button>
        ))}
      </div>
      <label className="mind-switch">Wait for agents
        <input name="wait" type="checkbox" role="switch" checked={wait} onChange={(event) => { setWait(event.target.checked); holdClock(event.target.checked); }} />
      </label>
      <label>Model
        <select className="mind-model" name="model" defaultValue="faux/faux-1">
          {Object.entries(groups).map(([provider, ids]) => (
            <optgroup key={provider} label={provider}>{ids.map((id) => <option key={provider + id} value={provider + "/" + id}>{id}</option>)}</optgroup>
          ))}
        </select>
      </label>
      <label>Key
        <span className="live-fields">
          <input ref={keyRef} name="key" type={showKey ? "text" : "password"} autoComplete="off" />
          <button type="button" className="button outline" onClick={() => setShowKey((shown) => !shown)}>{showKey ? "Hide" : "Show"}</button>
        </span>
      </label>
      {status.phase === "idle"
        ? <button type="submit" className="button ink">Start mind run</button>
        : <button type="button" className="button outline" onClick={stop}>Stop</button>}
      <ul className="live-log" data-mind-lines>
        {status.lines.map((line, index) => <li key={line.agent + index}><span>{line.agent}</span>{line.text}</li>)}
        {records.map((row) => <li key={row.agent + row.asked} data-asked-tick={row.asked} data-applied-tick={row.applied}><span>{row.agent}</span>asked {row.asked}, applied {row.applied}</li>)}
      </ul>
    </form>
  );
}
