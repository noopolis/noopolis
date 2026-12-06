// Floating right-hand Live Run panel over the 3D world (local CLI launcher only).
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
  saveLiveRunTargets,
  triggerLiveRun,
  type LiveRunMachineStats,
  type LiveRunStatus,
} from "../../simulation/export/index.ts";
import { Icon } from "../../ui/components.ts";
import { getSessionStats, subscribeSessionStats, type BrowserSessionStats } from "../shared/index.ts";
import { LiveRunAgents } from "./LiveRunAgents.tsx";
import { LiveRunStats } from "./LiveRunStats.tsx";
import { LiveRunTargets } from "./LiveRunTargets.tsx";

export interface LiveRunPanelProps {
  project: Society;
  onSaveProject(project: Society): Promise<void>;
  close(): void;
}

export function LiveRunPanel({ project, onSaveProject, close }: LiveRunPanelProps): React.JSX.Element {
  const [status, setStatus] = React.useState<LiveRunStatus | null>(null);
  const [stats, setStats] = React.useState<LiveRunMachineStats | null>(null);
  const [targets, setTargets] = React.useState<RunTargetsFile>(() => defaultRunTargets());
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [busyAction, setBusyAction] = React.useState<"" | "start" | "stop">("");
  const [savingTarget, setSavingTarget] = React.useState(false);
  const [savingAgentId, setSavingAgentId] = React.useState<string | null>(null);
  const [sessionStats, setSessionStats] = React.useState<BrowserSessionStats>(() => getSessionStats(project));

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
    const timer = window.setInterval(poll, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
      controller.abort();
    };
  }, []);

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
    const person = project.people.find((p) => p.id === personId);
    if (!person) return;
    if (patch.runtime) setAgentRuntime(person, patch.runtime);
    if (patch.model) setAgentModel(person, patch.model);
    setSavingAgentId(personId);
    setError("");
    setNotice("");
    try {
      await onSaveProject(project);
      setNotice(`Saved ${person.name} to project Spawnfiles.`);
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
        setNotice(res.message || (action === "start" ? "Started via Spawnfile CLI." : "Stopped."));
      } else {
        setError(res.message || res.error || `Could not ${action} run.`);
      }
      const fresh = await fetchLiveRunStats().catch(() => null);
      if (fresh) setStats(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} run.`);
    } finally {
      setBusyAction("");
    }
  }

  const runState = stats?.run ?? status?.run ?? null;
  const spawnfileInstalled = status?.clis.spawnfile.installed === true;
  const isLocalTarget = targets.selectedTargetId === "local";
  const isRunning = runState?.running === true && isLocalTarget;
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
            {isRunning ? "Running" : status && !spawnfileInstalled ? "CLI missing" : "Stopped"}
          </span>
        </div>
        <div className="lr-head-actions">
          {spawnfileInstalled && (
            <>
              <button
                type="button"
                className="lr-action-btn primary"
                disabled={!isLocalTarget || isRunning || busyAction !== ""}
                onClick={() => void handleRunControl("start")}
              >
                {busyAction === "start" ? "Starting..." : "Start"}
              </button>
              <button
                type="button"
                className="lr-action-btn danger"
                disabled={!isLocalTarget || !isRunning || busyAction !== ""}
                onClick={() => void handleRunControl("stop")}
              >
                {busyAction === "stop" ? "Stopping..." : "Stop"}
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
          onChangeAgent={(id, patch) => void handleAgentChange(id, patch)}
        />

        <LiveRunStats
          rooms={status?.rooms ?? []}
          targetName={targetName}
          isLocalTarget={isLocalTarget}
          machineStats={stats}
          sessionStats={sessionStats}
          runState={runState}
        />
      </div>
    </aside>
  );
}
