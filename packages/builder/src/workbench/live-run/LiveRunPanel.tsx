// Live Run panel drawn inside the world view (local CLI launcher only).
import * as React from "react";
import {
  defaultRunTargets,
  setAgentModel,
  setAgentRuntime,
  type DeclaredRunTarget,
  type ExecutionModelTarget,
  type RunTargetsFile,
  type Society,
} from "@noopolis/model";
import {
  fetchLiveRunStats,
  fetchLiveRunStatus,
  saveLiveRunAgent,
  saveLiveRunTargets,
  triggerLiveRun,
  type LiveRunAgentFileInfo,
  type LiveRunAgentPatchRequest,
  type LiveRunAgentPatchResult,
  type LiveRunMachineStats,
  type LiveRunStatus,
} from "../../simulation/export/index.ts";
import { Icon } from "../../ui/components.ts";
import { getSessionStats, subscribeSessionStats, type BrowserSessionStats } from "../shared/index.ts";
import { LiveRunAgents } from "./LiveRunAgents.tsx";
import { LiveRunReplay } from "./LiveRunReplay.tsx";
import { LiveRunStats } from "./LiveRunStats.tsx";
import { LiveRunTargets } from "./LiveRunTargets.tsx";

export interface LiveRunPanelProps {
  project: Society;
  onAgentSaved(project: Society): Promise<void> | void;
  close(): void;
}

/** Sends a targeted agent Spawnfile edit with its current hash; updates in-memory state only after write succeeds. */
export async function applyLiveRunAgentChange(
  project: Society,
  personId: string,
  patch: { runtime?: string; model?: ExecutionModelTarget },
  agentFiles: Readonly<Record<string, LiveRunAgentFileInfo>>,
  saveAgent: (req: LiveRunAgentPatchRequest) => Promise<LiveRunAgentPatchResult>,
  onAgentSaved: (project: Society) => Promise<void> | void,
): Promise<{ file: string; hash: string; personName: string } | null> {
  const person = project.people.find((p) => p.id === personId);
  if (!person) return null;
  const manifestInfo = agentFiles[person.id] ?? (person.mnemeId ? agentFiles[person.mnemeId] : undefined);
  if (!manifestInfo?.hash) {
    throw new Error(`No root Spawnfile found for agent "${person.name}". Export Spawnfile sources to this folder first.`);
  }
  const result = await saveAgent({ agentId: person.id, expectedHash: manifestInfo.hash, ...patch });
  if (result.runtime !== undefined) person.runtime = result.runtime;
  else if (patch.runtime) setAgentRuntime(person, patch.runtime);
  if (result.execution !== undefined) person.execution = result.execution;
  else if (patch.model) setAgentModel(person, patch.model);
  await onAgentSaved(project);
  return { file: result.file, hash: result.hash, personName: person.name };
}

