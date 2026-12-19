// The playback bar's waveform: a click opens the full timeline, and hovering it (a long press on touch, or focus and
// the arrow keys) opens What if for the moment under the pointer. What if names the time and what the timeline
// recorded there, and offers the real next steps: replay the recording from there (behind the clock) or jump the live
// clock to it (ahead), and the full timeline. It shows nothing until the timeline has a sample.
import * as React from "react";
import { timeText } from "./live-log.ts";
import type { TimelineSnapshot } from "./timeline-history.ts";
import type { WaveformData } from "./live-waveform.ts";
import { MOMENT_STEP_MINUTES, momentAt, momentSummary, playheadFraction, type WhatIfMoment } from "./whatif-moment.ts";

export interface WaveformWhatIfProps {
  wave: WaveformData;
  timeline?: TimelineSnapshot | undefined;
  timelineOpen: boolean;
  onExpandTimeline(): void;
  /** Seeks the session: into the recording behind the clock, or the live clock ahead. */
  onSeekToMinute?: ((minute: number) => void) | undefined;
}

const LONG_PRESS_MS = 450;
// The V33 waveform's spacing: 76 bars across the past of a desktop bar.
const BAR_PITCH = 4.2;
// Room left clear before the needle.
const NEEDLE_GAP = 8;

function resample(bars: readonly number[], count: number): number[] {
  if (!bars.length) return [];
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i / count) * bars.length), to = Math.max(from + 1, Math.floor(((i + 1) / count) * bars.length));
    return Math.max(...bars.slice(from, to));
  });
}

function UpGlyph(): React.JSX.Element {
  return <svg viewBox="0 0 24 24" className="v33-wave-chevron" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round"><path d="m6 15 6-6 6 6" /></svg>;
}

function BranchGlyph(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="v33-whatif-glyph" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <circle cx="6" cy="5" r="2.5" /><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="5" r="2.5" />
      <path d="M6 7.5v9M18 7.5c0 7.5-12 1-12 9" />
    </svg>
  );
}

function WhatIfTip({ moment, onSeek, onTimeline }: { moment: WhatIfMoment; onSeek?: (() => void) | undefined; onTimeline(): void }): React.JSX.Element {
  const time = timeText(moment.minute);
  return (
    <div className="v33-whatif-tip" role="group" aria-label={"What if from " + time} data-moment={moment.minute}
      data-past={moment.past} style={{ "--moment": moment.fraction } as React.CSSProperties}>
      <div className="v33-whatif-head">
        <span className="v33-whatif-time">{time}</span>
        <small>{moment.past ? "Recorded" : "Ahead of the clock"}</small>
      </div>
      <strong>{momentSummary(moment)}</strong>
      {moment.events.map((mark) => <span key={mark.id} className="v33-whatif-event">{mark.title}</span>)}
      <p className="v33-whatif-note">
        {moment.past ? "Replays read-only from here. Edits apply to the live run." : "Runs the live clock ahead to this time."}
      </p>
      <div className="v33-whatif-actions">
        {onSeek && (
          <button type="button" className="v33-whatif-go" onClick={onSeek}>
            <BranchGlyph />{moment.past ? "Replay from here" : "Jump to here"}
          </button>
        )}
        <button type="button" className="v33-whatif-more" onClick={onTimeline}>Open timeline</button>
      </div>
    </div>
  );
}

