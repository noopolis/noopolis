import * as React from "react";
import { iconPaths, paintIcon, type IconName } from "./icons.ts";

// An outline icon drawn as SVG in the current text colour.
export function Icon({ name }: { name: IconName }): React.JSX.Element {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

// The same icon painted on a canvas, as the canvas-drawn panes show it.
export function CanvasIcon({ name }: { name: IconName }): React.JSX.Element {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    if (canvas.current) paintIcon(canvas.current);
  }, [name]);
  return <canvas ref={canvas} className="icon" data-icon={name} aria-hidden="true" />;
}
