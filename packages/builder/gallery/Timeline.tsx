// The live timeline as the app draws it, fed by a real run of the grid sample in the engine worker: the clock
// dock, the expanded drawer with its tracks, a jump on its way and the replay of a recorded moment.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { gridSociety } from "../src/simulation/cities/index.ts";
import { loadEngine, openWorldWorker, prepareLoadedSession, type SessionInput, type WorkerCommand } from "../src/simulation/live/index.ts";
import { timeText, weatherText, type FrameReply } from "../src/workbench/shared/index.ts";
import { LiveStripDock, ReplayBanner, TimelineDrawer, TimelineHistory, replyOf, type TimelineSnapshot } from "../src/workbench/timeline/index.ts";
import { Group, Item } from "./parts.tsx";

interface SampleRun { project: Society; input: SessionInput; snapshot: TimelineSnapshot; last: FrameReply }

// The run: an avenue closed at the start, a few live ticks, three quarters of an hour at full detail, a coarse
// jump of five hours, then a few live ticks again. Every reply is recorded the way the dock records it.
const OPENING_STEPS = 6, CLOSING_STEPS = 12, FULL_MINUTES = 45, COARSE_MINUTES = 300;

function record(project: Society, input: SessionInput, signal: AbortSignal, resolve: (run: SampleRun) => void, reject: (error: Error) => void): void {
  const worker = openWorldWorker(), history = new TimelineHistory();
  const ticks = (minutes: number): number => Math.round(minutes / (input.minutesPerTick ?? 1));
  const send = (command: WorkerCommand): void => worker.postMessage(command);
  const road = input.roadSections?.[0];
  let frames = 0;
  signal.addEventListener("abort", () => worker.terminate(), { once: true });
  history.reset(input.settings.startMinute);
  worker.onerror = (event) => { worker.terminate(); reject(Error(event.message || "The world worker could not open.")); };
  worker.onmessage = (event) => {
    const data = replyOf(event);
    if (data.type === "error") { worker.terminate(); reject(Error(data.message)); return; }
    if (data.type === "seek-progress") {
      if (data.frame) history.record(data.frame, data.localMinute, data.events ?? [], input);
      return;
    }
    if (data.type !== "frame") return;
    history.record(data.frame, data.localMinute, data.events, input);
    frames++;
    const tick = data.frame.tick;
    if (frames === 1 && road) send({ type: "road", id: road, closed: true });
    if (frames <= OPENING_STEPS) send({ type: "step" });
    else if (frames === OPENING_STEPS + 1) send({ type: "seek", tick: tick + ticks(FULL_MINUTES), fidelity: "full" });
    else if (frames === OPENING_STEPS + 2) send({ type: "seek", tick: tick + ticks(COARSE_MINUTES), fidelity: "coarse" });
    else if (frames < OPENING_STEPS + 2 + CLOSING_STEPS) send({ type: "step" });
    else { worker.terminate(); resolve({ project, input, snapshot: history.snapshot(), last: data }); }
  };
  send({ type: "open", input });
}

async function playSample(signal: AbortSignal): Promise<SampleRun> {
  const project = gridSociety();
  const prepared = await prepareLoadedSession(project);
  const input = prepared.input;
  if (!input) throw Error(prepared.error || "The grid sample has nothing to run.");
  await loadEngine();
  signal.throwIfAborted();
  return new Promise((resolve, reject) => record(project, input, signal, resolve, reject));
}

function useSampleRun(): SampleRun | string {
  const [run, setRun] = React.useState<SampleRun | string>("Running the grid sample in the engine…");
  React.useEffect(() => {
    const abort = new AbortController();
    playSample(abort.signal).then(
      (done) => { if (!abort.signal.aborted) setRun(done); },
      (error: unknown) => { if (!abort.signal.aborted) setRun(error instanceof Error ? error.message : String(error)); },
    );
    return () => abort.abort();
  }, []);
  return run;
}

// A patch of world the parts float over, laid out as the world pane lays them out.
const World = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <div className="editor-deck gallery-deck"><div className="gallery-world" data-pane="world">{children}</div></div>
);

const noop = (): void => undefined;

