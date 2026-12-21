import * as React from "react";
import { iconPaths, type IconName } from "./icons.ts";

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

// Legacy alias kept for call sites that used canvas-painted icons; SVG tracks currentColor live
// across dark/light switches, hover and pressed states with zero stale frames.
export function CanvasIcon({ name }: { name: IconName }): React.JSX.Element {
  return <Icon name={name} />;
}
