// The V33 Civic sheet (Design-Board v33-desktop-hall.jpg): the four government models, how laws pass now, and
// the way into the constitution. The project keeps one fixed government for now, so the models show which one
// runs and the others stay unavailable; the rows open the real editors.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";
import { lawmaking } from "./civic-sheet.ts";

/** Where a hub row leads in the government editors. */
export type CivicSection = "seat" | "roles" | "rules";

interface Model { id: string; name: string; method: string; icon: IconName }

const models: readonly Model[] = [
  { id: "royal", name: "Monarchy", method: "Succession", icon: "bank" },
  { id: "doge", name: "Venetian republic", method: "Electoral college", icon: "team" },
  { id: "directvote", name: "Direct democracy", method: "Open assembly", icon: "team" },
  { id: "delegates", name: "Representative", method: "Public election", icon: "team" },
];

export function CivicHub({ project, open }: { project: Society; open(section: CivicSection): void }): React.JSX.Element {
  const now = lawmaking(project);
  return <>
    <div className="v33-tiles" role="group" aria-label="Government models">
      {models.map((model) => (
        <button key={model.id} type="button" className="v33-row" data-civic-model={model.id} aria-disabled="true"
          title={model.name + " is not available yet: this city keeps a fixed government"}>
          <i><Icon name={model.icon} /></i>
          <span><b>{model.name}</b><small>{model.method}</small></span>
          <span className="ui-sr-only">Not available yet</span>
        </button>
      ))}
    </div>
    <button type="button" className="v33-row" data-civic-nav="seat" onClick={() => open("seat")}>
      <i><Icon name="bank" /></i>
      <span><b>{now.title}</b><small>{now.sub}</small></span>
      <Icon name="right" />
    </button>
    <button type="button" className="v33-row" data-civic-nav="roles" onClick={() => open("roles")}>
      <i><Icon name="document" /></i>
      <span><b>Separate powers</b><small>Council passes · Mayor signs</small></span>
      <Icon name="right" />
    </button>
  </>;
}
