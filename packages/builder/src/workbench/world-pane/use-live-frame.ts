// The newest live frame note of one project, from the window event the playback dock publishes each tick.
// A component calls it only while it may watch: a viewer who is denied never mounts it, so receives no frame.
import * as React from "react";
import type { ReadingFrame } from "./instrument-readings.ts";
import { readingFrame } from "./use-instrument-readings.ts";

export const LIVE_FRAME_EVENT = "noopolis-live-frame";

export function useLiveFrame(projectId: string): ReadingFrame | null {
  const [frame, setFrame] = React.useState<ReadingFrame | null>(null);
  React.useEffect(() => {
    const on = (event: Event): void => {
      const next = readingFrame((event as CustomEvent).detail, projectId);
      if (next) setFrame(next);
    };
    window.addEventListener(LIVE_FRAME_EVENT, on);
    window.dispatchEvent(new Event("noopolis-live-frame-request"));
    return () => window.removeEventListener(LIVE_FRAME_EVENT, on);
  }, [projectId]);
  return frame;
}
