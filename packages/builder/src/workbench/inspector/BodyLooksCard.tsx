// The world's body looks on its Simulation tab: the mix its population wears and a way to browse every look.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Section } from "@noopolis/ui/react";
import { AppLink, BodyMixEditor, libraryTabUrl } from "../shared/index.ts";

export function BodyLooksCard({ s }: { s: Society }): React.JSX.Element {
  return (
    <Section title="Body looks" action={<AppLink className="ds-link" href={libraryTabUrl("bodies")}>Browse looks</AppLink>}>
      <BodyMixEditor project={s} />
    </Section>
  );
}
