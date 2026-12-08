// Moltnet reachability summary plus clearly separated Host ("This Mac") and Browser preview stats.
import * as React from "react";
import type { RoomSummary } from "@noopolis/model";
import type { LiveRunMachineStats, LiveRunMoltnetProbe, LiveRunProcessState } from "../../simulation/export/index.ts";
import type { BrowserSessionStats } from "../shared/index.ts";

export interface LiveRunStatsProps {
  rooms: readonly RoomSummary[];
  targetName: string;
  isLocalTarget: boolean;
  machineStats: LiveRunMachineStats | null;
  sessionStats: BrowserSessionStats;
  runState: LiveRunProcessState | null;
  moltnet: LiveRunMoltnetProbe | null;
}

function formatGigabytes(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  return gb >= 100 ? `${Math.round(gb)}` : gb.toFixed(1);
}

function formatSpawnfileState(runState: LiveRunProcessState | null): string {
  if (!runState) return "...";
  if (runState.state === "unavailable") return "No CLI";
  if (runState.state === "starting") return "Starting...";
  if (runState.state === "stopping") return "Stopping...";
  return runState.running ? "Running" : "Stopped";
}

export function LiveRunStats({
  rooms,
  targetName,
  isLocalTarget,
  machineStats,
  sessionStats,
  runState,
  moltnet,
}: LiveRunStatsProps): React.JSX.Element {
  const moltnetReachable = isLocalTarget && moltnet?.reachable === true;
  const cpuText = machineStats ? `${machineStats.cpuPercent}%` : "...";
  const memText = machineStats
    ? `${formatGigabytes(machineStats.memoryUsedBytes)} / ${formatGigabytes(machineStats.memoryTotalBytes)} GB`
    : "...";
  const containerText = !machineStats
    ? "..."
    : machineStats.containers.available
      ? `${machineStats.containers.running} / ${machineStats.containers.total} up`
      : "Docker off";

  const hostRows: readonly [string, string][] = [
    ["CPU", cpuText],
    ["Memory", memText],
    ["Containers", containerText],
    ["Spawnfile", formatSpawnfileState(runState)],
  ];

  const composed = runState?.composedTick !== undefined && runState.composedTick >= 0;
  const simRunRows: readonly [string, string][] = [
    ["Sim tick", composed ? String(runState?.composedTick) : "--"],
    ["Sim speed", composed && runState?.composedSimSpeed ? `${runState.composedSimSpeed.toFixed(1)}x` : "--"],
    ["Run tick rate", composed && runState?.composedTicksPerSecond !== undefined ? `${runState.composedTicksPerSecond.toFixed(2)} / s` : "--"],
    ["Organization", runState?.organizationReady ? "Ready" : runState?.running || runState?.state === "starting" ? "Starting..." : "Stopped"],
  ];

  const tickRateText = sessionStats.active ? `${sessionStats.tickRate.toFixed(1)} / s` : "0.0 / s";
  const awakeText = sessionStats.active
    ? `${sessionStats.agentsAwake} / ${sessionStats.agentsTotal}`
    : `0 / ${sessionStats.agentsTotal}`;
  const simTimeText = sessionStats.active ? sessionStats.simTime : "--:--";

  const previewRows: readonly [string, string][] = [
    ["Tick rate", tickRateText],
    ["Agents awake", awakeText],
    ["Sim time", simTimeText],
  ];

  const roomNames = rooms.map((r) => "#" + r.room).slice(0, 4).join(", ");
  const moltnetAddress = isLocalTarget ? (moltnet?.address || "127.0.0.1 (local)") : targetName;
  const moltnetStatus = !isLocalTarget
    ? "Not connected (later slice)"
    : moltnetReachable
      ? "Running"
      : "Offline";

  return (
    <>
      <section className="lr-section" aria-label="Moltnet network">
        <div className="lr-sec-head">
          <span className="lr-sec-label">Moltnet network</span>
        </div>
        <div className="lr-moltnet-box">
          <div className="lr-moltnet-row">
            <span className="lr-mono-strong">{moltnetAddress}</span>
            <span className={"lr-moltnet-status" + (moltnetReachable ? " live" : "")}>
              {moltnetStatus}
            </span>
          </div>
          <div className="lr-sec-hint">
            {rooms.length ? `${rooms.length} declared room${rooms.length === 1 ? "" : "s"} · ${roomNames}` : "No Moltnet rooms declared"}
          </div>
        </div>
      </section>

      <section className="lr-section" aria-label={`${targetName} stats`}>
        <div className="lr-sec-head">
          <span className="lr-sec-label">{targetName}</span>
          <span className="lr-sec-hint">{isLocalTarget ? "Local host" : "Remote target"}</span>
        </div>
        {isLocalTarget ? (
          <div className="lr-stats-table" data-testid="live-run-host-stats">
            {hostRows.map(([label, value]) => (
              <div key={label} className="lr-stat-row">
                <span className="lr-stat-k">{label}</span>
                <span className="lr-stat-v">{value}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="lr-moltnet-box" data-testid="live-run-host-stats">
            <div className="lr-moltnet-row">
              <span className="lr-mono-strong">{targetName}</span>
              <span className="lr-moltnet-status">Not connected (later slice)</span>
            </div>
            <div className="lr-sec-hint">Host metrics appear once connected.</div>
          </div>
        )}
      </section>

      {isLocalTarget && (
        <section className="lr-section" aria-label="Simulation run stats">
          <div className="lr-sec-head">
            <span className="lr-sec-label">Simulation run</span>
            <span className="lr-sec-hint">Simfile clock</span>
          </div>
          <div className="lr-stats-table" data-testid="live-run-sim-stats">
            {simRunRows.map(([label, value]) => (
              <div key={label} className="lr-stat-row">
                <span className="lr-stat-k">{label}</span>
                <span className="lr-stat-v">{value}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="lr-section" aria-label="Browser preview stats">
        <div className="lr-sec-head">
          <span className="lr-sec-label">Browser preview</span>
          <span className="lr-sec-hint">Visual sim only</span>
        </div>
        <div className="lr-stats-table single" data-testid="live-run-preview-stats">
          {previewRows.map(([label, value]) => (
            <div key={label} className="lr-stat-row">
              <span className="lr-stat-k">{label}</span>
              <span className="lr-stat-v">{value}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
