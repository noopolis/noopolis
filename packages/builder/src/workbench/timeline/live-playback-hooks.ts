// The live dock's self-contained hooks: the session input compiled on a worker, an engine worker warmed ahead
// of it, edit and capture events that pause or step playback, page visibility and the playback speed. A session
// that takes over from the one playing catches up in live-handover.ts.
import * as React from "react";
import { ownChoice, type Society } from "@noopolis/model";
import { compileSession, findCachedSessionBySource, loadEngine, openWorldWorker, recordedInput, restartSession, type CrowdStart } from "../../simulation/live/index.ts";
import { hasCityTransitLines, OLD_STOPS_EVENT, sessionUsesOldStops, setOldStopsProject, streetOnMap } from "../../worlds/contract/index.ts";
import { afterLayers, mindRunFiles, offerRunDownload, trackLayer, useIncomingLink, withIncomingLink, worldsSettled } from "../shared/index.ts";
import { captureMode } from "./capture-lighting.ts";
import { hasSession, startSessionRecording, type PreparedInput } from "./live-log.ts";
import { defaultPlaybackSpeed, stepIntervalMs } from "./live-speed.ts";
import { clearSavedSessionInput, readCheckpoint, readSavedSessionInput, resolveSessionInput, savedCrowdStart, saveSessionInput, type SavedSessionInput, type SessionCheckpoint } from "./session-resume.ts";

// The session input compiles on a worker once the world's layout is in. The last input stays until the new one
// is ready, so an edit with the same input keeps the session playing. A design opening with a crowd plays first
// without it (`crowdLater`) and reads as compiling until the whole session is in. A world that receives another's
// weather takes it in before it plays (`withIncomingLink`), and starts again when its link changes.
// A crowd that comes in while the session plays does so at a tick chosen from `clock`. Every later compile of that
// session keeps it, and so does a reload; `missed` asks for another when the session could not make it.
export interface PlayingClock { tick: number; at: number; running: boolean; stepMs?: number; /** Where it has played on from without a stop or a jump. */ since?: { tick: number; at: number } }
/** The clock now, keeping where it has played from. */
export const playingClock = (last: PlayingClock, tick: number, running: boolean, at = Date.now()): PlayingClock =>
  ({ tick, at, running, since: last.since && last.running && running && tick > last.since.tick && (tick === last.tick || tick === last.tick + 1) ? last.since : { tick, at } });
// A busy computer steps later than the speed asks for.
export function playedRate({ tick, at, since }: PlayingClock, asked: number): number {
  return since && tick - since.tick >= 4 ? Math.min(asked, (tick - since.tick) / (at - since.at)) : asked;
}
export interface PrepareSessionDeps {
  readStored?: (project: string) => Promise<SavedSessionInput | undefined>;
  findCached?: (source: string) => Promise<PreparedInput | null>;
  compile?: typeof compileSession;
  saveInput?: (project: string, world: Society, prepared: PreparedInput, source: Promise<string | undefined>) => Promise<void>;
}

/** Resolves a saved run's input (side record, cross-build cache, or legacy opening compile) or compiles fresh. */
export async function prepareWorldSessionInput(
  world: Society,
  saved: SessionCheckpoint | undefined,
  early: ((first: PreparedInput) => void) | undefined,
  start: () => CrowdStart | undefined,
  deps: PrepareSessionDeps = {},
): Promise<PreparedInput> {
  const readStored = deps.readStored ?? readSavedSessionInput;
  const findCached = deps.findCached ?? findCachedSessionBySource;
  const compile = deps.compile ?? compileSession;
  const persistInput = deps.saveInput ?? saveSessionInput;
  const readSaved = async (): Promise<SavedSessionInput | undefined> => {
    const stored = await readStored(world.id);
    if (stored || !saved?.source) return stored;
    const cached = await findCached(saved.source);
    return cached?.key && cached.input ? { source: saved.source, key: cached.key, input: cached.input } : undefined;
  };
  return resolveSessionInput(
    world,
    saved,
    readSaved,
    () => compile(world, early, start),
    () => compile(world, undefined, start, true),
    (migrated, stamp) => { void persistInput(world.id, world, migrated, Promise.resolve(stamp)).catch(() => {}); },
  );
}

