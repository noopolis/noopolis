import * as React from "react";

// A line of fine print under a control or section; `error` reads as a problem.
export function Note({ children, error }: { children: React.ReactNode; error?: boolean }): React.JSX.Element {
  return <p className={error ? "ds-error" : "ds-note"}>{children}</p>;
}
