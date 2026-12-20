// Publishes the run's transmission events from the world worker's frames to the page's panels
// (workbench/shared/transmissions.ts, LEDGER.md), with the run's minute, whenever either changes.
import * as React from "react";
import type { SessionInput, SimEvent } from "../../simulation/live/index.ts";
import { TRANSMISSIONS_EVENT, TRANSMISSIONS_REQUEST, type TransmissionsDetail } from "../shared/index.ts";
import type { FrameReply } from "./live-log.ts";

/** Changes only when the run writes a transmission event or starts over. */
export const transmissionsKey = (events: readonly SimEvent[] | undefined): string =>
  events ? events.length + ":" + (events.at(-1)?.event_id ?? "") : "none";

/** The run minute (day * 1440 + local minute) a frame shows. */
export const frameMinute = (output: FrameReply, input: SessionInput): number =>
  input.settings.startMinute + output.frame.tick * (input.minutesPerTick ?? 1 / 60);

export function useTransmissionBridge(projectId: string, output: FrameReply | null, input: SessionInput | undefined): void {
  const events = output?.frame.transmissions, minute = output && input ? Math.floor(frameMinute(output, input)) : undefined;
  const latest = React.useRef<TransmissionsDetail | null>(null);
  latest.current = { projectId, tick: output?.frame.tick ?? 0, ...(minute !== undefined && { minute }), events: events ?? [] };
  const key = transmissionsKey(events) + "@" + (minute ?? "");
  React.useEffect(() => {
    const send = (): void => { window.dispatchEvent(new CustomEvent(TRANSMISSIONS_EVENT, { detail: latest.current })); };
    send();
    window.addEventListener(TRANSMISSIONS_REQUEST, send);
    return () => window.removeEventListener(TRANSMISSIONS_REQUEST, send);
  }, [projectId, key]);
}
