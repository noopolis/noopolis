// A place's What if (Design-Board v33 shop, draftaaa): the comparisons the design offers for a shop, each set up as a
// draft of two arms. Running two arms side by side needs branched runs, which the app does not have yet, so a draft
// says so and offers what is real today: the recorded entries. No result is shown that no run produced.
import * as React from "react";
import type { Team } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Icon, PanelBody } from "@noopolis/ui/react";

interface Comparison { id: string; title: string; counts: string; icon: IconName; a: string; b: string; what: string }

export const SHOP_COMPARISONS: readonly Comparison[] = [
  { id: "lighting", title: "Window lighting", counts: "Count entries", icon: "sun", a: "Usual light", b: "Brighter light",
    what: "entries at the door with a brighter window light" },
  { id: "stops", title: "Stops outside", counts: "Count stops", icon: "clock", a: "Usual front", b: "Changed front",
    what: "people who stop outside the window" },
  { id: "display", title: "Window display", counts: "Count entries", icon: "layers", a: "Usual display", b: "New display",
    what: "entries at the door with a new window display" },
];

export function PlaceWhatIfView({ team, showVisits }: { team: Team; showVisits(): void }): React.JSX.Element {
  const [picked, setPicked] = React.useState(SHOP_COMPARISONS[0]?.id ?? "");
  const draft = SHOP_COMPARISONS.find((c) => c.id === picked);
  return (
    <PanelBody label={team.name + " what if"}>
      <small className="v33-visits-label">What if · Set up a comparison</small>
      <div className="v33-whatif-picks" role="group" aria-label="Comparisons">
        {SHOP_COMPARISONS.map((c) => (
          <button key={c.id} type="button" className="v33-row" aria-pressed={c.id === picked} data-v33-whatif={c.id} onClick={() => setPicked(c.id)}>
            <i><Icon name={c.icon} /></i>
            <span><b>{c.title}</b></span>
            <small className="v33-row-hint">{c.counts}</small>
          </button>
        ))}
      </div>
      {draft && (
        <section className="v33-whatif-draft" aria-label={draft.title + " draft"} data-v33-whatif-draft={draft.id}>
          <div className="v33-whatif-arms">
            <figure data-arm="a"><span className="v33-whatif-art" /><figcaption><em>A</em>{draft.a}</figcaption></figure>
            <figure data-arm="b"><span className="v33-whatif-art" /><figcaption><em>B</em>{draft.b}</figcaption></figure>
          </div>
          <p className="v33-whatif-copy">Draft only. Both arms would keep the same people, plans, memories and seed, and count {draft.what}.</p>
          <p className="v33-flow-note" role="status" id={"whatif-" + draft.id + "-status"}><Icon name="alert" />
            Running two arms needs branched runs, which are not available yet. No results are shown.</p>
          <button type="button" className="v33-row" data-v33-place-nav="visits" onClick={showVisits}>
            <i><Icon name="clock" /></i>
            <span><b>Recorded entries</b><small>What the run you played recorded</small></span>
            <Icon name="right" />
          </button>
        </section>
      )}
    </PanelBody>
  );
}
