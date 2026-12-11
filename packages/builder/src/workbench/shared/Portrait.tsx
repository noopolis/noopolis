import * as React from "react";
import { initials, portraitOf, robotFacesIn, type Person, type Society } from "@noopolis/model";
import { robotFaces } from "@noopolis/ui";
import { withWorlds } from "./worlds.ts";

/** Whether faces in `society` are robots on this page. */
export const robotFacesOf = (society?: Pick<Society, "projectType"> | null): boolean => robotFacesIn(society, robotFaces);

// An agent's face: its robot portrait, or a photo tile in a simulation or with ?faces=portraits.
export function Portrait({ agent, society }: { agent: Pick<Person, "id" | "name" | "portrait">; society?: Pick<Society, "projectType"> | null }):
  React.JSX.Element {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    const target = canvas.current;
    if (target) withWorlds((worlds) => worlds.drawRobotAvatar(target));
  }, [agent.id]);
  if (robotFacesOf(society))
    return <canvas ref={canvas} className="portrait robot-portrait" data-robot={agent.id} aria-hidden="true" />;
  const tile = portraitOf(agent);
  if (tile < 0) return <span className="portrait initials" aria-hidden="true">{initials(agent.name)}</span>;
  const style: Record<string, string> = { "--px": (tile % 3) * 50 + "%", "--py": Math.floor(tile / 3) * 50 + "%" };
  return <span className="portrait photo" aria-hidden="true" style={style} />;
}
