// Where a browser society keeps what its agents did, in the files a local run writes. Each LLM body is a Daimon agent
// on the core turn loop; its runtime home holds the causal ledger, turn traces and raw training captures, and Mneme
// keeps its memory ledger. `files` lays them out as a local run's organization export does.
import { memoryLedgerFiles } from "./society-memory.ts";
import type { AgentLoop, MemoryBinding, MemoryRuntime, PiSession, RunFile, SocietyModule } from "./society-payload.ts";

/** Every turn's full provider exchange, kept for the run's export. Daimon's largest retention. */
const RAW_TRAINING = { enabled: true, retention: { maxTurns: 100_000 } };

/** Where a local `spawnfile artifacts export --include-private` puts a runtime-home file: the causal ledger in `raw/`,
 * raw training captures in `private/`. Turn traces and world trajectories stay in the home, as they do locally. */
export const exportPath = (agentId: string, path: string): string | null =>
  path === "telemetry/causal.jsonl" ? "organization/raw/daimon/" + agentId + "/causal.jsonl"
    : path.startsWith("private-training/pi/raw/") ? "organization/private/daimon/" + agentId + "/" + path
      : null;

export function runCapture(mind: SocietyModule, seed: string, keys: readonly string[]) {
  const runId = "noopolis-" + seed + "-" + new Date().toISOString().replace(/[:.]/g, "-");
  const store = mind.memoryFileStore();
  const root = (agentId: string): string => "agents/" + agentId;
  const scrub = (text: string): string => keys.reduce((scrubbed, key) => scrubbed.split(key).join("[REDACTED]"), text);
  return {
    runId,
    agent(agentId: string, session: PiSession, bank: { runtime: MemoryRuntime; binding: MemoryBinding }): AgentLoop {
      const home = mind.scrubbedRuntimeHomeFiles(mind.browserRuntimeHomeFiles(store, root(agentId)), scrub);
      return mind.startBrowserAgentLoop({
        agentId,
        mind: mind.piBrowserMind({ agentId, session, openDreamSession: async () => session, home, rawTrainingCapture: RAW_TRAINING, memoryTools: bank.binding }),
        recorder: new mind.BrowserTurnRecorder({ storage: mind.runtimeHomeLedgerStorage(store, root(agentId)), runId }),
        runtimeHomePath: "browser:/agents/" + agentId,
        causalRunId: runId,
        memory: bank.runtime,
      });
    },
    /** One file of an agent's runtime home, such as its causal ledger `telemetry/causal.jsonl`; empty before it exists. */
    read: async (agentId: string, path: string): Promise<string> => (await store.read(root(agentId) + "/" + path)) ?? "",
    async files(agentIds: readonly string[]): Promise<RunFile[]> {
      const files: RunFile[] = [];
      for (const agentId of [...agentIds].sort()) {
        for (const file of await mind.exportBrowserFiles(store, root(agentId))) {
          const path = exportPath(agentId, file.path);
          if (path) files.push({ path, text: file.text });
        }
        for (const file of await memoryLedgerFiles(mind, agentId)) files.push({ path: "organization/raw/mneme/" + agentId + "/" + file.name, text: file.text });
      }
      return files;
    },
  };
}
