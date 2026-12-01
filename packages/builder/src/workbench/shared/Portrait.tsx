import * as React from "react";
import { initials, portraitOf, type Person } from "@noopolis/model";
import { robotFaces } from "../../ui/index.ts";
import { withWorlds } from "./worlds.ts";

// An agent's face: its robot portrait, or a photo tile with ?faces=portraits.
export function Portrait({ agent }: { agent: Pick<Person, "id" | "name" | "portrait"> }): React.JSX.Element {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    const target = canvas.current;
    if (target) withWorlds((worlds) => worlds.drawRobotAvatar(target));
  }, [agent.id]);
  if (robotFaces)
    return <canvas ref={canvas} className="portrait robot-portrait" data-robot={agent.id} aria-hidden="true" />;
  const tile = portraitOf(agent);
  if (tile < 0) return <span className="portrait initials" aria-hidden="true">{initials(agent.name)}</span>;
  const style: Record<string, string> = { "--px": (tile % 3) * 50 + "%", "--py": Math.floor(tile / 3) * 50 + "%" };
  return <span className="portrait photo" aria-hidden="true" style={style} />;
}