/** Draws a world's stops where its recording has them, and has the world pane build them again when that changes. */
function standStops(projectId: string, old: boolean): void {
  if (setOldStopsProject(projectId, old)) window.dispatchEvent(new CustomEvent(OLD_STOPS_EVENT, { detail: { projectId, old } }));
}

export function usePreparedSession(world: Society, revision: number, clock: React.MutableRefObject<PlayingClock>): { prepared: PreparedInput | null; compiling: boolean; missed(): void; restart(): void; firstFrame(target?: HTMLElement | null): void } {
  const [prepared, setPrepared] = React.useState<PreparedInput | null>(null), [compiling, setCompiling] = React.useState(true);
  const waiting = React.useRef<(() => void) | null>(null);
  const mounting = React.useRef<MutationObserver | null>(null);
  function firstFrame(target?: HTMLElement | null): void {
    if (!waiting.current) return;
    // The stand-in graph stores a frame, but only the mounted world can draw it.
    const pane = target?.closest(".map-panel")?.querySelector<HTMLElement>(".orbit-pane");
    if (pane && pane.dataset["liveTick"] === undefined) {
      mounting.current ??= new MutationObserver(() => firstFrame(target));
      mounting.current.observe(pane, { attributes: true, attributeFilter: ["data-live-tick"] });
      return;
    }
    mounting.current?.disconnect(); mounting.current = null;
    waiting.current(); waiting.current = null;
  }
  const reset = React.useRef(""), played = React.useRef<string | null>(null), link = useIncomingLink(world.id);
  const [misses, setMisses] = React.useState(0), came = React.useRef({ from: 0, misses: 0 });
  React.useEffect(() => {
    let open = true;
    const done = trackLayer("session");
    setCompiling(true);
    let input = prepared?.input;
    // A small crowd can finish compiling before the first worker even opens. Give the view its first frame
    // before replacing that worker. The clock runs as usual and an invisible view need not paint.
    let drawn: Promise<void> | undefined;
    const early = played.current === world.id ? undefined : (first: PreparedInput): void => {
      if (!open) return;
      input = first.input;
      drawn = new Promise((resolve) => { waiting.current = resolve; });
      setPrepared(first);
    };
    const now = (): CrowdStart => {
      if (reset.current === world.id) return { from: 0 };
      const { tick, at, running } = clock.current, speed = Number(preference(world.id, "speed")) || defaultPlaybackSpeed(world, input);
      return { tick, at: tick ? at : Date.now(), rate: running ? playedRate(clock.current, 1 / stepIntervalMs(input?.minutesPerTick, speed)) : 0, slower: 1.5 ** misses };
    };
    // A linked world's weather is laid over one crowd's whole run, so that crowd is there from the start.
    const compile = async (): Promise<PreparedInput> => {
      const saved = early && !link ? await readCheckpoint(world.id).catch(() => undefined) : undefined;
      const start = (): CrowdStart | undefined => link ? undefined : saved ? savedCrowdStart(saved) : early || misses > came.current.misses ? now() : { from: came.current.from };
      const beforeSend = !starts && streetOnMap(world) ? afterLayers(["world"]) : undefined;
      const result = await prepareWorldSessionInput(world, saved, early, start, {
        compile: (project, first, clock, legacy) => compileSession(project, first, clock, legacy, beforeSend),
      });
      if (open && !saved && !document.hidden) await drawn;
      return result;
    };
    // A link that starts or stops while this world plays does so at the tick it shows; an edit keeps the run's spans.
    const starts = played.current === world.id;
    void afterLayers(["layout"]).then(() => open ? compile() : {}).then((input) => withIncomingLink(world, input, () => open, starts)).then(async (input) => {
      const old = open && await sessionUsesOldStops(world, input.input?.settings.transitStopPoses).catch(() => false);
      if (!open) return;
      if (reset.current === world.id) { input = restartSession(input); reset.current = ""; }
      standStops(world.id, old);
      played.current = world.id;
      came.current = { from: input.input?.settings.crowdFrom ?? 0, misses };
      setPrepared(input);
      setCompiling(false);
      done();
    });
    return () => { open = false; firstFrame(); done(); };
  }, [world, revision, link, misses]);
  // A reset during the first compile applies to the whole session as soon as it arrives.
  function restart(): void {
    came.current.from = 0;
    void clearSavedSessionInput(world.id).catch(() => {});
    if (compiling) reset.current = world.id;
    if (prepared) setPrepared(restartSession(prepared));
  }
  return { prepared, compiling, restart, firstFrame, missed: () => setMisses((n) => n + 1) };
}

