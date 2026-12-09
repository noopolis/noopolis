// Where a browser society keeps what its agents did, in the files a local run writes. Each LLM body is a Daimon agent
// on the core turn loop; its runtime home holds the causal ledger, turn traces and raw training captures, and Mneme
// keeps its memory ledger. `files` lays them out as a local run's organization export does.
import { memoryLedgerFiles } from "./society-memory.ts";
import type { AgentLoop, MemoryBinding, MemoryRuntime, PiSession, RunFile, SocietyModule } from "./society-payload.ts";

/** Every turn's full provider exchange, kept for the run's export. Daimon's largest retention. */
const RAW_TRAINING = { enabled: true, retention: { maxTurns: 100_000 } };

/** A runtime-home file's path in the export: the causal ledger where Spawnfile exports it, the rest as private files. */
export const exportPath = (agentId: string, path: string): string =>
  path === "telemetry/causal.jsonl" ? "organization/raw/daimon/" + agentId + "/causal.jsonl" : "organization/private/daimon/" + agentId + "/" + path;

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
    async files(agentIds: readonly string[]): Promise<RunFile[]> {
      const files: RunFile[] = [];
      for (const agentId of [...agentIds].sort()) {
        for (const file of await mind.exportBrowserFiles(store, root(agentId))) files.push({ path: exportPath(agentId, file.path), text: file.text });
        for (const file of await memoryLedgerFiles(mind, agentId)) files.push({ path: "organization/raw/mneme/" + agentId + "/" + file.name, text: file.text });
      }
      return files;
    },
  };
}
