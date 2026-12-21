// "Replay" section of the Live Run panel: opens a sealed run folder in the world and scrubs its recorded frames.
// It reads only the frames on disk, so it works with Docker, Spawnfile and Simfile off.
import * as React from "react";
import {
  closeReplayRun,
  composedWorld,
  openReplayRun,
  refreshReplayRuns,
  seekReplay,
  toggleReplayPlaying,
} from "../shared/index.ts";

export function LiveRunReplay({ refreshKey }: { refreshKey: string }): React.JSX.Element {
  const world = React.useSyncExternalStore(composedWorld.subscribe, composedWorld.get);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    const controller = new AbortController();
    refreshReplayRuns(controller.signal).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not list sealed runs.");
    });
    return () => controller.abort();
  }, [refreshKey]);
  const replay = world.replay;
  const live = world.mode === "live";
  return (
    <section className="lr-section" aria-label="Replay" data-testid="live-run-replay">
      <div className="lr-sec-head">
        <span className="lr-sec-label">Replay</span>
        <span className="lr-sec-hint">{live ? "Live run in the world" : "Sealed runs"}</span>
      </div>
      {error && <p className="lr-alert error" role="alert">{error}</p>}
      {world.runs.length === 0 ? (
        <p className="lr-note">No sealed runs in this folder yet. Stop a run to seal it.</p>
      ) : (
        <div className="lr-replay-runs">
          {world.runs.map((run) => (
            <button
              key={run.id}
              type="button"
              className="lr-replay-run"
              aria-pressed={replay?.runId === run.id}
              disabled={!run.frames || live}
              data-run-id={run.id}
              onClick={() => (replay?.runId === run.id ? closeReplayRun() : void openReplayRun(run))}
            >
              <span>{run.id}</span>
              <span>{run.frames ? `${run.frames.count} frames` : "no frames"}</span>
            </button>
          ))}
        </div>
      )}
      {replay && (
        <div className="lr-replay-controls">
          <button type="button" className="button outline" onClick={toggleReplayPlaying}>
            {replay.playing ? "Pause" : "Play"}
          </button>
          <input
            type="range"
            className="lr-replay-scrub"
            aria-label="Replay tick"
            min={replay.firstTick}
            max={replay.lastTick}
            value={replay.tick}
            onChange={(e) => void seekReplay(Number(e.target.value))}
          />
          <span className="lr-sec-hint" data-testid="live-run-replay-tick">tick {replay.tick}</span>
        </div>
      )}
      {replay?.error && <p className="lr-alert error" role="alert">{replay.error}</p>}
    </section>
  );
}
