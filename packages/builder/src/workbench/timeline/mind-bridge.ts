// Between the live clock and a mind run: holds the clock when asked, passes moves to the world worker and
// tells the minds where everyone is and what time it is after each frame.
import type { Society } from "@noopolis/model";
import * as React from "react";
import { withSteeredAgents } from "../shared/index.ts";
import type { SessionInput } from "../../simulation/live/index.ts";
import { frameTime, type FrameReply } from "./live-log.ts";

export interface LiveWhereabouts { id: string; place?: string; from?: string; to?: string; moving: boolean; progress?: number }

const isGo = (value: unknown): value is { actor: string; to: string; act_id: string } =>
  !!value && typeof value === "object" && "actor" in value && "to" in value && "act_id" in value
  && typeof value.actor === "string" && typeof value.to === "string" && typeof value.act_id === "string";

/** Returns whether a mind run holds the clock. */
export function useMindBridge(worker: React.RefObject<Worker | null>, projectId: string, output: FrameReply | null, input: SessionInput | undefined): boolean {
  const [hold, setHold] = React.useState(false);
  React.useEffect(() => {
    const onHold = (event: Event): void => setHold(event instanceof CustomEvent && event.detail === true);
    const onGo = (event: Event): void => {
      if (event instanceof CustomEvent && isGo(event.detail)) worker.current?.postMessage({ type: "act", acts: [event.detail] });
    };
    window.addEventListener("noopolis-mind-hold", onHold);
    window.addEventListener("noopolis-mind-go", onGo);
    return () => { window.removeEventListener("noopolis-mind-hold", onHold); window.removeEventListener("noopolis-mind-go", onGo); };
  }, [worker]);
  React.useEffect(() => {
    if (!output || !input) return;
    const agents: LiveWhereabouts[] = output.frame.agents.map((agent) => ({
      id: agent.id, moving: agent.place === undefined && agent.to !== undefined,
      ...(agent.place !== undefined && { place: agent.place }), ...(agent.from !== undefined && { from: agent.from }),
      ...(agent.to !== undefined && { to: agent.to }), ...(agent.progress !== undefined && { progress: agent.progress }),
    }));
    window.dispatchEvent(new CustomEvent("noopolis-live-frame", { detail: { projectId, tick: output.frame.tick, time: frameTime(output, input) ?? "", agents } }));
  }, [output, input, projectId]);
  return hold;
}

/** The society as the live world runs it, with the agents its minds steer named in the session. */
export const useSteeredProject = (project: Society): Society => React.useMemo(() => withSteeredAgents(project), [project]);
