// One agent's memories in the browser: Mneme's IndexedDB ledger, read and written only through Daimon's memory tools.
import type { AgentTool, MemoryBinding, MemoryLedger, MemoryRuntime, SocietyModule } from "./society-payload.ts";

// secret: Mneme holds it as sensitive or secret, so the recall policy redacts it from others.
export interface MemoryEntry { id: string; text: string; secret?: boolean }

interface AgentMemory {
  runtime: MemoryRuntime;
  ledger: MemoryLedger;
  tools: AgentTool[];
  binding: MemoryBinding;
  contextRef: object;
}

const banks = new Map<string, AgentMemory>();
// The browser keeps each bank in IndexedDB; Node (the tests) keeps it in memory.
const LEDGER = typeof indexedDB === "undefined" ? "memory" : "indexeddb";
let turn = 0;
/** First memories by agent. Writing them is the most expensive part of a start, and the bank of a person without a model is
 *  read only when a profile, an export or the person asks for it. */
const first = new Map<string, () => Promise<void>>();
/** `write` runs once, before the bank is read or written for the first time. */
export function rememberLater(agentId: string, write: () => Promise<void>): void {
  let written: Promise<void> | undefined;
  first.set(agentId, () => (written ??= write()));
}
/** Resolves once the agent's first memories are in its bank. */
export const firstMemories = async (agentId: string): Promise<void> => first.get(agentId)?.();

export function agentMemory(mind: SocietyModule, agentId: string): AgentMemory {
  let bank = banks.get(agentId);
  if (!bank) {
    const contextRef = {};
    const { runtime, ledger } = mind.openBrowserMemory({ agentId, runId: "noopolis-browser", ledger: LEDGER });
    bank = {
      runtime,
      ledger,
      contextRef,
      tools: mind.createMemoryAgentTools({ agentId, memory: runtime, contextRef, mode: "awake" }),
      binding: mind.createMemoryToolBinding(contextRef),
    };
    banks.set(agentId, bank);
  }
  return bank;
}

/** Opens a trusted memory turn, runs `work`, and releases the tools. Returns the prepared prompt to `work`. */
export async function withMemoryTurn<T>(mind: SocietyModule, agentId: string, kind: "manual" | "schedule", text: string, work: (bank: AgentMemory, prompt: string) => Promise<T>): Promise<T> {
  const bank = agentMemory(mind, agentId);
  turn += 1;
  const eventId = "daimon:" + agentId + "-" + kind + "-" + Date.now() + "-" + turn;
  const prepared = await bank.runtime.prepareTurn({ eventId, kind, text, context: mind.readMemoryContext({ kind, text }) });
  bank.binding.bind({ agentId, memory: bank.runtime, mode: "awake", prepared, threadId: agentId + "-" + kind, wakeId: eventId });
  try {
    return await work(bank, prepared.promptText);
  } finally {
    bank.binding.release();
  }
}

// A refused write is an error.
const tool = (bank: AgentMemory, name: "memory_register" | "memory_forget"): AgentTool => {
  const found = bank.tools.find((item) => item.name === name);
  if (!found) throw Error("Daimon offers no " + name);
  return {
    name,
    async execute(id, params) {
      const result = await found.execute(id, params);
      const details = result.details;
      if (details && typeof details === "object" && "decision" in details && details.decision === "deny") throw Error("Mneme refused " + name);
      return result;
    },
  };
};

export const registerArgs = (text: string, memoryId?: string, sensitivity = "normal"): object => ({
  scope: "current",
  kind: "text",
  content: { kind: "text", text },
  visibility: "private",
  sensitivity,
  source_type: "operator",
  ...(memoryId ? { memory_id: memoryId } : {}),
});

interface LedgerEvent { id: string; type: string; scope: string; sensitivity?: string; content?: { text?: unknown }; parentEventIds?: string[] }

