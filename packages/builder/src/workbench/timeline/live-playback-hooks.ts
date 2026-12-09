// The live dock's self-contained hooks: the session input compiled on a worker, an engine worker warmed ahead
// of it, edit and capture events that pause or step playback, page visibility and the playback speed.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { compileSession, loadEngine, openWorldWorker } from "../../simulation/live/index.ts";
import { afterLayers, trackLayer, worldsSettled } from "../shared/index.ts";
import { captureMode } from "./capture-lighting.ts";
import { hasSession, type PreparedInput } from "./live-log.ts";
import { defaultPlaybackSpeed } from "./live-speed.ts";

// The session input compiles on a worker once the world's layout is in. The last input stays until the new one
// is ready, so an edit with the same input keeps the session playing.
export function usePreparedSession(world: Society, revision: number): { prepared: PreparedInput | null; compiling: boolean } {
  const [prepared, setPrepared] = React.useState<PreparedInput | null>(null), [compiling, setCompiling] = React.useState(true);
  React.useEffect(() => {
    let open = true;
    const done = trackLayer("session");
    setCompiling(true);
    void afterLayers(["layout"]).then(() => compileSession(world)).then((input) => {
      if (!open) return;
      setPrepared(input);
      setCompiling(false);
      done();
    });
    return () => { open = false; done(); };
  }, [world, revision]);
  return { prepared, compiling };
}

// The engines download once the world's own chunk is in, and a worker starts reading them while the main
// thread compiles the input; the session then opens on that worker.
export function useWarmWorker(project: Society, worker: React.RefObject<Worker | null>): React.MutableRefObject<Worker | null> {
  const warm = React.useRef<Worker | null>(null);
  React.useEffect(() => {
    let open = true;
    if (!hasSession(project)) return;
    void worldsSettled().then(loadEngine).then(() => {
      if (open && !worker.current && !warm.current) warm.current = openWorldWorker();
    }, () => {});
    return () => { open = false; warm.current?.terminate(); warm.current = null; };
  }, []);
  return warm;
}

// An edit pauses playback and resumes it only if the edit paused it; a capture run steps it frame by frame.
export function usePlaybackEvents(
  runningRef: React.RefObject<boolean>,
  autoPausedByEdit: React.MutableRefObject<boolean>,
  setRunning: (running: boolean) => void,
  worker: React.RefObject<Worker | null>,
  busy: React.RefObject<boolean>,
  commandRef: React.MutableRefObject<(type: "step" | "loop" | "restart") => void>,
): void {
  React.useEffect(() => {
    const onPlayback = (event: Event): void => {
      const action = event instanceof CustomEvent ? (event.detail as { action?: string } | null)?.action : undefined;
      if (action === "pause-for-edit" && runningRef.current) { autoPausedByEdit.current = true; setRunning(false); }
      else if (action === "resume-from-edit" && autoPausedByEdit.current) { autoPausedByEdit.current = false; setRunning(true); }
    };
    const onCaptureStep = (): void => {
      if (!runningRef.current && worker.current && !busy.current) commandRef.current("step");
    };
    window.addEventListener("noopolis:live-playback", onPlayback);
    if (captureMode()) window.addEventListener("noopolis:capture-step", onCaptureStep);
    return () => {
      window.removeEventListener("noopolis:live-playback", onPlayback);
      window.removeEventListener("noopolis:capture-step", onCaptureStep);
    };
  }, []);
}

export function usePageVisible(): boolean {
  const [visible, setVisible] = React.useState(() => !document.hidden);
  React.useEffect(() => {
    const changed = (): void => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  return visible;
}

// The session's default speed until the viewer picks one.
export function usePlaybackSpeed(project: Society, input: PreparedInput["input"] | undefined): [number, (next: number) => void] {
  const [speed, setSpeedState] = React.useState(() => defaultPlaybackSpeed(project));
  const speedOverridden = React.useRef(false);
  const setSpeed = (next: number): void => {
    speedOverridden.current = true;
    setSpeedState(next);
  };
  React.useEffect(() => {
    if (!speedOverridden.current && input) {
      setSpeedState(defaultPlaybackSpeed(project, input));
    }
  }, [project, input]);
  return [speed, setSpeed];
}
