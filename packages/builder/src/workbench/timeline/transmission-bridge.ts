// Publishes the run's transmission events from the world worker's frames to the page's panels
// (workbench/shared/transmissions.ts, LEDGER.md), with the run's minute, whenever either changes. While the timeline
// replays the past, only the events up to the tick it shows (none at all before the first); while a fuller session
// catches up, marked provisional. A schedule edit goes to the worker playing, which takes it in place: the run keeps
// its clock and no other worker takes over.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { sessionTransmissions, type NetworkPost, type SessionInput, type SimEvent } from "../../simulation/live/index.ts";
import { TRANSMISSIONS_EVENT, TRANSMISSIONS_REQUEST, type TransmissionsDetail } from "../shared/index.ts";
import type { FrameReply } from "./live-log.ts";

/** Changes only when the run writes a transmission event or starts over. */
export const transmissionsKey = (events: readonly SimEvent[] | undefined): string =>
  events ? events.length + ":" + (events.at(-1)?.event_id ?? "") : "none";

/** What the panels see: the live tick (`at` unset) or a replayed one, and whether a fuller session is catching up. */
export interface BridgeView { at?: number | undefined; provisional: boolean }

/** The detail the panels get: the events up to the tick shown (none before the first, whatever the live run holds),
 *  that tick's run minute (day * 1440 + local minute) and the provisional mark. */
export function bridgeDetail(projectId: string, frame: { tick: number; transmissions?: SimEvent[]; transmissionMessages?: NetworkPost[] } | undefined,
  clock: { startMinute: number; minutesPerTick: number } | undefined, { at, provisional }: BridgeView): TransmissionsDetail {
  const all = frame?.transmissions ?? [], tick = at ?? frame?.tick ?? 0;
  const events = at === undefined ? all : all.filter((e) => (e.payload.tick ?? 0) <= at);
  const posts = frame?.transmissionMessages ?? [], messages = at === undefined ? posts : posts.filter((p) => p.tick <= at);
  const minute = frame && clock ? Math.floor(clock.startMinute + tick * clock.minutesPerTick) : undefined;
  return { projectId, tick, ...(minute !== undefined && { minute }), events, messages, ...(provisional && { provisional }) };
}

/** When the panels must hear again: the events, the minute, the provisional mark or the posts changed, or the replayed
 *  tick did. A replay can show another tick of the live minute with the same events, and leaving it must say so too.
 *  Live play is not keyed by tick: it would wake every panel each tick, and one that needs the live tick asks for it. */
export const bridgeKey = (detail: TransmissionsDetail, view: BridgeView): string =>
  transmissionsKey(detail.events) + "@" + (detail.minute ?? "") + (view.at === undefined ? "" : "#" + view.at)
  + (detail.provisional ? "~" : "") + ":" + detail.messages?.length;

export function useTransmissionBridge(project: Society, output: FrameReply | null, input: SessionInput | undefined, worker: React.RefObject<Worker | null>,
  view: BridgeView = { provisional: false }): void {
  const projectId = project.id;
  useScheduleFeed(worker, project, input);
  const latest = React.useRef<TransmissionsDetail | null>(null), detail = bridgeDetail(projectId, output?.frame, input && { startMinute: input.settings.startMinute, minutesPerTick: input.minutesPerTick ?? 1 / 60 }, view);
  latest.current = detail;
  const key = bridgeKey(detail, view);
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
