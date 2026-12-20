// Publishes the run's transmission events from the world worker's frames to the page's panels
// (workbench/shared/transmissions.ts, LEDGER.md), with the run's minute, whenever either changes. A schedule edit
// goes to the worker playing, which takes it in place: the run keeps its clock and no other worker takes over.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { sessionTransmissions, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";
import { TRANSMISSIONS_EVENT, TRANSMISSIONS_REQUEST, type TransmissionsDetail } from "../shared/index.ts";
import type { FrameReply } from "./live-log.ts";

/** Changes only when the run writes a transmission event or starts over. */
export const transmissionsKey = (events: readonly SimEvent[] | undefined): string =>
  events ? events.length + ":" + (events.at(-1)?.event_id ?? "") : "none";

/** The run minute (day * 1440 + local minute) a frame shows. */
export const frameMinute = (output: FrameReply, input: SessionInput): number =>
  input.settings.startMinute + output.frame.tick * (input.minutesPerTick ?? 1 / 60);

export function useTransmissionBridge(project: Society, output: FrameReply | null, input: SessionInput | undefined, worker: React.RefObject<Worker | null>): void {
  const projectId = project.id;
  useScheduleFeed(worker, project, input);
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

/** Sends the saved schedule, placed on the playing session's clock, to its world worker whenever the schedule or that
 *  worker changes: at once, without waiting for the whole session to compile again. */
function useScheduleFeed(worker: React.RefObject<Worker | null>, project: Society, input: SessionInput | undefined): void {
  const sent = React.useRef<{ worker: Worker | null; text: string }>({ worker: null, text: "" });
  const list = React.useMemo(() => {
    if (!input) return null;
    // An item the compile refuses (before the start, a building with no one) stays out until it is fixed.
    try { return sessionTransmissions(project, { startMinute: input.settings.startMinute, minutesPerTick: input.minutesPerTick ?? 1 }, input.settings.anchors) ?? []; }
    catch { return null; }
  }, [project.liveSession, project.people, project.teams, input]);
  React.useEffect(() => {
    const target = worker.current, text = JSON.stringify(list);
    if (!list) return;
    if (!target || (sent.current.worker === target && sent.current.text === text)) return;
    sent.current = { worker: target, text };
    target.postMessage({ type: "transmissions", list });
  });
}
