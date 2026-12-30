// The worker side of a profile run: start and stop the society, and answer the profile panel.
import type { ApplausePlace, ContagionConfig, DressRules, LiveEdit, NetworkSpec } from "@noopolis/model";
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import { addMemory, editMemory, listMemories } from "./society-memory.ts";
import type { MindConfigInput } from "./society-mind-config.ts";
import type { ScenePerson } from "./society-scene.ts";
import { startSociety, type WorldObservation } from "./society-mind.ts";
import { portAsk, type LocalAsk } from "./society-models.ts";
import type { RecordsCursor } from "./society-records.ts";
import { societyModule, type RunModel, type SocietyModule } from "./society-payload.ts";
import { saveHoldings } from "../src/simulation/live/index.ts";

export type SocietyRequest =
  | { type: "society"; mindConfig?: MindConfigInput; paused?: boolean; agents: AgentMindSpec[]; residents?: ScenePerson[]; seeds?: Record<string, string>; places: MindPlace[]; networks?: NetworkSpec[]; models: Record<string, RunModel>; narrator: RunModel | null; seed: string; beatMs: number; startDate?: string; calendarPlace?: ApplausePlace | undefined; focusPlace?: string; clothing?: DressRules; contagion?: ContagionConfig }
  | { type: "society-stop" }
  | { type: "society-reset" }
  | { type: "society-pause"; paused: boolean }
  | { type: "society-world"; observation: WorldObservation }
  | { type: "ask"; id: number; op: "history" | "memories" | "councils"; agent: string }
  | { type: "ask"; id: number; op: "edit-memory"; agent: string; memoryId: string; text: string }
  | { type: "ask"; id: number; op: "add-memory"; agent: string; text: string }
  | { type: "ask"; id: number; op: "export" }
  | { type: "ask"; id: number; op: "records"; cursor: RecordsCursor }
  | { type: "ask"; id: number; op: "record"; at: number; list?: "world" | "calls" }
  | { type: "ask"; id: number; op: "holding"; agent: string; tick?: number }
  | { type: "ask"; id: number; op: "till"; place: string }
  | { type: "ask"; id: number; op: "payments"; from: number }
  | { type: "ask"; id: number; op: "money" }
  | { type: "ask"; id: number; op: "edit"; agent: string; edit: LiveEdit }
  | { type: "ask"; id: number; op: "line"; agent: string; beat: number; text?: string };

let mind: Promise<SocietyModule> | undefined;
const loadSociety = (): Promise<SocietyModule> => {
  mind ??= import("./mind-payload-browser.ts").then(async (mod) => societyModule(await mod.loadMindModule()));
  return mind;
};
let society: Awaited<ReturnType<typeof startSociety>> | null = null;
// Bumped by every start and stop, so a society that finishes starting after a newer request stops at once.
let generation = 0;
let starting: Promise<void> | null = null;
let observation: WorldObservation | undefined, paused = false;
/** The last society stopped, kept until the next starts so its run can still be exported. */
let stopped: Awaited<ReturnType<typeof startSociety>> | null = null;
let local: LocalAsk | null = null;
/** The last society started, so a reset starts it again; and whether frames wait for the clock to come back to its start. */
let started: Extract<SocietyRequest, { type: "society" }> | null = null, restarting = false;

const isRequest = (data: unknown): data is SocietyRequest =>
  !!data && typeof data === "object" && "type" in data && (data.type === "society" || data.type === "society-stop" || data.type === "society-reset" || data.type === "society-pause" || data.type === "society-world" || data.type === "ask");

async function answer(request: Extract<SocietyRequest, { type: "ask" }>): Promise<unknown> {
  const loaded = await loadSociety();
  if (starting) await starting;
  switch (request.op) {
    case "history": return society ? society.history(request.agent) : { messages: [], contacts: [] };
    case "memories": return listMemories(loaded, request.agent);
    case "councils": return (society ?? stopped)?.councils(request.agent) ?? [];
    case "line": return (society ?? stopped)?.line(request.agent, request.beat, request.text) ?? null;
    case "edit-memory": return editMemory(loaded, request.agent, request.memoryId, request.text);
    case "add-memory": return addMemory(loaded, request.agent, request.text);
    case "export": return (society ?? stopped)?.files() ?? [];
    case "records": return (society ?? stopped)?.records(request.cursor) ?? null;
    case "record": return (society ?? stopped)?.record(request.at, request.list) ?? null;
    case "holding": return (society ?? stopped)?.holding(request.agent, request.tick) ?? null;
    case "till": return (society ?? stopped)?.till(request.place) ?? null;
    case "payments": return (society ?? stopped)?.payments(request.from) ?? null;
    case "money": return (society ?? stopped)?.money() ?? null;
    case "edit":
      if (!society) throw Error("The run is not live.");
      return society.edit(request.agent, request.edit);
  }
}

/** Handles a society message and returns true, or returns false for the older scripted runs. */
export function handleSociety(data: unknown, post: (message: object) => void, ports: readonly MessagePort[] = []): boolean {
  if (!isRequest(data)) return false;
  if (data.type === "society-world") {
    // After a confirmed reset, frames the old session still had in flight are dropped until the clock is back at its start.
    if (restarting && (data.observation.tick ?? 0) > 1) return true;
    restarting = false;
    observation = data.observation;
    society?.observe(data.observation);
    return true;
  }
  if (data.type === "society-pause") {
    paused = data.paused;
    society?.pause(paused);
    return true;
  }
  if (data.type === "society-stop") {
    generation += 1;
    society?.stop();
    stopped = society ?? stopped;
    society = null;
    return true;
  }
  if (data.type === "society-reset") {
    // A confirmed reset discards the run: its saved money goes, and the same society starts as a fresh run would.
    const last = started;
    if (!last) return true;
    generation += 1;
    society?.stop();
    society = stopped = null;
    observation = undefined;
    restarting = true;
    const mine = generation;
    void saveHoldings(last.seed, { agents: new Map(), tills: new Map() }).catch(() => {})
      .then(() => { if (mine === generation) handleSociety(last, post); });
    return true;
  }
  if (data.type === "society") {
    started = data;
    generation += 1;
    const mine = generation;
    paused = data.paused ?? false;
    observation = undefined;
    society?.stop();
    society = null;
    stopped = null;
    const port = ports[0];
    if (port) local = portAsk(port);
    const keys = [...Object.values(data.models), data.narrator].flatMap((run) => (run && "key" in run && run.key ? [run.key] : []));
    starting = loadSociety()
      .then((loaded) => startSociety(loaded, { ...data, savedProject: data.seed, local, post }))
      .then((started) => {
        if (mine !== generation) return started.stop();
        society = started;
        society.pause(paused);
        if (observation) society.observe(observation);
      })
      .catch((error: unknown) => {
        const text = error instanceof Error ? error.message : String(error);
        post({ kind: "state", phase: "idle", note: keys.reduce((scrubbed, key) => scrubbed.split(key).join("[redacted]"), text) });
      }).finally(() => { if (mine === generation) starting = null; });
    return true;
  }
  void answer(data).then(
    (value) => post({ kind: "reply", id: data.id, ok: true, value: value ?? null }),
    (error: unknown) => post({ kind: "reply", id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
  return true;
}
