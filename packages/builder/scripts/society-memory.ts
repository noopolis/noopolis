// One agent's memories in the browser: Mneme's IndexedDB ledger, read and written only through Daimon's memory tools.
import type { AgentTool, MemoryBinding, MemoryLedger, MemoryRuntime, SocietyModule } from "./society-payload.ts";

export interface MemoryEntry { id: string; text: string }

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

type Content = { kind?: string; text?: string; scope?: string; event_ids?: string[] };
const contents = (details: unknown): Content[] => {
  if (!details || typeof details !== "object" || !("content" in details) || !Array.isArray(details.content)) return [];
  return details.content.filter((item): item is Content => !!item && typeof item === "object");
};

// A search with no match comes back denied and empty; a refused write is an error.
const tool = (bank: AgentMemory, name: "memory_search" | "memory_register" | "memory_forget"): AgentTool => {
  const found = bank.tools.find((item) => item.name === name);
  if (!found) throw Error("Daimon offers no " + name);
  return {
    name,
    async execute(id, params) {
      const result = await found.execute(id, params);
      const details = result.details;
      if (details && typeof details === "object" && "decision" in details && details.decision === "deny" && name !== "memory_search") throw Error("Mneme refused " + name);
      return result;
    },
  };
};

export const registerArgs = (text: string, memoryId?: string): object => ({
  scope: "current",
  kind: "text",
  content: { kind: "text", text },
  visibility: "private",
  sensitivity: "normal",
  source_type: "operator",
  ...(memoryId ? { memory_id: memoryId } : {}),
});

const search = async (bank: AgentMemory): Promise<Content[]> => {
  const found = await tool(bank, "memory_search").execute("profile-list", { scope: "all", query: "*", limit: 50 });
  return contents(found.details).filter((item) => item.kind === "memory" && item.text && item.event_ids?.[0]);
};

export async function listMemories(mind: SocietyModule, agentId: string): Promise<MemoryEntry[]> {
  return withMemoryTurn(mind, agentId, "manual", "Profile", async (bank) =>
    (await search(bank)).map((item) => ({ id: item.event_ids?.[0] ?? "", text: item.text ?? "" })));
}

/** A new revision of the memory in its own scope, then a tombstone on the old one, so the list keeps one line. */
export async function editMemory(mind: SocietyModule, agentId: string, id: string, text: string): Promise<void> {
  await withMemoryTurn(mind, agentId, "manual", "Profile edit", async (bank) => {
    const scope = (await search(bank)).find((item) => item.event_ids?.includes(id))?.scope ?? "current";
    await tool(bank, "memory_register").execute("profile-edit", { ...registerArgs(text, id), scope });
    await tool(bank, "memory_forget").execute("profile-forget", { scope, event_ids: [id], reason: "edited in the profile" });
  });
}

export async function addMemory(mind: SocietyModule, agentId: string, text: string): Promise<void> {
  await withMemoryTurn(mind, agentId, "manual", "Profile note", async (bank) => {
    await tool(bank, "memory_register").execute("profile-add", registerArgs(text));
  });
}

/** Mneme's own ledger files for one agent, as a local run keeps them: `events.jsonl` and `causal.jsonl`. */
export async function memoryLedgerFiles(mind: SocietyModule, agentId: string): Promise<{ name: string; text: string }[]> {
  const { ledger } = agentMemory(mind, agentId);
  const files = await Promise.all(["events.jsonl", "causal.jsonl"].map(async (name) => ({ name, text: await ledger.readText("memory/" + name) })));
  return files.filter((file) => file.text.length > 0);
}
