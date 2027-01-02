// Where a browser society keeps what its agents did, in the files a local run writes. Each LLM body is a Daimon agent
// on the core turn loop; its runtime home holds the causal ledger, turn traces and raw training captures, and Mneme
// keeps its memory ledger. `files` lays them out as a local run's organization export does.
import type { Council } from "./society-council.ts";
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

export function runCapture(mind: SocietyModule, seed: string, keys: readonly string[], captureTraining = true) {
  const runId = "noopolis-" + seed + "-" + new Date().toISOString().replace(/[:.]/g, "-");
  const store = mind.memoryFileStore();
  const root = (agentId: string): string => "agents/" + agentId;
  const scrub = (text: string): string => keys.reduce((scrubbed, key) => scrubbed.split(key).join("[REDACTED]"), text);
  return {
    runId,
    /** Runs an agent on its awake `session`. Daimon disposes a dream wake's session when the wake ends, so
     * `openDreamSession` opens a new one each time and never hands back the awake one. */
    agent(agentId: string, session: PiSession, bank: { runtime: MemoryRuntime; binding: MemoryBinding }, openDreamSession: () => Promise<PiSession>): AgentLoop {
      const home = mind.scrubbedRuntimeHomeFiles(mind.browserRuntimeHomeFiles(store, root(agentId)), scrub);
      return mind.startBrowserAgentLoop({
        agentId,
        mind: mind.piBrowserMind({ agentId, session, openDreamSession, home, ...(captureTraining && { rawTrainingCapture: RAW_TRAINING }), memoryTools: bank.binding }),
        recorder: new mind.BrowserTurnRecorder({ storage: mind.runtimeHomeLedgerStorage(store, root(agentId)), runId }),
        runtimeHomePath: "browser:/agents/" + agentId,
        causalRunId: runId,
        memory: bank.runtime,
      });
    },
    /** One file of an agent's runtime home, such as its causal ledger `telemetry/causal.jsonl`; empty before it exists. */
    read: async (agentId: string, path: string): Promise<string> => (await store.read(root(agentId) + "/" + path)) ?? "",
    /** The portable files of the agents with a runtime home, then the Mneme ledgers of `memoryOnly`, agents without one. */
    async files(agentIds: readonly string[], memoryOnly: readonly string[] = [], emit?: (file: RunFile) => Promise<void>): Promise<RunFile[]> {
      const files: RunFile[] = [];
      // The CLI stages one agent at a time. The browser still receives the complete export.
      const save = async (file: RunFile) => { if (emit) await emit(file); else files.push(file); };
      const ledgers = async (agentId: string): Promise<void> => {
        for (const file of await memoryLedgerFiles(mind, agentId)) await save({ path: "organization/raw/mneme/" + agentId + "/" + file.name, text: file.text });
      };
      for (const agentId of [...agentIds].sort()) {
        for (const file of await mind.exportBrowserFiles(store, root(agentId))) {
          const path = exportPath(agentId, file.path);
          if (path) await save({ path, text: file.text });
        }
        await ledgers(agentId);
      }
      for (const agentId of memoryOnly.filter((id) => !agentIds.includes(id)).sort()) await ledgers(agentId);
      return files;
    },
    /** What only the observer may read, prompts and inner councils, kept apart from the portable `files`. */
    privateFiles(calls: readonly object[], councils: readonly Council[]): RunFile[] {
      const byAgent = [...councils].sort((a, b) => (a.agent < b.agent ? -1 : a.agent > b.agent ? 1 : a.beat - b.beat));
      return ([["calls", calls], ["councils", byAgent]] as const).flatMap(([name, rows]) =>
        rows.length ? [{ path: "organization/private/noopolis/" + name + ".jsonl", text: scrub(rows.map((row) => JSON.stringify(row)).join("\n") + "\n") }] : []);
    },
  };
}
