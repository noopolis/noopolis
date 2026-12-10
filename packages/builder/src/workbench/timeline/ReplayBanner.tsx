// Shown over the world while a seek into the past plays the session's recording: the recorded time, play and pause,
// and the way back to the live run.
import * as React from "react";
import { ChipButton } from "@noopolis/ui/react";

export interface ReplayBannerProps { tick: number; time: string; playing: boolean; onTogglePlay(): void; onBackToLive(): void }

export function ReplayBanner({ tick, time, playing, onTogglePlay, onBackToLive }: ReplayBannerProps): React.JSX.Element {
  return (
    <div className="live-replay-banner" role="status" aria-label="Replay of the recorded session" data-replay-tick={tick}>
      <span className="live-replay-tag">Replay</span>
      <span className="live-replay-time">{time}</span>
      <span className="live-replay-note">Recorded, read-only</span>
      <ChipButton mono aria-label={playing ? "Pause replay" : "Play replay"} onClick={onTogglePlay}>
        <span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span>
      </ChipButton>
      <ChipButton mono tone="green" onClick={onBackToLive}>Back to live</ChipButton>
    </div>
  );
}
