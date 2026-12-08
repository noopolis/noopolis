// Each agent's mind as its profile sets it, and the one mind worker per society that runs them.
// The profile choice is a browser setting; memories live in Mneme inside the worker; messages in its Moltnet.
export type MindBody = "mechanical" | "custom" | "llm";
export type MindRules = "deterministic" | "stochastic";

export interface AgentMind {
  body: MindBody;
  rules: MindRules;
  voice: boolean;
}

export const defaultMind: AgentMind = { body: "mechanical", rules: "deterministic", voice: false };

export interface MindEvent {
  kind: "act" | "voice" | "state";
  agent?: string;
  text?: string;
  reason?: string;
  body?: string;
  beat?: number;
  phase?: "running" | "idle";
  holding?: boolean;
  note?: string;
}

export interface MindHistory {
  messages: { from: string; text: string; room: string }[];
  contacts: string[];
}

export interface MindMemory { id: string; text: string }

const storeKey = (projectId: string): string => "noopolis-minds/" + projectId;

/** The agents whose mind was set in their profile. */
export function agentMinds(projectId: string): Record<string, AgentMind> {
  try {
    const raw = localStorage.getItem(storeKey(projectId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, AgentMind>) : {};
  } catch {
    return {};
  }
}

export function saveAgentMind(projectId: string, agentId: string, mind: AgentMind): void {
  const all = { ...agentMinds(projectId), [agentId]: mind };
  try {
    localStorage.setItem(storeKey(projectId), JSON.stringify(all));
  } catch {
    // Private windows may refuse storage; the choice then lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent("noopolis-mind-profile", { detail: { projectId, agentId } }));
}

const workers = new Map<string, Worker>();
const listeners = new Set<(projectId: string, event: MindEvent) => void>();
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let asked = 0;

/** The mind worker for a society, created on first use. */
export function mindWorker(projectId: string): Worker {
  let worker = workers.get(projectId);
  if (!worker) {
    worker = new Worker(new URL("../../../scripts/mind-session-worker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (message: MessageEvent<{ kind?: string; id?: number; ok?: boolean; value?: unknown; error?: string }>) => {
      const data = message.data;
      if (data.kind === "reply" && typeof data.id === "number") {
        const pending = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.ok) pending?.resolve(data.value);
        else pending?.reject(Error(data.error ?? "The mind worker failed."));
        return;
      }
      if (data.kind !== "act" && data.kind !== "voice" && data.kind !== "state") return;
      const event = data as MindEvent;
      if (event.kind === "voice") window.dispatchEvent(new CustomEvent("noopolis-mind-voice", { detail: { agent: event.agent, text: event.text } }));
      if (event.kind === "state") window.dispatchEvent(new CustomEvent("noopolis-mind-hold", { detail: event.holding === true }));
      for (const listener of listeners) listener(projectId, event);
    });
    workers.set(projectId, worker);
  }
  return worker;
}

export function onMindEvent(listener: (projectId: string, event: MindEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

type Ask =
  | { op: "history" | "memories"; agent: string }
  | { op: "edit-memory"; agent: string; memoryId: string; text: string }
  | { op: "add-memory"; agent: string; text: string };

export function askMind(projectId: string, request: Ask): Promise<unknown> {
  asked += 1;
  const id = asked;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    mindWorker(projectId).postMessage({ type: "ask", id, ...request });
  });
}

/** Starts every agent whose mind was set in its profile. The city clock keeps running unless `wait` is set. */
export function startProfileRun(projectId: string, people: readonly { id: string; name: string }[], options: { key: string; model: string; wait: boolean }): number {
  const minds = agentMinds(projectId);
  const agents = people.filter((person) => minds[person.id]).map((person) => ({ id: person.id, name: person.name, ...defaultMind, ...minds[person.id] }));
  mindWorker(projectId).postMessage({ type: "society", agents, key: options.key, model: options.model, wait: options.wait, seed: projectId, beatMs: 1500 });
  return agents.length;
}

export function stopProfileRun(projectId: string): void {
  workers.get(projectId)?.postMessage({ type: "society-stop" });
}
