import * as React from "react";
import { tone, type Person, type Society } from "@noopolis/model";
import { Portrait } from "./Portrait.tsx";

// A small section label.
export function Kicker({ children }: { children: string }): React.JSX.Element {
  return <div className="kicker">{children}</div>;
}

// An agent's face in its first group's colour.
export function Avatar({ society, agent }: { society: Society; agent: Person }): React.JSX.Element {
  return <span className={"avatar " + tone(society, agent)}><Portrait agent={agent} /></span>;
}
