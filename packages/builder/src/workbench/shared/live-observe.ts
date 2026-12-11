// The live dock reports each frame here. The inspector installs the real recorder when it loads,
// so the timeline never imports the inspector.
import type { Society } from "@noopolis/model";
import type { LiveFrame } from "../../simulation/live/index.ts";
import { restoreDeeds } from "./agent-lines.ts";
import { restoreInner } from "./inner-talk.ts";
import { restoreChat } from "./org-chat.ts";
import type { FrameReply } from "./live-reply.ts";

export interface LivePovInput {
  places: Record<string, unknown>;
  cohortIds?: readonly string[] | undefined;
  minutesPerTick?: number | undefined;
  settings: {
    startMinute?: number | undefined;
    roadLabels?: Record<string, string> | undefined;
    anchors?: Record<string, string> | undefined;
    unmapped?: readonly string[] | undefined;
  };
}

type Enrich = <T extends LiveFrame & { localMinute?: number | undefined }>(
  project: Society, frame: T, anchors?: Record<string, string>,
) => T;

interface LiveObserve {
  replay?(frame: FrameReply | null): void;
  resume?(project: Society, frame: FrameReply, input: LivePovInput): Promise<void>;
  enrich: Enrich;
  record: (data: FrameReply, project: Society, input: LivePovInput) => void;
}

const identity: Enrich = (_project, frame) => frame;
let installed: LiveObserve = { enrich: identity, record: () => {} };

export function installLiveObserve(next: LiveObserve): void {
  installed = next;
}

export const enrichLiveFrame: Enrich = (project, frame, anchors) => installed.enrich(project, frame, anchors);

export function recordLiveFrame(data: FrameReply, project: Society, input: LivePovInput): void {
  installed.record(data, project, input);
}


export const showProfileReplay = (frame: FrameReply | null): void => installed.replay?.(frame);

export async function resumeProfiles(project: Society, frame: FrameReply, input: LivePovInput): Promise<void> {
  const ids = project.people.map(person => person.id);
  await Promise.all([restoreDeeds(project.id, ids), restoreInner(project.id, ids), restoreChat(project.id)]);
  if (installed.resume) await installed.resume(project, frame, input);
  else installed.record(frame, project, input);
}
