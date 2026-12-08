// The run panel. The key stays in this component and the worker. It is never written to storage.
import * as React from "react";

const holdClock = (holding: boolean): void => {
  window.dispatchEvent(new CustomEvent("noopolis-mind-hold", { detail: holding }));
};

const workers = new Map<string, Worker>();

export function MindRunPanel({ projectId }: { projectId: string }): React.JSX.Element {
  const keyRef = React.useRef<HTMLInputElement>(null);
  const [tick, setTick] = React.useState(0);
  const [holding, setHolding] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [mode, setMode] = React.useState("llm");

  function start(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const key = keyRef.current?.value ?? "";
    let worker = workers.get(projectId);
    if (!worker) {
      worker = new Worker(new URL("../../../scripts/mind-session-worker.ts", import.meta.url), { type: "module" });
      workers.set(projectId, worker);
      worker.onmessage = (message: MessageEvent<{ holding: boolean; tick: number; note: string }>) => {
        setHolding(message.data.holding);
        holdClock(message.data.holding);
        setTick(message.data.tick);
        setNote(message.data.note);
      };
    }
    if (mode === "llm") {
      setHolding(true);
      holdClock(true);
    }
    worker.postMessage({ type: "start", societyId: projectId, mode, key });
  }

  return (
    <form className="live-popover" aria-label="Mind run" data-mind-tick={tick} data-mind-holding={holding} data-mind-mode={mode} onSubmit={start}>
      <h2>Mind run</h2>
      <label>Actors
        <select name="mode" value={mode} onChange={(event) => setMode(event.target.value)}>
          <option value="deterministic">Deterministic</option>
          <option value="stochastic">Stochastic</option>
          <option value="llm">Model</option>
        </select>
      </label>
      <label>Model
        <select name="model" defaultValue="faux-1">
          <option value="faux-1">faux-1</option>
        </select>
      </label>
      <label>Key
        <input ref={keyRef} name="key" type="password" autoComplete="off" />
      </label>
      <button type="submit">Start mind run</button>
      <p data-mind-log>{note}</p>
    </form>
  );
}
