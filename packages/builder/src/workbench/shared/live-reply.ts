// One observed tick, as the world worker posts it. Shared so the dock and the agent stream
// agree on the shape without either feature importing the other.
import type { ContinuationEdit, LiveFrame, SimEvent } from "../../simulation/live/index.ts";

export interface WorkerMessage { from: string; text: string; status: string; reason?: string }
export interface ActResult { act_id?: string; accepted?: boolean; status?: string; reason?: string; code?: string }

export interface FrameReply {
  type: "frame";
  /** The recorded step before, on the frame a saved run is opened with. */
  before?: LiveFrame;
  continuation?: ContinuationEdit[];
  frame: LiveFrame & { localMinute?: number };
  simTime: number;
  localMinute: number | undefined;
  events: SimEvent[];
  messages: WorkerMessage[];
  actResults: ActResult[];
  done: boolean;
  warnings: string[];
  supportsCoarseSeek?: boolean;
  sought?: boolean;
}
