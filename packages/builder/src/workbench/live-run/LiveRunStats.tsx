// Moltnet room summary and live Machine + Simulation stats grid in the floating Live Run drawer.
import * as React from "react";
import type { RoomSummary } from "@noopolis/model";
import type { LiveRunMachineStats, LiveRunProcessState } from "../../simulation/export/index.ts";
import type { BrowserSessionStats } from "../shared/index.ts";

export interface LiveRunStatsProps {
  rooms: readonly RoomSummary[];
  targetName: string;
  isLocalTarget: boolean;
  machineStats: LiveRunMachineStats | null;
  sessionStats: BrowserSessionStats;
  runState: LiveRunProcessState | null;
}

function formatGigabytes(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  return gb >= 100 ? `${Math.round(gb)}` : gb.toFixed(1);
}

export function LiveRunStats({
  rooms,
  targetName,
  isLocalTarget,
  machineStats,
  sessionStats,
  runState,
}: LiveRunStatsProps): React.JSX.Element {
  const running = runState?.running === true && isLocalTarget;
  const cpuText = machineStats ? `${machineStats.cpuPercent}%` : "...";
  const memText = machineStats
    ? `${formatGigabytes(machineStats.memoryUsedBytes)} / ${formatGigabytes(machineStats.memoryTotalBytes)} GB`
    : "...";
  const containerText = !machineStats
    ? "..."
    : machineStats.containers.available
      ? `${machineStats.containers.running} / ${machineStats.containers.total} up`
      : "Docker off";
  const tickRateText = sessionStats.active ? `${sessionStats.tickRate.toFixed(1)} / s` : "0.0 / s";
  const awakeText = `${sessionStats.agentsAwake} / ${sessionStats.agentsTotal}`;
  const simTimeText = sessionStats.active ? sessionStats.simTime : "--:--";
  const runLabel = !isLocalTarget
    ? "Later slice"
    : runState?.state === "unavailable"
      ? "No CLI"
      : running
        ? "Running"
        : "Stopped";

  const rows: readonly [string, string][] = [
    ["CPU", cpuText],
    ["Tick rate", tickRateText],
    ["Memory", memText],
    ["Agents awake", awakeText],
    ["Containers", containerText],
    ["Sim time", simTimeText],
    ["Target", targetName],
    ["Spawnfile", runLabel],
  ];

  const roomNames = rooms.map((r) => "#" + r.room).slice(0, 4).join(", ");

  return (
    <>
      <section className="lr-section" aria-label="Moltnet network">
        <div className="lr-sec-head">
          <span className="lr-sec-label">Moltnet network</span>
        </div>
        <div className="lr-moltnet-box">
          <div className="lr-moltnet-row">
            <span className="lr-mono-strong">{isLocalTarget ? "127.0.0.1 (local)" : targetName}</span>
            <span className={"lr-moltnet-status" + (running ? " live" : "")}>
              {!isLocalTarget ? "Not connected (later slice)" : running ? "Running" : "Offline"}
            </span>
          </div>
          <div className="lr-sec-hint">
            {rooms.length ? `${rooms.length} declared room${rooms.length === 1 ? "" : "s"} · ${roomNames}` : "No Moltnet rooms declared"}
          </div>
        </div>
      </section>

      <section className="lr-section" aria-label="Machine and simulation stats">
        <div className="lr-sec-head">
          <span className="lr-sec-label">Machine &amp; simulation stats</span>
        </div>
        <div className="lr-stats-table" data-testid="live-run-stats">
          {rows.map(([label, value]) => (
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
