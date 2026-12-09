// Typed helpers for reading and updating an agent's Spawnfile execution.model intent and runtime.
// Preserves unrelated execution fields (such as sandbox and fallback models) on round trip.
import type { Person, Runtime } from "./schema.ts";

export type ExecutionAuthMethod = "api_key" | "claude-code" | "codex" | "grok" | "subscription" | "none";

export interface ExecutionModelAuth {
  method: ExecutionAuthMethod;
  key?: string | undefined;
}

export interface ExecutionModelEndpoint {
  compatibility: "openai" | "anthropic";
  base_url: string;
}

export interface ExecutionModelTarget {
  provider: string;
  name: string;
  auth?: ExecutionModelAuth | undefined;
  endpoint?: ExecutionModelEndpoint | undefined;
}

const AUTH_METHODS = new Set<string>(["api_key", "claude-code", "codex", "grok", "subscription", "none"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readAuth = (raw: unknown): ExecutionModelAuth | undefined => {
  if (!isRecord(raw) || typeof raw["method"] !== "string" || !AUTH_METHODS.has(raw["method"])) return undefined;
  const method = raw["method"] as ExecutionAuthMethod;
  const key = typeof raw["key"] === "string" && raw["key"].trim() ? raw["key"] : undefined;
  return key ? { method, key } : { method };
};

const readEndpoint = (raw: unknown): ExecutionModelEndpoint | undefined => {
  if (!isRecord(raw)) return undefined;
  const compatibility = raw["compatibility"];
  const baseUrl = raw["base_url"];
  if ((compatibility !== "openai" && compatibility !== "anthropic") || typeof baseUrl !== "string" || !baseUrl.trim()) {
    return undefined;
  }
  return { compatibility, base_url: baseUrl };
};

/** Reads the Spawnfile execution.model.primary declaration from a person, if present and well-formed. */
export function readAgentModel(person: Pick<Person, "execution">): ExecutionModelTarget | null {
  if (!isRecord(person.execution)) return null;
  const model = person.execution["model"];
  if (!isRecord(model)) return null;
  const primary = model["primary"];
  if (!isRecord(primary)) return null;
  const provider = typeof primary["provider"] === "string" ? primary["provider"].trim() : "";
  const name = typeof primary["name"] === "string" ? primary["name"].trim() : "";
  if (!provider || !name) return null;
  const auth = readAuth(primary["auth"]);
  const endpoint = readEndpoint(primary["endpoint"]);
  return {
    provider,
    name,
    ...(auth ? { auth } : {}),
    ...(endpoint ? { endpoint } : {}),
  };
}

/** Writes the Spawnfile execution.model.primary declaration onto a person while keeping other execution fields. */
export function setAgentModel(person: Person, target: ExecutionModelTarget): void {
  const provider = target.provider.trim();
  const name = target.name.trim();
  if (!provider || !name) throw new Error("Model provider and name are required.");
  const primary: Record<string, unknown> = { provider, name };
  if (target.auth) {
    primary["auth"] = target.auth.key ? { method: target.auth.method, key: target.auth.key } : { method: target.auth.method };
  }
  if (target.endpoint) {
    primary["endpoint"] = { compatibility: target.endpoint.compatibility, base_url: target.endpoint.base_url };
  }
  const existingExec = isRecord(person.execution) ? person.execution : {};
  const existingModel = isRecord(existingExec["model"]) ? existingExec["model"] : {};
  person.execution = {
    ...existingExec,
    model: {
      ...existingModel,
      primary,
    },
  };
}

/** Removes the execution.model declaration so the runtime's own default model applies; keeps other execution fields. */
export function clearAgentModel(person: Person): void {
  if (!isRecord(person.execution)) return;
  const rest = { ...person.execution };
  delete rest["model"];
  if (Object.keys(rest).length) person.execution = rest;
  else delete person.execution;
}

/** The runtime an LLM agent runs on when none is picked. */
export const DEFAULT_RUNTIME = "daimon";

/** Reads the normalized runtime name from a person (defaults to Daimon). */
export function agentRuntimeId(person: Pick<Person, "runtime">): string {
  const runtime = person.runtime;
  return (typeof runtime === "object" && runtime !== null ? runtime.name : runtime) || DEFAULT_RUNTIME;
}

/** Updates a person's runtime, preserving existing runtime options when the name is unchanged. */
export function setAgentRuntime(person: Person, nextRuntime: string): void {
  const trimmed = nextRuntime.trim();
  if (!trimmed) throw new Error("Runtime name is required.");
  if (typeof person.runtime === "object" && person.runtime !== null && person.runtime.name === trimmed) return;
  const next: Runtime = trimmed;
  person.runtime = next;
}
