// Between the live clock and a mind run: holds the clock when asked, passes moves to the world worker and
// tells the minds where everyone is and what time it is after each frame.
import type { Society } from "@noopolis/model";
import * as React from "react";
import { withSteeredAgents } from "../shared/index.ts";
import { boardingLines, isBodyAct, type SessionInput } from "../../simulation/live/index.ts";
import { frameTime, type FrameReply } from "./live-log.ts";

/** A rider's line, vehicle, boarding stop and walk stage, and the stop its vehicle stands at. */
export interface LiveRiding { line: string; vehicle: string; board?: string; stop?: string; stage?: string }
export interface LiveWhereabouts { id: string; place?: string; from?: string; to?: string; moving: boolean; progress?: number; riding?: LiveRiding }

/** Returns whether a mind run holds the clock. */
export function useMindBridge(worker: React.RefObject<Worker | null>, projectId: string, output: FrameReply | null, input: SessionInput | undefined): boolean {
  const [hold, setHold] = React.useState(false);
  React.useEffect(() => {
    const onHold = (event: Event): void => setHold(event instanceof CustomEvent && event.detail === true);
    const onGo = (event: Event): void => {
      if (event instanceof CustomEvent && isBodyAct(event.detail)) worker.current?.postMessage({ type: "act", acts: [event.detail] });
    };
    window.addEventListener("noopolis-mind-hold", onHold);
    window.addEventListener("noopolis-mind-go", onGo);
    return () => { window.removeEventListener("noopolis-mind-hold", onHold); window.removeEventListener("noopolis-mind-go", onGo); };
  }, [worker]);
  const transit = React.useMemo(() => (input ? boardingLines(input) : undefined), [input]);
  React.useEffect(() => {
    if (!output || !input) return;
    const stops = new Map((output.frame.vehicles ?? []).map((vehicle) => [vehicle.id, vehicle.stop]));
    const agents: LiveWhereabouts[] = output.frame.agents.map((agent) => ({
      id: agent.id, moving: agent.place === undefined && agent.to !== undefined,
      ...(agent.place !== undefined && { place: agent.place }), ...(agent.from !== undefined && { from: agent.from }),
      ...(agent.to !== undefined && { to: agent.to }), ...(agent.progress !== undefined && { progress: agent.progress }),
      ...(agent.service && agent.vehicleId && { riding: {
        line: agent.service, vehicle: agent.vehicleId, ...(agent.board && { board: agent.board }), ...(agent.stage && { stage: agent.stage }),
        ...(stops.get(agent.vehicleId) && { stop: stops.get(agent.vehicleId) as string }),
      } }),
    }));
    window.dispatchEvent(new CustomEvent("noopolis-live-frame", { detail: { projectId, tick: output.frame.tick, time: frameTime(output, input) ?? "", agents, transit } }));
  }, [output, input, projectId, transit]);
  return hold;
}

/** The society as the live world runs it, with the agents its minds steer named in the session. */
export const useSteeredProject = (project: Society): Society => React.useMemo(() => withSteeredAgents(project), [project]);
