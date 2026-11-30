import * as React from "react";
import { drawRobotAvatar } from "../worlds/manifest.ts";
import { robotFaces } from "../core/index.js";
import { initials, portraitOf } from "@noopolis/model";

export function Portrait({ agent }) {
  const canvas = React.useRef(null);
  React.useLayoutEffect(() => {
    if (canvas.current) drawRobotAvatar(canvas.current);
  }, [agent.id]);
  if (robotFaces)
    return (
      <canvas ref={canvas} className="portrait robot-portrait" data-robot={agent.id} aria-hidden="true" />
    );
  const tile = portraitOf(agent);
  return tile < 0 ? (
    <span className="portrait initials" aria-hidden="true">
      {initials(agent.name)}
    </span>
  ) : (
    <span
      className="portrait photo"
      aria-hidden="true"
      style={{ "--px": (tile % 3) * 50 + "%", "--py": Math.floor(tile / 3) * 50 + "%" }}
    />
  );
}