/**
 * The memories registered for the agent that nothing has forgotten, newest first, read from its Mneme ledger. The
 * ledger also holds the turn loop's own notes (each wake claimed, its output observed, recalls, tool summaries), as a
 * local Daimon run's does; those are not memories the agent keeps.
 */
const registered = async (bank: AgentMemory): Promise<(LedgerEvent & { text: string })[]> => {
  const events = (await bank.ledger.readText("memory/events.jsonl")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as LedgerEvent);
  const forgotten = new Set(events.filter((event) => event.type === "memory.forgotten").flatMap((event) => event.parentEventIds ?? []));
  return events.flatMap((event) => event.type === "memory.registered" && !forgotten.has(event.id) && typeof event.content?.text === "string" && event.content.text
    ? [{ ...event, text: event.content.text }] : []).reverse();
};

export async function listMemories(mind: SocietyModule, agentId: string): Promise<MemoryEntry[]> {
  await firstMemories(agentId);
  return storedMemories(mind, agentId);
}
/** What the bank holds now, its first memories written or not. */
export async function storedMemories(mind: SocietyModule, agentId: string): Promise<MemoryEntry[]> {
  return (await registered(agentMemory(mind, agentId))).map((event) => ({
    id: event.id, text: event.text, ...(event.sensitivity && event.sensitivity !== "normal" ? { secret: true } : {}),
  }));
}

/** A new revision of the memory in its own scope, then a tombstone on the old one, so the list keeps one line. */
export async function editMemory(mind: SocietyModule, agentId: string, id: string, text: string): Promise<void> {
  await firstMemories(agentId);
  await withMemoryTurn(mind, agentId, "manual", "Profile edit", async (bank) => {
    // The new revision keeps the old one's scope and secrecy.
    const old = (await registered(bank)).find((event) => event.id === id);
    const scope = old?.scope ?? "current";
    await tool(bank, "memory_register").execute("profile-edit", { ...registerArgs(text, id, old?.sensitivity), scope });
    await tool(bank, "memory_forget").execute("profile-forget", { scope, event_ids: [id], reason: "edited in the profile" });
  });
}

let held = false;
/** While a saved run is lived again its memories are on disk already, so nothing is added twice. */
export const holdMemory = (on: boolean): void => { held = on; };

export async function addMemory(mind: SocietyModule, agentId: string, text: string): Promise<void> {
  if (held) return;
  await firstMemories(agentId);
  await storeMemory(mind, agentId, text);
}
export async function storeMemory(mind: SocietyModule, agentId: string, text: string): Promise<void> {
  await withMemoryTurn(mind, agentId, "manual", "Profile note", async (bank) => {
    await tool(bank, "memory_register").execute("profile-add", registerArgs(text));
  });
}

/** Mneme's own ledger files for one agent, as a local run keeps them: `events.jsonl` and `causal.jsonl`. */
export async function memoryLedgerFiles(mind: SocietyModule, agentId: string): Promise<{ name: string; text: string }[]> {
  await firstMemories(agentId);
  const { ledger } = agentMemory(mind, agentId);
  const files = await Promise.all(["events.jsonl", "causal.jsonl"].map(async (name) => ({ name, text: await ledger.readText("memory/" + name) })));
  return files.filter((file) => file.text.length > 0);
}

/** The agents whose Mneme bank is open: LLM bodies and anyone given a starting memory. */
export const openBanks = (): string[] => [...banks.keys()];
/** The open banks and those whose first memories still wait. */
export const allBanks = (): string[] => [...new Set([...first.keys(), ...banks.keys()])];

/** Drops cached process-local Mneme banks so consecutive headless runs start with clean memory state. */
export const resetMemoryBanks = (): void => { banks.clear(); first.clear(); };

/** The agent's Mneme ledger (`memory/events.jsonl`) as text: memories registered and forgotten, recalls, wakes claimed. */
export const memoryLedgerText = (mind: SocietyModule, agentId: string): Promise<string> => agentMemory(mind, agentId).ledger.readText("memory/events.jsonl");
