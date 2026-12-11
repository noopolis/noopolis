// Shown over the world while a seek into the past plays the session's recording: the recorded time, play and pause,
// what happens next (playing joins the live run at now; an edit returns to it) and the way back to the live run.
import * as React from "react";
import { ChipButton } from "@noopolis/ui/react";

export interface ReplayBannerProps { tick: number; time: string; liveTime: string; playing: boolean; onTogglePlay(): void; onBackToLive(): void }

export function ReplayBanner({ tick, time, liveTime, playing, onTogglePlay, onBackToLive }: ReplayBannerProps): React.JSX.Element {
  const note = playing ? `Playing the recording, joins live at ${liveTime}` : `Recorded, read-only. Edits go to live at ${liveTime}`;
  return (
    <div className="live-replay-banner" role="status" aria-label="Replay of the recorded session" data-replay-tick={tick} data-playing={playing}>
      <span className="live-replay-tag">Replay</span>
      <span className="live-replay-time">{time}</span>
      <span className="live-replay-note">{note}</span>
      <ChipButton aria-label={playing ? "Pause replay" : "Play replay"} onClick={onTogglePlay}>
        <span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span>
      </ChipButton>
      <ChipButton tone="green" onClick={onBackToLive}>Back to live</ChipButton>
    </div>
  );
}
