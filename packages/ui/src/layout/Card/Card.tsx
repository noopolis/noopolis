import * as React from "react";

// A bordered box of rows; each child after the first is divided from the one before.
export const Card = ({ children, className }: { children: React.ReactNode; className?: string }): React.JSX.Element =>
  <div className={"ds-card" + (className ? " " + className : "")}>{children}</div>;

// A line of quiet text inside a card.
export const CardNote = ({ children }: { children: React.ReactNode }): React.JSX.Element =>
  <p className="ds-card-note">{children}</p>;
