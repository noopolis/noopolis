// The live dock's self-contained hooks: the session input compiled on a worker, an engine worker warmed ahead
// of it, edit and capture events that pause or step playback, page visibility and the playback speed.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { compileSession, loadEngine, openWorldWorker, type LiveFrame } from "../../simulation/live/index.ts";
import { afterLayers, trackLayer, worldsSettled } from "../shared/index.ts";
import { captureMode } from "./capture-lighting.ts";
import { hasSession, replyOf, type PreparedInput } from "./live-log.ts";
import { defaultPlaybackSpeed } from "./live-speed.ts";

/** Whether a frame from a composed run is one the world draws. */
export const isLiveFrame = (frame: object): frame is LiveFrame => typeof (frame as { tick?: unknown }).tick === "number";
export const reducedMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

// The session input compiles on a worker once the world's layout is in. The last input stays until the new one
// is ready, so an edit with the same input keeps the session playing. A design opening with a crowd plays first
// without it (`crowdLater`) and reads as compiling until the whole session is in.
export function usePreparedSession(world: Society, revision: number): { prepared: PreparedInput | null; compiling: boolean } {
  const [prepared, setPrepared] = React.useState<PreparedInput | null>(null), [compiling, setCompiling] = React.useState(true);
  const played = React.useRef<string | null>(null);
  React.useEffect(() => {
    let open = true;
    const done = trackLayer("session");
    setCompiling(true);
    const early = played.current === world.id ? undefined : (input: PreparedInput): void => { if (open) setPrepared(input); };
    void afterLayers(["layout"]).then(() => compileSession(world, early)).then((input) => {
      if (!open) return;
      played.current = world.id;
      setPrepared(input);
      setCompiling(false);
      done();
    });
    return () => { open = false; done(); };
  }, [world, revision]);
  return { prepared, compiling };
}

// The whole session taking over from one played without its crowd: it opens on its own worker and steps to `tick`
// at full fidelity, the same state as playing it from the start, then hands `ready` its worker and that frame.
function openAt(input: NonNullable<PreparedInput["input"]>, tick: number, ready: (worker: Worker, frame: MessageEvent) => void, failed: () => void): Worker {
  const next = openWorldWorker();
  next.onmessage = (event: MessageEvent) => {
    const data = replyOf(event);
    if (data.type === "error") failed();
    else if (data.type === "frame" && data.sought) ready(next, event);
  };
  next.onerror = (event) => { event.preventDefault(); failed(); };
  next.postMessage({ type: "open", input });
  next.postMessage({ type: "seek", tick, fidelity: "full" });
  return next;
}

export interface CrowdHandover {
  /** The tick the early session waits at while the whole one steps there. */
  holdAt: number | null;
  /** Whether the session still waits for its crowd. */
  busy: boolean;
  /** The early worker the whole session takes over from, or null; call once per prepared session. */
  take(sameProject: boolean): Worker | null;
  /** Keeps an early session's worker for the next session to take over, ending it when none does by the next task. */
  keep(engine: Worker): void;
  /** Opens the whole session at `tick` while `early` waits there, then ends `early` and hands over to `ready`. */
  open(early: Worker, input: NonNullable<PreparedInput["input"]>, tick: number, ready: (worker: Worker, frame: MessageEvent) => void): Worker;
}

// A session played without its crowd keeps its worker until the whole one takes over at `holdAt`, where it waits.
export function useCrowdHandover(prepared: PreparedInput | null): CrowdHandover {
  const handing = React.useRef<Worker | null>(null), crowdLater = React.useRef(false), [holdAt, setHoldAt] = React.useState<number | null>(null);
  return {
    holdAt,
    busy: holdAt !== null || (crowdLater.current && !!prepared && !prepared.crowdLater),
    take(sameProject) {
      const early = handing.current;
      handing.current = null;
      setHoldAt(null);
      const upgrade = crowdLater.current && !prepared?.crowdLater && sameProject ? early : null;
      if (!upgrade) early?.terminate();
      crowdLater.current = !!prepared?.crowdLater;
      return upgrade;
    },
    keep(engine) {
      handing.current = engine;
      setTimeout(() => { if (handing.current === engine) { engine.terminate(); handing.current = null; } });
    },
    open(early, input, tick, ready) {
      setHoldAt(tick);
      const next = openAt(input, tick, (opened, frame) => { early.terminate(); setHoldAt(null); ready(opened, frame); }, () => { next.terminate(); setHoldAt(null); });
      return next;
    },
  };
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

/**
 * How a session restarted by an edit catches up to the tick the old one had reached: every tick in full. A coarse
 * jump skips the agents' scheduled departures, so anyone due to leave before the edit would stay home all day.
 */
export const resumeSeek = (tick: number): { type: "seek"; tick: number; fidelity: "full" } => ({ type: "seek", tick, fidelity: "full" });

// Projects the viewer paused in this page. Leaving the world for another view and coming back keeps them paused.
const pausedProjects = new Set<string>();
export const startsRunning = (projectId: string, autoplay: boolean): boolean => autoplay && !pausedProjects.has(projectId);
export function rememberRunning(projectId: string, running: boolean): void {
  if (running) pausedProjects.delete(projectId);
  else pausedProjects.add(projectId);
}
export function useRememberedRunning(projectId: string, autoplay: () => boolean): [boolean, React.Dispatch<React.SetStateAction<boolean>>] {
  const [running, setRunning] = React.useState(() => startsRunning(projectId, autoplay()));
  React.useEffect(() => rememberRunning(projectId, running), [projectId, running]);
  return [running, setRunning];
}
