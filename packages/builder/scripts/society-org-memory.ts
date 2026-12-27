// Org-level scoped Mneme memory host: manages shared team, household, and private agent banks namespaced
// per (runId, branchId), enforcing strict member authorization and exporting sealed events.jsonl artifacts.
import { hash } from "./society-bodies.ts";
import { recallMemories } from "./society-memory-recall.ts";
import { registerArgs, type MemoryEntry } from "./society-memory.ts";
import type { AgentTool, MemoryBinding, MemoryLedger, MemoryRuntime, RunFile, SocietyModule } from "./society-payload.ts";

export type OrgMemoryOp = "register" | "list" | "recall" | "forget";
export interface OrgMemoryBankSpec { id: string; scope: string; members: readonly string[]; /** Private/scoped banks export under `organization/private/` unless explicitly marked `private: false`. */ private?: boolean }
export interface OrgMemoryHostOptions { runId: string; branchId?: string; banks: readonly OrgMemoryBankSpec[]; ledger?: "memory" | "indexeddb" }
export interface RegisterMemoryOptions { memoryId?: string; sensitivity?: "normal" | "sensitive" | "secret" }
export interface RecallMemoryOptions { limit?: number; includeSecret?: boolean }

export class MemoryAccessDeniedError extends Error {
  readonly bankId: string;
  readonly agentId: string;
  readonly operation: OrgMemoryOp;
  constructor(bankId: string, agentId: string, operation: OrgMemoryOp) {
    super(`Memory access denied: agent "${agentId}" is not authorized to ${operation} bank "${bankId}"`);
    this.name = "MemoryAccessDeniedError";
    this.bankId = bankId;
    this.agentId = agentId;
    this.operation = operation;
  }
}

export interface OrgMemoryHost {
  readonly runId: string;
  readonly branchId: string;
  bankIds: () => string[];
  register: (bankId: string, agentId: string, text: string, opts?: RegisterMemoryOptions) => Promise<MemoryEntry>;
  list: (bankId: string, agentId: string) => Promise<MemoryEntry[]>;
  recall: (bankId: string, agentId: string, cue: string, opts?: RecallMemoryOptions) => Promise<string[]>;
  forget: (bankId: string, agentId: string, eventId: string, reason?: string) => Promise<void>;
  exportFiles: () => Promise<RunFile[]>;
  reset: () => void;
}

interface OpenedBank { storageId: string; runtime: MemoryRuntime; ledger: MemoryLedger; tools: AgentTool[]; binding: MemoryBinding }
interface LedgerEvent { id: string; type: string; scope: string; sensitivity?: string; content?: { text?: unknown }; parentEventIds?: string[] }

const DEFAULT_LEDGER: "memory" | "indexeddb" = typeof indexedDB === "undefined" ? "memory" : "indexeddb";
const slug = (part: string): string => part.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "default";
const rec = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? value as Record<string, unknown> : {});

const registeredEventId = (details: unknown): string | undefined => {
  const content = rec(details)["content"];
  if (!Array.isArray(content) || !content.length) return undefined;
  const ids = rec(content[0])["event_ids"];
  return Array.isArray(ids) && typeof ids[0] === "string" ? ids[0] : undefined;
};

