// The card imagery of the V33 Systems panel, traced from the Design-Board's glance.jsx (the `library`, `services`,
// `weather`, `news`/`intervene`, `message` previews). Photographs are the same city shots the Build tiles use, drawn
// as CSS backgrounds (styles/v33-systems.css); the drawn parts are the board's own SVG paths.
import * as React from "react";

export type SystemsArtKind = "instruments" | "services" | "weather" | "tv" | "message";

const BARS = [12, 20, 13, 28, 34, 22, 32, 14];

function Drawn({ kind }: { kind: "instruments" | "weather" | "message" }): React.JSX.Element {
  return (
    <svg viewBox="0 0 88 60" aria-hidden="true">
      {kind === "instruments" && <>
        {BARS.map((h, i) => <rect key={i} x={7 + i * 10} y={53 - h} width="6" height={h} rx="2" className="v33-art-bar" />)}
        <path d="M7 34L19 23L31 28L48 9L62 21L80 12" className="v33-art-line" />
        <circle cx="48" cy="9" r="4" className="v33-art-dot" />
      </>}
      {kind === "weather" && <>
        <circle cx="32" cy="19" r="11" className="v33-art-sun" />
        <path d="M31 33a8 8 0 0 1 4-15a12 12 0 0 1 23 3a6 6 0 0 1 2 12Z" className="v33-art-cloud" />
        <path d="M5 51Q29 33 46 45T83 40" className="v33-art-wave" />
      </>}
      {kind === "message" && <>
        <path d="M8 9H62V28H23L13 34V28H8Z" className="v33-art-bubble-a" />
        <path d="M80 33H32V50H65L74 56V50H80Z" className="v33-art-bubble-b" />
        <path d="M15 18H52M39 41H69" className="v33-art-text" />
      </>}
    </svg>
  );
}

export function SystemsArt({ kind, off = false }: { kind: SystemsArtKind; off?: boolean }): React.JSX.Element {
  if (kind === "services") {
    return (
      <span className="v33-art v33-art-wall" aria-hidden="true">
        <i data-shot="bank" /><i data-shot="lobby" /><i data-shot="hall" />
        <svg viewBox="0 0 24 24" className="v33-art-none"><circle cx="12" cy="12" r="6" /><path d="M7.8 16.2L16.2 7.8" /></svg>
      </span>
    );
  }
  if (kind === "tv") {
    return (
      <span className="v33-art v33-art-tv" data-off={off || undefined} aria-hidden="true">
        <i data-shot="sky" /><b>CITY TV</b><u />
      </span>
    );
  }
  return <span className="v33-art" data-art={kind} aria-hidden="true"><Drawn kind={kind} /></span>;
}