export function LiveRunPanel({ project, onAgentSaved, close }: LiveRunPanelProps): React.JSX.Element {
  const [status, setStatus] = React.useState<LiveRunStatus | null>(null);
  const [agentFiles, setAgentFiles] = React.useState<Record<string, LiveRunAgentFileInfo>>({});
  const statusRefresh = React.useRef(0);
  const [stats, setStats] = React.useState<LiveRunMachineStats | null>(null);
  const [targets, setTargets] = React.useState<RunTargetsFile>(() => defaultRunTargets());
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [busyAction, setBusyAction] = React.useState<"" | "start" | "stop">("");
  const [savingTarget, setSavingTarget] = React.useState(false);
  const [savingAgentId, setSavingAgentId] = React.useState<string | null>(null);
  const [sessionStats, setSessionStats] = React.useState<BrowserSessionStats>(() => getSessionStats(project));
  const seenOpFinishedRef = React.useRef<number>(0);

  React.useEffect(() => {
    setSessionStats(getSessionStats(project));
    return subscribeSessionStats(() => setSessionStats(getSessionStats(project)));
  }, [project]);

  React.useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void fetchLiveRunStatus(controller.signal)
      .then((data) => {
        if (!active) return;
        setStatus(data);
        setAgentFiles(data.agentFiles ?? {});
        setTargets(data.targets);
        setError("");
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Could not reach the local launcher.");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [project.id]);

  const runState = stats?.run ?? status?.run ?? null;
  const opInFlight = runState?.state === "starting" || runState?.state === "stopping";

  React.useEffect(() => {
    const op = runState?.operation;
    if (!op || op.state === "in_progress" || !op.finishedAt) return;
    if (op.finishedAt <= seenOpFinishedRef.current) return;
    seenOpFinishedRef.current = op.finishedAt;
    setBusyAction("");
    if (op.state === "succeeded") {
      setError("");
      setNotice(op.message);
    } else {
      setNotice("");
      setError(op.message);
    }
  }, [runState?.operation]);

  React.useEffect(() => {
    let active = true;
    let controller = new AbortController();
    const poll = (): void => {
      controller.abort();
      controller = new AbortController();
      void fetchLiveRunStats(controller.signal)
        .then((next) => {
          if (active) setStats(next);
        })
        .catch(() => {
          // Keep last sample if a transient poll aborts.
        });
    };
    poll();
    const timer = window.setInterval(poll, opInFlight || busyAction !== "" ? 600 : 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
      controller.abort();
    };
  }, [opInFlight, busyAction]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !(event.target instanceof Element && event.target.closest("dialog"))) {
        event.stopPropagation();
        close();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [close]);

  async function persistTargets(next: RunTargetsFile): Promise<void> {
    setTargets(next);
    setSavingTarget(true);
    setError("");
    try {
      const saved = await saveLiveRunTargets(next);
      setTargets(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save targets.");
    } finally {
      setSavingTarget(false);
    }
  }

  function selectTarget(targetId: string): void {
    if (targets.selectedTargetId === targetId) return;
    void persistTargets({ ...targets, selectedTargetId: targetId });
  }

  function updateTarget(updated: DeclaredRunTarget): void {
    const nextTargets = targets.targets.map((item) => (item.id === updated.id ? updated : item));
    void persistTargets({ ...targets, targets: nextTargets });
  }

  async function handleAgentChange(personId: string, patch: { runtime?: string; model?: ExecutionModelTarget }): Promise<void> {
    statusRefresh.current += 1;
    setSavingAgentId(personId);
    setError("");
    setNotice("");
    try {
      const saved = await applyLiveRunAgentChange(project, personId, patch, agentFiles, saveLiveRunAgent, onAgentSaved);
      if (saved) {
        setAgentFiles((prev) => {
          const next = { ...prev };
          for (const [id, info] of Object.entries(next)) {
            if (info.file === saved.file) next[id] = { file: saved.file, hash: saved.hash };
          }
          next[personId] = { file: saved.file, hash: saved.hash };
          return next;
        });
        setNotice(`Saved ${saved.personName} to ${saved.file}.`);
        const refresh = ++statusRefresh.current;
        void fetchLiveRunStatus()
          .then((fresh) => {
            // A newer edit started meanwhile: its own refresh carries the current hashes.
            if (refresh !== statusRefresh.current) return;
            setStatus(fresh);
            setAgentFiles(fresh.agentFiles ?? {});
          })
          .catch(() => {
            // Keep locally updated hash if background refresh fails.
          });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not write change to project folder.");
    } finally {
      setSavingAgentId(null);
    }
  }

  async function handleRunControl(action: "start" | "stop"): Promise<void> {
    setBusyAction(action);
    setError("");
    setNotice("");
    try {
      const res = await triggerLiveRun(action);
      if (res.ok) {
        setNotice(res.message || (action === "start" ? "Starting via Spawnfile CLI..." : "Stopping via Spawnfile CLI..."));
        if (!res.inProgress) setBusyAction("");
      } else {
        setError(res.message || res.error || `Could not ${action} run.`);
        setBusyAction("");
      }
      const fresh = await fetchLiveRunStats().catch(() => null);
      if (fresh) setStats(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} run.`);
      setBusyAction("");
    }
  }

  const spawnfileInstalled = status?.clis.spawnfile.installed === true;
  const isLocalTarget = targets.selectedTargetId === "local";
  const isRunning = runState?.running === true && isLocalTarget;
  const isBusy = opInFlight || busyAction !== "";
  const activeAction = runState?.state === "starting" ? "start" : runState?.state === "stopping" ? "stop" : busyAction;
  const statusText = isRunning
    ? "Running"
    : activeAction === "start"
      ? "Starting..."
      : activeAction === "stop"
        ? "Stopping..."
        : status && !spawnfileInstalled
          ? "CLI missing"
          : "Stopped";
  const targetName = isLocalTarget
    ? (status?.machine.platform === "darwin" ? "This Mac" : "This machine")
    : (targets.targets.find((t) => t.id === targets.selectedTargetId)?.name ?? "Remote");

  return (
    <aside className="live-run-drawer" id="liveRunDrawer" aria-label="Live run configuration">
      <div className="lr-head">
        <div className="lr-title-group">
          <h2 className="lr-title">Live run</h2>
          <span className={"lr-status-badge" + (isRunning ? " running" : "")}>
            <span className={"lr-dot" + (isRunning ? " running" : "")} aria-hidden="true" />
            {statusText}
          </span>
        </div>
        <div className="lr-head-actions">
          {spawnfileInstalled && (
            <>
              <button
                type="button"
                className="lr-action-btn primary"
                disabled={!isLocalTarget || isRunning || isBusy}
                onClick={() => void handleRunControl("start")}
              >
                {activeAction === "start" ? "Starting..." : "Start"}
              </button>
              <button
                type="button"
                className="lr-action-btn danger"
                disabled={!isLocalTarget || !isRunning || isBusy}
                onClick={() => void handleRunControl("stop")}
              >
                {activeAction === "stop" ? "Stopping..." : "Stop"}
              </button>
            </>
          )}
          <button type="button" className="icon-btn lr-close-btn" aria-label="Close Live run panel" onClick={close}>
            <Icon name="x" />
          </button>
        </div>
      </div>

      <div className="lr-body">
        {status && !spawnfileInstalled && (
          <div className="lr-install-box" role="status">
            <div className="lr-install-title">Spawnfile CLI not found</div>
            <p className="lr-note">Install Spawnfile to start and stop local container runs from this panel:</p>
            <code className="lr-code">{status.clis.spawnfile.installCommand || "npm install -g spawnfile"}</code>
          </div>
        )}
        {error && <p className="lr-alert error" role="alert">{error}</p>}
        {notice && !error && <p className="lr-alert info" role="status">{notice}</p>}

        <LiveRunTargets
          machine={status?.machine ?? null}
          targets={targets}
          saving={savingTarget}
          onSelect={selectTarget}
          onSaveTarget={updateTarget}
        />

        <LiveRunAgents
          people={project.people}
          auth={status?.auth ?? []}
          savingAgentId={savingAgentId}
          ready={status !== null}
          granted={status?.world?.affordances}
          onChangeAgent={(id, patch) => void handleAgentChange(id, patch)}
        />

        <LiveRunStats
          rooms={status?.rooms ?? []}
          targetName={targetName}
          isLocalTarget={isLocalTarget}
          machineStats={stats}
          sessionStats={sessionStats}
          runState={runState}
          moltnet={stats?.moltnet ?? status?.moltnet ?? null}
        />

        <LiveRunReplay refreshKey={`${runState?.running === true}:${runState?.state ?? ""}:${runState?.sealedRunPath ?? ""}`} />
      </div>
    </aside>
  );
}