export function createOrgMemoryHost(mind: SocietyModule, options: OrgMemoryHostOptions): OrgMemoryHost {
  const runId = options.runId, branchId = options.branchId ?? "main", ledgerKind = options.ledger ?? DEFAULT_LEDGER;
  const specs = new Map(options.banks.map((spec) => [spec.id, { ...spec, members: [...spec.members] }]));
  const memberSets = new Map(options.banks.map((spec) => [spec.id, new Set(spec.members)]));
  const opened = new Map<string, OpenedBank>();
  let epoch = 0, turn = 0;

  const storageIdOf = (bankId: string): string => {
    const suffix = hash(runId + "\0" + branchId + "\0" + bankId + "\0" + epoch).toString(36);
    return `${slug(runId)}--${slug(branchId)}--${slug(bankId)}${epoch > 0 ? `--r${epoch}` : ""}--${suffix}`;
  };

  const authorize = (bankId: string, agentId: string, operation: OrgMemoryOp): OrgMemoryBankSpec => {
    const spec = specs.get(bankId);
    if (!spec) throw Error(`Unknown memory bank "${bankId}"`);
    if (!agentId || !memberSets.get(bankId)?.has(agentId)) throw new MemoryAccessDeniedError(bankId, agentId, operation);
    return spec;
  };

  const openBank = (bankId: string): OpenedBank => {
    let bank = opened.get(bankId);
    if (bank) return bank;
    const storageId = storageIdOf(bankId), contextRef = {};
    const { runtime, ledger } = mind.openBrowserMemory({ agentId: storageId, runId: `${runId}:${branchId}`, ledger: ledgerKind });
    bank = {
      storageId, runtime, ledger,
      tools: mind.createMemoryAgentTools({ agentId: storageId, memory: runtime, contextRef, mode: "awake" }),
      binding: mind.createMemoryToolBinding(contextRef),
    };
    opened.set(bankId, bank);
    return bank;
  };

  const withTurn = async <T>(bank: OpenedBank, label: string, work: (tools: AgentTool[]) => Promise<T>): Promise<T> => {
    turn += 1;
    const eventId = `daimon:${bank.storageId}-manual-${Date.now()}-${turn}`;
    const prepared = await bank.runtime.prepareTurn({ eventId, kind: "manual", text: label, context: mind.readMemoryContext({ kind: "manual", text: label }) });
    bank.binding.bind({ agentId: bank.storageId, memory: bank.runtime, mode: "awake", prepared, threadId: bank.storageId + "-manual", wakeId: eventId });
    try { return await work(bank.tools); } finally { bank.binding.release(); }
  };

  const runTool = async (tools: AgentTool[], name: "memory_register" | "memory_forget", callId: string, params: object): Promise<unknown> => {
    const found = tools.find((tool) => tool.name === name);
    if (!found) throw Error("Daimon offers no " + name);
    const result = await found.execute(callId, params);
    if (rec(result.details)["decision"] === "deny") throw Error("Mneme refused " + name);
    return result.details;
  };

  const readRegistered = async (bank: OpenedBank): Promise<(LedgerEvent & { text: string })[]> => {
    const raw = await bank.ledger.readText("memory/events.jsonl");
    const events = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line) as LedgerEvent);
    const forgotten = new Set(events.filter((event) => event.type === "memory.forgotten").flatMap((event) => event.parentEventIds ?? []));
    return events.flatMap((event) => (event.type === "memory.registered" && !forgotten.has(event.id) && typeof event.content?.text === "string" && event.content.text
      ? [{ ...event, text: event.content.text }] : [])).reverse();
  };

  return {
    runId,
    branchId,
    bankIds: () => [...specs.keys()],
    async register(bankId, agentId, text, opts) {
      const spec = authorize(bankId, agentId, "register"), bank = openBank(bankId), sensitivity = opts?.sensitivity ?? "normal";
      const details = await withTurn(bank, `org:${spec.scope}:${agentId}`, (tools) =>
        runTool(tools, "memory_register", `org-reg-${turn}`, registerArgs(text, opts?.memoryId, sensitivity)));
      const id = registeredEventId(details) ?? (await readRegistered(bank))[0]?.id ?? "";
      return { id, text, ...(sensitivity !== "normal" ? { secret: true } : {}) };
    },
    async list(bankId, agentId) {
      authorize(bankId, agentId, "list");
      return (await readRegistered(openBank(bankId))).map((event) => ({
        id: event.id, text: event.text, ...(event.sensitivity && event.sensitivity !== "normal" ? { secret: true } : {}),
      }));
    },
    async recall(bankId, agentId, cue, opts) {
      authorize(bankId, agentId, "recall");
      const entries = (await readRegistered(openBank(bankId))).map((event) => ({
        text: event.text, ...(event.sensitivity && event.sensitivity !== "normal" ? { secret: true } : {}),
      }));
      return recallMemories(entries, cue, opts?.limit ?? 4, opts?.includeSecret ?? false);
    },
    async forget(bankId, agentId, eventId, reason = "forgotten") {
      const spec = authorize(bankId, agentId, "forget"), bank = openBank(bankId);
      const scope = (await readRegistered(bank)).find((event) => event.id === eventId)?.scope ?? "current";
      await withTurn(bank, `org:${spec.scope}:${agentId}`, (tools) =>
        runTool(tools, "memory_forget", `org-fgt-${turn}`, { scope, event_ids: [eventId], reason }));
    },
    async exportFiles(): Promise<RunFile[]> {
      const files: RunFile[] = [];
      for (const bankId of [...specs.keys()].sort()) {
        const spec = specs.get(bankId)!;
        const text = await openBank(bankId).ledger.readText("memory/events.jsonl");
        const root = spec.private === false ? "organization/raw/mneme-banks" : "organization/private/mneme-banks";
        if (text.length > 0) files.push({ path: `${root}/${bankId}/events.jsonl`, text });
      }
      return files;
    },
    reset() { opened.clear(); epoch += 1; },
  };
}