function Samples({ run }: { run: SampleRun }): React.JSX.Element {
  const { project, input, snapshot, last } = run;
  const [running, setRunning] = React.useState(true);
  const [speed, setSpeed] = React.useState(60);
  const [open, setOpen] = React.useState(false);
  const [replay, setReplay] = React.useState<number | undefined>(undefined);
  const [replayPlaying, setReplayPlaying] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null), settingsTriggerRef = React.useRef<HTMLButtonElement>(null);

  const minute = last.localMinute ?? input.settings.startMinute + last.simTime / 60;
  const weather = last.frame.weather, phase = last.frame.daylight?.phase;
  const sky = [phase && (phase[0] ?? "").toUpperCase() + phase.slice(1), weather && weatherText(weather, phase)].filter(Boolean).join(" · ");
  // A moment from the full-detail stretch, early in the run, for the replay sample.
  const recorded = snapshot.buckets[Math.floor(snapshot.buckets.length / 4)] ?? snapshot.buckets[0];
  const drawer = {
    snapshot, input, currentTick: last.frame.tick, running, speed, seekingLabel: "", seeking: false,
    supportsCoarseSeek: Boolean(last.supportsCoarseSeek), onToggleRun: () => setRunning(!running), onSpeedChange: setSpeed,
    onSeekToMinute: noop, onCancelSeek: noop, onCollapse: noop,
  };
  // Letting go in the past replays the recording, as in the app; ahead of now stays a jump target.
  const seekTo = (target: number): void => { if (target <= snapshot.horizonMinute) { setReplay(target); setReplayPlaying(false); } };
  const replayTick = snapshot.buckets.find((bucket) => bucket.minute >= (replay ?? 0))?.tick ?? last.frame.tick;

  return (
    <>
      <Item label="Clock dock (LiveStripDock); the arrows open the drawer" wide>
        <World>
          <div className="live-mount">
            <LiveStripDock
              project={project} output={last} failure="" stepping={false} compiling={false} running={running} speed={speed}
              stepMs={1000} minute={minute} sky={sky} weather={weather} face="dial" view="" timelineOpen={open}
              minds={{ phase: "", note: "" }} triggerRef={triggerRef} settingsTriggerRef={settingsTriggerRef}
              onToggleRun={() => setRunning(!running)} onToggleView={noop} onExpandTimeline={() => setOpen(true)}
            />
          </div>
          {open && <TimelineDrawer {...drawer} onCollapse={() => setOpen(false)} />}
        </World>
      </Item>
      <Item label="Expanded timeline (TimelineDrawer with TimelineTracks); drop the playhead in the past to replay" wide>
        <World>
          {replay !== undefined && (
            <ReplayBanner tick={replayTick} time={timeText(replay)} liveTime={timeText(snapshot.currentMinute)} playing={replayPlaying}
              onTogglePlay={() => setReplayPlaying(!replayPlaying)} onBackToLive={() => setReplay(undefined)} />
          )}
          <TimelineDrawer {...drawer} onSeekToMinute={seekTo} replayMinute={replay} onBackToLive={() => setReplay(undefined)} />
        </World>
      </Item>
      {recorded && (
        <Item label="Replay of a recorded moment (ReplayBanner)" wide>
          <World>
            <ReplayBanner tick={recorded.tick} time={timeText(recorded.minute)} liveTime={timeText(snapshot.currentMinute)} playing={false} onTogglePlay={noop} onBackToLive={noop} />
            <TimelineDrawer {...drawer} running={false} replayMinute={recorded.minute} onBackToLive={noop} />
          </World>
        </Item>
      )}
      <Item label="A jump on its way (TimelineDrawer, seeking)" wide>
        <World>
          <TimelineDrawer {...drawer} seeking seekingLabel={`Jumping to 18:00 (${timeText(snapshot.currentMinute)})…`} />
        </World>
      </Item>
    </>
  );
}

// The live timeline under the world, drawn from a real run of the grid sample.
export function Timeline(): React.JSX.Element {
  const run = useSampleRun();
  return (
    <Group id="timeline" title="Timeline" intro="The clock over the world and the timeline it opens, fed by a real run of the grid sample: a closed avenue, three quarters of an hour at full detail, then a coarse jump of five hours.">
      {typeof run === "string" ? <Item label="Live run"><p className="gallery-intro">{run}</p></Item> : <Samples run={run} />}
    </Group>
  );
}