export function WaveformWhatIf({ wave, timeline, timelineOpen, onExpandTimeline, onSeekToMinute }: WaveformWhatIfProps): React.JSX.Element {
  const [moment, setMoment] = React.useState<WhatIfMoment | null>(null);
  const wrap = React.useRef<HTMLDivElement>(null), track = React.useRef<HTMLSpanElement>(null), toggle = React.useRef<HTMLButtonElement>(null);
  const press = React.useRef<ReturnType<typeof setTimeout> | null>(null), pressed = React.useRef(false);
  // The past keeps one bar every few pixels whatever the hour, like the drawn day: resample the recorded bars to it.
  // Bars sit at a fixed pitch from the start and scale in place, so nothing already drawn moves as the day runs.
  const [trackWidth, setTrackWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = track.current?.querySelector(".v33-wave-past");
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setTrackWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const pastBars = React.useMemo(() => resample(wave.bars.slice(0, Math.max(2, Math.round(wave.bars.length * wave.progress))),
    Math.floor(Math.max(0, trackWidth * wave.progress - NEEDLE_GAP) / BAR_PITCH)), [wave, trackWidth]);
  const miniBars = React.useMemo(() => resample(wave.bars, 14), [wave]);
  const fractionAt = (clientX: number): number => {
    const box = track.current?.getBoundingClientRect();
    return box && box.width ? (clientX - box.left) / box.width : 0;
  };
  const clearPress = (): void => { if (press.current) clearTimeout(press.current); press.current = null; };
  React.useEffect(() => clearPress, []);
  React.useEffect(() => { if (timelineOpen) setMoment(null); }, [timelineOpen]);
  const close = (focus: boolean): void => { setMoment(null); if (focus) toggle.current?.focus({ preventScroll: true }); };
  const step = (minutes: number): void => {
    const from = moment ?? (timeline ? momentAt(timeline, playheadFraction(timeline)) : null);
    if (from) setMoment(momentAt(timeline, (from.minute + minutes) / 1440));
  };
  return (
    <div
      ref={wrap}
      className="v33-wave-wrap"
      data-escape-local="true"
      onPointerMove={(event) => { if (event.pointerType === "mouse" && event.target instanceof Node && track.current?.contains(event.target)) setMoment(momentAt(timeline, fractionAt(event.clientX))); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") setMoment(null); }}
      onBlur={(event) => { if (!(event.relatedTarget instanceof Node && wrap.current?.contains(event.relatedTarget))) setMoment(null); }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && moment) { event.preventDefault(); event.stopPropagation(); close(true); }
        else if (event.target === toggle.current && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          step(event.key === "ArrowLeft" ? -MOMENT_STEP_MINUTES : MOMENT_STEP_MINUTES);
        }
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="live-timeline-toggle v33-wave-toggle"
        aria-label="Show full timeline"
        aria-description="Arrow keys pick a moment for What if"
        title="Expand timeline"
        aria-expanded={timelineOpen}
        onPointerDown={(event) => {
          pressed.current = false;
          if (event.pointerType === "mouse") return;
          const x = event.clientX;
          clearPress();
          press.current = setTimeout(() => { pressed.current = true; setMoment(momentAt(timeline, fractionAt(x))); }, LONG_PRESS_MS);
        }}
        onPointerUp={clearPress}
        onPointerCancel={clearPress}
        onContextMenu={(event) => { if (pressed.current) event.preventDefault(); }}
        onClick={() => { if (pressed.current) { pressed.current = false; return; } setMoment(null); onExpandTimeline(); }}
      >
        <span className="v33-wave-track" ref={track} aria-hidden="true" style={{ "--now": wave.progress } as React.CSSProperties}>
          <span className="v33-wave-past">
            <span className="v33-wave-bars">
              {pastBars.map((height, index) => (
                <i key={index} style={{ "--bar": height } as React.CSSProperties} />
              ))}
            </span>
          </span>
          <span className="v33-wave-future" />
          <span className="v33-wave-needle" />
          {moment && <span className="v33-wave-pin" style={{ "--moment": moment.fraction } as React.CSSProperties} />}
        </span>
        <span className="v33-wave-mini" aria-hidden="true">
          {miniBars.map((height, index) => <i key={index} style={{ "--bar": height } as React.CSSProperties} />)}
        </span>
        <span className="v33-wave-label">Timeline<UpGlyph /></span>
      </button>
      {moment && !timelineOpen && (
        <WhatIfTip
          moment={moment}
          onSeek={onSeekToMinute && (() => { onSeekToMinute(moment.minute); close(true); })}
          onTimeline={() => { setMoment(null); onExpandTimeline(); }}
        />
      )}
    </div>
  );
}
