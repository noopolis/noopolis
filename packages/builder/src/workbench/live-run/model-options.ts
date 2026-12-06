// Maps Live Run model choices to Spawnfile execution.model.primary targets and resolves real local auth pills.
import type { ExecutionModelTarget } from "@noopolis/model";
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
    label: "Claude Sonnet 4.5 (Claude Code)",
    target: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } },
  },
  {
    key: "anthropic::claude-opus-4-1::claude-code",
    label: "Claude Opus 4.1 (Claude Code)",
    target: { provider: "anthropic", name: "claude-opus-4-1", auth: { method: "claude-code" } },
  },
  {
    key: "anthropic::claude-haiku-4-5::claude-code",
    label: "Claude Haiku 4.5 (Claude Code)",
    target: { provider: "anthropic", name: "claude-haiku-4-5", auth: { method: "claude-code" } },
  },
  {
    key: "openai::gpt-5.4::codex",
    label: "GPT-5.4 (Codex)",
    target: { provider: "openai", name: "gpt-5.4", auth: { method: "codex" } },
  },
  {
    key: "openai::gpt-5.4-mini::codex",
    label: "GPT-5.4 Mini (Codex)",
    target: { provider: "openai", name: "gpt-5.4-mini", auth: { method: "codex" } },
  },
  {
    key: "local::qwen3:32b::none",
    label: "qwen3:32b (Ollama)",
    target: { provider: "local", name: "qwen3:32b", auth: { method: "none" }, endpoint: DEFAULT_OLLAMA_ENDPOINT },
  },
  {
    key: "local::llama3.2:latest::none",
    label: "llama3.2:latest (Ollama)",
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

export function resolveAuthBadge(target: ExecutionModelTarget | null, auth: readonly LiveRunAuthProbe[]): AuthBadge {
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
    const claude = auth.find((a) => a.id === "claude-code");
    if (!claude) return { tone: "muted", label: "Checking", title: "Probing local Claude Code CLI" };
    if (!claude.installed) return { tone: "muted", label: "Claude CLI missing", title: "Install claude CLI to use Claude Code login" };
    return claude.loggedIn
      ? { tone: "signed-in", label: "Signed in", title: "Detected active Claude Code login" }
      : { tone: "sign-in", label: "Not signed in", title: "Run claude login in a terminal to sign in" };
  }
  if (method === "codex" || (target.provider === "openai" && method !== "api_key")) {
    const codex = auth.find((a) => a.id === "codex");
    if (!codex) return { tone: "muted", label: "Checking", title: "Probing local Codex CLI" };
    if (!codex.installed) return { tone: "muted", label: "Codex CLI missing", title: "Install codex CLI to use Codex login" };
    return codex.loggedIn
      ? { tone: "signed-in", label: "Signed in", title: "Detected active Codex login" }
      : { tone: "sign-in", label: "Not signed in", title: "Run codex login in a terminal to sign in" };
  }
  return { tone: "muted", label: "API key", title: "Uses environment API key at run time" };
}
