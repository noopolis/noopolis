import * as React from "react";
import { tone, type Person, type Society } from "@noopolis/model";
import { Portrait } from "./Portrait.tsx";

// An agent's face in its first group's colour.
export function Avatar({ society, agent }: { society: Society; agent: Person }): React.JSX.Element {
  return <span className={"avatar " + tone(society, agent)}><Portrait agent={agent} society={society} /></span>;
}
