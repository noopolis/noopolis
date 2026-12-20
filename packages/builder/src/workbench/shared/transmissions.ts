// The run's transmission events on the page (LEDGER.md): the playback dock publishes them with the run's minute, and
// any panel (Interventions, the phone, Instruments) reads them here. A panel that opens later asks for the newest copy.
import * as React from "react";
import type { SimEvent } from "../../simulation/live/index.ts";

export const TRANSMISSIONS_EVENT = "noopolis-live-transmissions";
export const TRANSMISSIONS_REQUEST = "noopolis-live-transmissions-request";

/** Every transmission event of the project's run up to the tick shown (now, or the one a timeline replay shows), in
 *  order, each event_id once, and that tick's run minute. `provisional` while a session that holds more of the world
 *  (the crowd, an edit) catches up to take over: the events may still change, so no panel shows them as final. */
export interface TransmissionsDetail { projectId: string; tick: number; minute?: number; events: SimEvent[]; provisional?: boolean;
  /** The network's message records up to the same tick, only posts that quote a scheduled bulletin (id, outcome, who posted
   *  it, its text, its own tick and the one bulletin it credits, LEDGER.md), so a share's message id can be checked. Absent:
   *  none were given, and no share is verified. */
  messages?: { id: string; status: string; from?: string; text?: string; /** The tick the network accepted the post, on the simulation clock. */ tick?: number; /** The bulletin it answers, when known. */ origin?: string }[] }

const EMPTY: Omit<TransmissionsDetail, "projectId"> = { tick: 0, events: [] };

// The newest copy the dock holds, asked for at once, so a panel shows it on its first paint.
function newest(projectId: string): Omit<TransmissionsDetail, "projectId"> {
  let got = EMPTY;
  // A page rendered outside a browser (a server render) has no dock to ask.
  if (typeof window === "undefined") return got;
  const on = (event: Event): void => {
    const next = (event as CustomEvent<TransmissionsDetail>).detail;
    if (next?.projectId === projectId) got = next;
  };
  window.addEventListener(TRANSMISSIONS_EVENT, on);
  window.dispatchEvent(new Event(TRANSMISSIONS_REQUEST));
  window.removeEventListener(TRANSMISSIONS_EVENT, on);
  return got;
}

/** The project's transmission events and run minute; no events before the run writes one. */
export function useTransmissions(projectId: string): Omit<TransmissionsDetail, "projectId"> {
  const [detail, setDetail] = React.useState(() => newest(projectId));
  React.useEffect(() => {
    const on = (event: Event): void => {
      const next = (event as CustomEvent<TransmissionsDetail>).detail;
      if (next?.projectId === projectId) setDetail(next);
    };
    window.addEventListener(TRANSMISSIONS_EVENT, on);
    window.dispatchEvent(new Event(TRANSMISSIONS_REQUEST));
    return () => window.removeEventListener(TRANSMISSIONS_EVENT, on);
  }, [projectId]);
  return detail;
}
