// Maps Live Run model choices to Spawnfile execution.model.primary targets and resolves real local auth pills.
import { DEFAULT_RUNTIME, type ExecutionModelTarget } from "@noopolis/model";
import type { LiveRunAuthProbe } from "../../simulation/export/index.ts";

export interface ModelOption {
  key: string;
  label: string;
  target: ExecutionModelTarget;
}

export interface AuthBadge {
  tone: "signed-in" | "sign-in" | "local-ok" | "muted";
  label: string;
  title: string;
}

const DEFAULT_OLLAMA_ENDPOINT = {
  compatibility: "openai" as const,
  base_url: "http://host.docker.internal:11434/v1",
};

export const CURATED_MODELS: readonly ModelOption[] = [
  {
    key: "anthropic::claude-sonnet-4-5::claude-code",
    label: "Sonnet 4.5",
    target: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } },
  },
  {
    key: "anthropic::claude-opus-4-1::claude-code",
    label: "Opus 4.1",
    target: { provider: "anthropic", name: "claude-opus-4-1", auth: { method: "claude-code" } },
  },
  {
    key: "anthropic::claude-haiku-4-5::claude-code",
    label: "Haiku 4.5",
    target: { provider: "anthropic", name: "claude-haiku-4-5", auth: { method: "claude-code" } },
  },
  {
    key: "openai::gpt-5.4::codex",
    label: "GPT-5.4",
    target: { provider: "openai", name: "gpt-5.4", auth: { method: "codex" } },
  },
  {
    key: "openai::gpt-5.4-mini::codex",
    label: "GPT-5.4 Mini",
    target: { provider: "openai", name: "gpt-5.4-mini", auth: { method: "codex" } },
  },
  {
    key: "local::qwen3:32b::none",
    label: "qwen3:32b",
    target: { provider: "local", name: "qwen3:32b", auth: { method: "none" }, endpoint: DEFAULT_OLLAMA_ENDPOINT },
  },
  {
    key: "local::llama3.2:latest::none",
    label: "llama3.2:latest",
    target: { provider: "local", name: "llama3.2:latest", auth: { method: "none" }, endpoint: DEFAULT_OLLAMA_ENDPOINT },
  },
];

export function modelOptionKey(target: ExecutionModelTarget | null): string {
  if (!target) return "";
  const method = target.auth?.method ?? (target.provider === "local" ? "none" : "api_key");
  return `${target.provider}::${target.name}::${method}`;
}

export function buildModelOptions(current: ExecutionModelTarget | null, auth: readonly LiveRunAuthProbe[]): ModelOption[] {
  const byKey = new Map<string, ModelOption>();
  for (const opt of CURATED_MODELS) byKey.set(opt.key, opt);
  const ollama = auth.find((a) => a.id === "ollama");
  for (const name of ollama?.models ?? []) {
    const target: ExecutionModelTarget = {
      provider: "local",
      name,
      auth: { method: "none" },
      endpoint: DEFAULT_OLLAMA_ENDPOINT,
    };
    const key = modelOptionKey(target);
    if (!byKey.has(key)) byKey.set(key, { key, label: `${name} (Ollama)`, target });
  }
  if (current) {
    const key = modelOptionKey(current);
    if (!byKey.has(key)) {
      byKey.set(key, { key, label: `${current.name} (${current.provider})`, target: current });
    }
  }
  return [...byKey.values()];
}

const NO_LLM_AUTH_RUNTIMES = new Set(["scripted-voice"]);
const CLAUDE_CODE_ADAPTER_RUNTIMES = new Set(["openclaw", "picoclaw"]);
const CODEX_ADAPTER_RUNTIMES = new Set(["openclaw", "picoclaw", "daimon", "hermes-agent", "opencode"]);

export function resolveAuthBadge(
  target: ExecutionModelTarget | null,
  auth: readonly LiveRunAuthProbe[],
  runtime = DEFAULT_RUNTIME,
): AuthBadge | null {
  const runtimeId = runtime.trim() || DEFAULT_RUNTIME;
  if (NO_LLM_AUTH_RUNTIMES.has(runtimeId)) {
    return null;
  }
  if (!target) {
    return { tone: "muted", label: "Unset", title: "Choose a model to declare Spawnfile execution intent" };
  }
  const method = target.auth?.method;
  if (target.provider === "local" || method === "none") {
    const ollama = auth.find((a) => a.id === "ollama");
    if (!ollama) return { tone: "muted", label: "Checking", title: "Probing local Ollama" };
    if (ollama.running) {
      return { tone: "local-ok", label: "Ollama ready", title: ollama.detail };
    }
    return {
      tone: "muted",
      label: ollama.installed ? "Ollama stopped" : "Ollama not found",
      title: ollama.detail,
    };
  }
  if (method === "claude-code" || (target.provider === "anthropic" && method !== "api_key")) {
    if (!CLAUDE_CODE_ADAPTER_RUNTIMES.has(runtimeId)) {
      return {
        tone: "muted",
        label: "Not supported",
        title: `Runtime ${runtimeId} has no Spawnfile claude-code auth adapter`,
      };
    }
    const claude = auth.find((a) => a.id === "claude-code");
    if (!claude) return { tone: "muted", label: "Checking", title: "Probing local Claude Code CLI" };
    if (!claude.installed) return { tone: "muted", label: "Claude CLI missing", title: "Install claude CLI on this host to use Claude Code login" };
    return claude.loggedIn
      ? {
          tone: "signed-in",
          label: "Host CLI signed in",
          title: "Host claude CLI is signed in; Spawnfile auth sync is not probed here",
        }
      : {
          tone: "sign-in",
          label: "Host CLI signed out",
          title: "Run claude login on this host to sign in",
        };
  }
  if (method === "codex" || (target.provider === "openai" && method !== "api_key")) {
    if (!CODEX_ADAPTER_RUNTIMES.has(runtimeId)) {
      return {
        tone: "muted",
        label: "Not supported",
        title: `Runtime ${runtimeId} has no Spawnfile codex auth adapter`,
      };
    }
    const codex = auth.find((a) => a.id === "codex");
    if (!codex) return { tone: "muted", label: "Checking", title: "Probing local Codex CLI" };
    if (!codex.installed) return { tone: "muted", label: "Codex CLI missing", title: "Install codex CLI on this host to use Codex login" };
    return codex.loggedIn
      ? {
          tone: "signed-in",
          label: "Host CLI signed in",
          title: "Host codex CLI is signed in; Spawnfile auth sync is not probed here",
        }
      : {
          tone: "sign-in",
          label: "Host CLI signed out",
          title: "Run codex login on this host to sign in",
        };
  }
  return { tone: "muted", label: "API key", title: "Uses environment API key at run time" };
}
