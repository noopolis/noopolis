import * as React from "react";
import { Kicker } from "../../display/Kicker/index.ts";

export interface SectionProps {
  title: string;
  // A control on the title line, such as an Add or Edit link.
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  // The accessible name, when it differs from the title.
  label?: string;
}

// A titled block: a caption, an optional action beside it, and its content below.
export function Section({ title, action, children, className, label }: SectionProps): React.JSX.Element {
  return (
    <section className={"ds-section" + (className ? " " + className : "")} aria-label={label ?? title}>
      <header className="ds-section-head"><Kicker>{title}</Kicker>{action}</header>
      {children}
    </section>
  );
}

// Sections stacked with the panel's rhythm.
export const Stack = ({ children, className }: { children: React.ReactNode; className?: string }): React.JSX.Element =>
  <div className={"ds-stack" + (className ? " " + className : "")}>{children}</div>;
