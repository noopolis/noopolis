// An agent's runtime and private memory: what the sidebar's Mind tab and the Library form edit, written the one
// way both share (applyAgentSettings), so the same settings always export the same Spawnfile.
import { DEFAULT_RUNTIME, type MemoryBinding, type Person, type Runtime } from "@noopolis/model";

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
// The engines Daimon runs (Spawnfile SPEC 2.4: runtime.options.engine); codex when unset.
export const daimonEngines: readonly (readonly [id: string, name: string])[] = [["codex", "Codex"], ["grok", "Grok"], ["agy", "Antigravity"]];

export function runtimeName(p: AgentFields): string {
  const runtime = p?.runtime;
  return (typeof runtime === "object" ? runtime.name : runtime) || DEFAULT_RUNTIME;
}
export const runtimeLabel = (p: AgentFields): string => runtimes.find(([id]) => id === runtimeName(p))?.[1] || runtimeName(p);
const optionsOf = (runtime: Runtime | undefined): Record<string, unknown> => (typeof runtime === "object" ? runtime.options ?? {} : {});
const options = (p: AgentFields): Record<string, unknown> => optionsOf(p?.runtime);
export const runtimeLines = (p: AgentFields): string[] => {
  const lines = options(p)["lines"];
  return Array.isArray(lines) ? lines.filter((line): line is string => typeof line === "string") : [];
};
export const daimonEngine = (p: AgentFields): string => {
  const engine = options(p)["engine"];
  return typeof engine === "string" && engine ? engine : "codex";
};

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

// The settings both editors write. Lines apply to the scripted voice, engine to Daimon.
export interface AgentSettings {
  runtime: string;
  lines?: readonly string[] | undefined;
  engine?: string | undefined;
  memory: boolean;
  dreams: boolean;
  interval?: string | undefined;
}

const seconds: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
export function checkInterval(interval: string): void {
  const match = /^([1-9]\d*)(s|m|h|d)$/.exec(interval);
  const total = match ? Number(match[1]) * (seconds[match[2] ?? ""] ?? 0) : 0;
  if (!total || total > 31536000) throw Error("Enter an interval up to one year, such as 12h or 30m.");
}

function runtimeOf(p: AgentFields, settings: AgentSettings): Runtime {
  const name = settings.runtime;
  if (!runtimes.some(([id]) => id === name) && name !== runtimeName(p)) throw Error("Choose a runtime.");
  const kept: Runtime = runtimeName(p) === name && p?.runtime ? p.runtime : name;
  if (name === "scripted-voice") {
    const lines = (settings.lines ?? runtimeLines(p)).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) throw Error("Write at least one speaking line.");
    return { name, options: { ...optionsOf(kept), lines } };
  }
  if (name === "daimon" && settings.engine !== undefined) {
    const rest = { ...optionsOf(kept) };
    delete rest["engine"];
    // Codex is Daimon's default: leave it implicit so an untouched agent exports as before.
    if (settings.engine === "codex") return Object.keys(rest).length ? { name, options: rest } : name;
    return { name, options: { ...rest, engine: settings.engine } };
  }
  return kept;
}

function memoryOf(p: AgentFields, settings: AgentSettings): MemoryBinding[] {
  if (!settings.memory) return [];
  const original: MemoryBinding[] = p?.memory?.length ? p.memory : [{ id: "self", store: { kind: "sqlite" } }];
  const prior = memorySettings(p);
  const dreams = settings.dreams;
  const interval = (settings.interval || prior.interval).trim();
  if (dreams && interval !== prior.interval) checkInterval(interval);
  if (prior.dreams === dreams && (!dreams || interval === prior.interval)) return original;
  return original.map((bank, i) => {
    if (dreams && (scheduled(bank) || (!prior.dreams && !i)))
      return { ...bank, consolidation: { mode: "scheduled", schedule: interval } };
    if (!dreams && scheduled(bank)) return { ...bank, consolidation: { mode: "disabled" } };
    return bank;
  });
}

// The runtime and memory banks an agent exports with for these settings.
export function applyAgentSettings(p: AgentFields, settings: AgentSettings): { runtime: Runtime; memory: MemoryBinding[] } {
  return { runtime: runtimeOf(p, settings), memory: memoryOf(p, settings) };
}

// The current settings of an agent, as the editors start from.
export const agentSettings = (p: AgentFields): AgentSettings => {
  const memory = memorySettings(p);
  return { runtime: runtimeName(p), lines: runtimeLines(p), engine: daimonEngine(p), memory: memory.enabled, dreams: memory.dreams, interval: memory.interval };
};

// The submitted fields the agent settings read.
export interface SubmittedFields { get(name: string): FormDataEntryValue | null; has(name: string): boolean }

// The Library form's runtime and memory fields, read into the same settings.
export function readAgentSettings(form: SubmittedFields, p: AgentFields): { runtime: Runtime; memory: MemoryBinding[] } {
  const runtime = String(form.get("runtime") ?? "");
  return applyAgentSettings(p, {
    runtime,
    ...(runtime === "scripted-voice" ? { lines: String(form.get("lines") ?? "").split(/\r?\n/u) } : {}),
    memory: form.has("memory"),
    dreams: form.has("dreams"),
    interval: String(form.get("interval") || ""),
  });
}
