// The run's transmission events, from the world worker's frames to any page panel (LEDGER.md): the playback dock
// publishes them when they change, and a panel that opens later asks for the newest copy.
import * as React from "react";
import type { SimEvent } from "../../simulation/live/index.ts";
import type { FrameReply } from "./live-log.ts";

export const TRANSMISSIONS_EVENT = "noopolis-live-transmissions";
const REQUEST = "noopolis-live-transmissions-request";

/** What a panel receives: every transmission event of the project's run so far, in order, each event_id once. */
export interface TransmissionsDetail { projectId: string; tick: number; events: SimEvent[] }

/** Changes only when the run writes a transmission event or starts over. */
export const transmissionsKey = (events: readonly SimEvent[] | undefined): string =>
  events ? events.length + ":" + (events.at(-1)?.event_id ?? "") : "none";

/** Publishes the frame's transmission events for the project's panels. */
export function useTransmissionBridge(projectId: string, output: FrameReply | null): void {
  const events = output?.frame.transmissions, key = transmissionsKey(events), latest = React.useRef<TransmissionsDetail | null>(null);
  latest.current = { projectId, tick: output?.frame.tick ?? 0, events: events ?? [] };
  React.useEffect(() => {
    const send = (): void => { window.dispatchEvent(new CustomEvent(TRANSMISSIONS_EVENT, { detail: latest.current })); };
    send();
    window.addEventListener(REQUEST, send);
    return () => window.removeEventListener(REQUEST, send);
  }, [projectId, key]);
}

/** The project's transmission events so far; empty before the run writes one. */
export function useTransmissions(projectId: string): SimEvent[] {
  const [events, setEvents] = React.useState<SimEvent[]>([]);
  React.useEffect(() => {
    const on = (event: Event): void => {
      const detail = (event as CustomEvent<TransmissionsDetail>).detail;
      if (detail?.projectId === projectId) setEvents(detail.events);
    };
    window.addEventListener(TRANSMISSIONS_EVENT, on);
    window.dispatchEvent(new Event(REQUEST));
    return () => window.removeEventListener(TRANSMISSIONS_EVENT, on);
  }, [projectId]);
  return events;
}