/** The build a session most likely runs, before its world has compiled: the compiled world has the last word. */
const likelyBuild = (project: Society): { steeredWalking: true } | undefined =>
  ownChoice(project) && !hasCityTransitLines(project) ? { steeredWalking: true } : undefined;

/** The city shows its static meshes before the live engine takes bandwidth or CPU. */
export async function afterCityPicture(project: Society): Promise<void> {
  if (!streetOnMap(project)) return;
  await afterLayers(["layout", "world"]);
  if (document.hidden) return;
  await new Promise<void>((done) => {
    let second = 0;
    const finish = (): void => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      document.removeEventListener("visibilitychange", finish);
      done();
    };
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(finish); });
    document.addEventListener("visibilitychange", finish);
  });
}

// After the city has a picture, an engine worker warms while the session input compiles.
// Once a session (`spare`, its key) plays with
// nothing catching up, a worker warms for the next one to catch up on, so an edit starts no engine beside the clock.
export function useWarmWorker(project: Society, worker: React.RefObject<Worker | null>, spare: string | null): React.MutableRefObject<Worker | null> {
  const warm = React.useRef<Worker | null>(null);
  React.useEffect(() => {
    let open = true;
    if (!hasSession(project)) return;
    void worldsSettled().then(() => afterCityPicture(project)).then(() => {
      if (open) return loadEngine(likelyBuild(project));
    }).then(() => {
      if (open && !worker.current && !warm.current) warm.current = openWorldWorker(likelyBuild(project));
    }, () => {});
    return () => { open = false; warm.current?.terminate(); warm.current = null; };
  }, []);
  React.useEffect(() => {
    if (spare === null) return;
    const later = setTimeout(() => { warm.current ??= openWorldWorker(likelyBuild(project)); }, 2000);
    return () => clearTimeout(later);
  }, [spare]);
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

/** Who decides is settled when a session starts: turning it on or off starts the session again. */
export function useRestartOnOwnChoice(project: Society, restart: React.MutableRefObject<{ id: string; minute?: number; minds?: boolean } | null>): void {
  const { id } = project, on = ownChoice(project), was = React.useRef({ id, on });
  if (was.current.id === id && was.current.on !== on) restart.current = { id, minds: true };
  was.current = { id, on };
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

const preference = (project: string, key: string): string | null => {
  try { return localStorage.getItem("noopolis.playback." + key + "." + project); } catch { return null; }
};
function storePreference(project: string, key: string, value: string): void {
  try { localStorage.setItem("noopolis.playback." + key + "." + project, value); } catch { /* private browsing */ }
}

/** Jumps the live clock ahead to the minute of the day a real city's tour film asks for (`noopolis:tour-seek`,
 *  city-film.ts), never back into the recorded past. */
export function useTourSeek(seek: React.MutableRefObject<(minute: number, ahead: boolean) => void>): void {
  React.useEffect(() => {
    const jump = (event: Event): void => {
      const minute: unknown = event instanceof CustomEvent ? (event.detail as { minute?: unknown } | null)?.minute : undefined;
      if (typeof minute === "number" && Number.isFinite(minute)) seek.current(minute, true);
    };
    window.addEventListener("noopolis:tour-seek", jump);
    return () => window.removeEventListener("noopolis:tour-seek", jump);
  }, []);
}

/** The pace a real city's tour asks the clock for while it plays (`noopolis:tour-pace`, city-director.ts), or none. */
export function tourPace(event: Event): number | undefined {
  const speed: unknown = event instanceof CustomEvent ? (event.detail as { speed?: unknown } | null)?.speed : undefined;
  return typeof speed === "number" && speed > 0 ? speed : undefined;
}

// The session's default speed until the viewer picks one. While a city tour plays the clock keeps the tour's pace, so
// what its shots show stays in them; when it stops the viewer's speed returns, and a speed the viewer picks wins.
export function usePlaybackSpeed(project: Society, input: PreparedInput["input"] | undefined): [number, (next: number) => void] {
  const [speed, setSpeedState] = React.useState(() => Number(preference(project.id, "speed")) || defaultPlaybackSpeed(project));
  const [pace, setPace] = React.useState<number | undefined>(undefined);
  const speedOverridden = React.useRef(!!preference(project.id, "speed"));
  const setSpeed = (next: number): void => {
    storePreference(project.id, "speed", String(next));
    speedOverridden.current = true;
    setSpeedState(next);
    setPace(undefined);
  };
  React.useEffect(() => {
    if (!speedOverridden.current && input) {
      setSpeedState(defaultPlaybackSpeed(project, input));
    }
  }, [project, input]);
  React.useEffect(() => {
    const paced = (event: Event): void => setPace(tourPace(event));
    window.addEventListener("noopolis:tour-pace", paced);
    return () => window.removeEventListener("noopolis:tour-pace", paced);
  }, []);
  return [pace ?? speed, setSpeed];
}

/**
 * Whether a frame starts the sky again: a seek the viewer asked for, a restart or a step back in time. The frame a
 * session handed over after an edit stands at the same moment, so its clouds go on where they were.
 */
export const startsSky = (frame: { tick: number; sought?: boolean | undefined }, previousTick: number, handedOver: boolean): boolean =>
  (!!frame.sought && !handedOver) || frame.tick === 0 || frame.tick < previousTick;

// Projects the viewer paused in this page. Leaving the world for another view and coming back keeps them paused.
const pausedProjects = new Set<string>();
export const startsRunning = (projectId: string, autoplay: boolean): boolean => autoplay && preference(projectId, "paused") !== "true" && !pausedProjects.has(projectId);
/** Whether a world plays as it opens: only once someone lives in it. An empty city waits, so its clock does not run
 *  while the first home is placed and the first Play is the user's. */
export const playsOnOpen = (people: number): boolean => people > 0;
export function rememberRunning(projectId: string, running: boolean): void {
  storePreference(projectId, "paused", String(!running));
  if (running) pausedProjects.delete(projectId);
  else pausedProjects.add(projectId);
}
export function useRememberedRunning(projectId: string, autoplay: () => boolean): [boolean, React.Dispatch<React.SetStateAction<boolean>>] {
  const [running, setRunning] = React.useState(() => startsRunning(projectId, autoplay()));
  React.useEffect(() => rememberRunning(projectId, running), [projectId, running]);
  return [running, setRunning];
}

interface RunDownloadParts {
  prepared: PreparedInput | null;
  tick: number;
  /** Read when the download starts, as the refs they live in change without a render. */
  edits(): Parameters<typeof startSessionRecording>[2];
  worker: React.RefObject<Worker | null>;
  recorder: React.MutableRefObject<Pick<Worker, "terminate"> | null>;
  recording: boolean;
  setRecording(next: boolean): void;
  setError(message: string): void;
}

/** Starts the run download (`<project>-run.zip`) and offers it to the page (the Export sheet) once a tick is recorded. */
export function useRunDownload(projectId: string, parts: RunDownloadParts): () => void {
  const latest = React.useRef(parts);
  latest.current = parts;
  const start = React.useCallback((): void => {
    const { prepared, tick, edits, worker, recorder, setRecording, setError } = latest.current;
    if (recorder.current || prepared?.crowdLater) return;
    setRecording(true);
    recorder.current = startSessionRecording(projectId, prepared?.input && recordedInput(prepared.input, tick + 1), edits(), setError, () => {
      recorder.current = null;
      setRecording(false);
    }, () => mindRunFiles(projectId), worker.current);
  }, [projectId]);
  const available = parts.tick > 0 && !!parts.prepared?.input && !parts.prepared.crowdLater;
  React.useEffect(() => {
    offerRunDownload(available ? { projectId, ticks: parts.tick, recording: parts.recording, start } : null);
  }, [projectId, available, parts.tick, parts.recording, start]);
  React.useEffect(() => () => offerRunDownload(null), []);
  return start;
}
