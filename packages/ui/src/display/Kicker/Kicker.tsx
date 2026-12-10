import * as React from "react";

// A small caption over a section.
export function Kicker({ children }: { children: string }): React.JSX.Element {
  return <div className="ds-kicker">{children}</div>;
}
