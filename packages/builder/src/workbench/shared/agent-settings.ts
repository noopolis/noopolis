// An agent's runtime and private memory as the person form edits them.
import type { MemoryBinding, Person, Runtime } from "@noopolis/model";

type AgentFields = Partial<Pick<Person, "runtime" | "memory">> | null | undefined;

// Public runtime names and native adapter availability from Spawnfile's runtime registry.
export const runtimes: readonly (readonly [id: string, name: string, adapter?: boolean])[] = [
  ["openclaw", "OpenClaw"],
  ["picoclaw", "PicoClaw"],
  ["daimon", "Daimon"],
  ["scripted-voice", "Scripted voice"],
  ["hermes-agent", "Hermes Agent", true],
  ["opencode", "OpenCode", true],
  ["openfang", "OpenFang", true],
];
export function runtimeName(p: AgentFields): string {
  const runtime = p?.runtime;
  return (typeof runtime === "object" ? runtime.name : runtime) || "openclaw";
}
export const runtimeLabel = (p: AgentFields): string => runtimes.find(([id]) => id === runtimeName(p))?.[1] || runtimeName(p);

interface Consolidation { mode?: unknown; schedule?: unknown }
const consolidation = (bank: MemoryBinding): Consolidation | undefined => {
  const value: unknown = bank["consolidation"];
  return value && typeof value === "object" ? value : undefined;
};
const scheduled = (bank: MemoryBinding): boolean => consolidation(bank)?.mode === "scheduled";

export interface MemorySettings { enabled: boolean; dreams: boolean; interval: string }
export function memorySettings(p: AgentFields): MemorySettings {
  const banks = p?.memory || [];
  const bank = banks.find(scheduled);
  const schedule = bank && consolidation(bank)?.schedule;
  return { enabled: !!banks.length, dreams: !!bank, interval: typeof schedule === "string" ? schedule : "24h" };
}

// The submitted fields the agent settings read.
export interface SubmittedFields { get(name: string): FormDataEntryValue | null; has(name: string): boolean }

const seconds: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

export function readAgentSettings(form: SubmittedFields, p: AgentFields): { runtime: Runtime; memory: MemoryBinding[] } {
  const name = String(form.get("runtime") ?? "");
  if (!runtimes.some(([id]) => id === name) && name !== runtimeName(p)) throw Error("Choose a runtime.");
  let runtime: Runtime = runtimeName(p) === name && p?.runtime ? p.runtime : name;
  if (name === "scripted-voice") {
    const lines = String(form.get("lines") ?? "").split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) throw Error("Write at least one speaking line.");
    runtime = { name, options: { ...(typeof runtime === "object" ? runtime.options : {}), lines } };
  }
  if (!form.has("memory")) return { runtime, memory: [] };
  const original: MemoryBinding[] = p?.memory?.length ? p.memory : [{ id: "self", store: { kind: "sqlite" } }];
  const prior = memorySettings(p);
  const dreams = form.has("dreams");
  const interval = String(form.get("interval") || prior.interval).trim();
  if (dreams && interval !== prior.interval) {
    const match = /^([1-9]\d*)(s|m|h|d)$/.exec(interval);
    const total = match ? Number(match[1]) * (seconds[match[2] ?? ""] ?? 0) : 0;
    if (!total || total > 31536000) throw Error("Enter an interval up to one year, such as 12h or 30m.");
  }
  if (prior.dreams === dreams && (!dreams || interval === prior.interval)) return { runtime, memory: original };
  const memory = original.map((bank, i) => {
    if (dreams && (scheduled(bank) || (!prior.dreams && !i)))
      return { ...bank, consolidation: { mode: "scheduled", schedule: interval } };
    if (!dreams && scheduled(bank)) return { ...bank, consolidation: { mode: "disabled" } };
    return bank;
  });
  return { runtime, memory };
}
