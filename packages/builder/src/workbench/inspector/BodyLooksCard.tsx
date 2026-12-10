// The world's body looks on its Simulation tab: the mix its population wears and a way to browse every look.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "../../ui/components.ts";
import { AppLink, BodyMixEditor, Kicker, libraryTabUrl } from "../shared/index.ts";

export function BodyLooksCard({ s }: { s: Society }): React.JSX.Element {
  return (
    <section className="sim-card body-looks-card" aria-label="Body looks">
      <div className="sim-card-head">
        <div className="sim-card-title"><Icon name="people" /><Kicker>Body looks</Kicker></div>
        <AppLink className="sim-pill-btn" href={libraryTabUrl("bodies")}>Browse looks</AppLink>
      </div>
      <BodyMixEditor project={s} />
    </section>
  );
}
