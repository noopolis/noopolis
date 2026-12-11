// The Outfit section of an agent's Look tab: a paper doll of body slots, a preset to start from and a reset to the
// population's pick. Dressing someone in a world without clothes turns the Clothing package on first.
import * as React from "react";
import { clothesOf, clothesPresets, clothesSource, clothingInstalled, type Person, type Society } from "@noopolis/model";
import { Card, Equipment, LinkButton, Note, Row, Section } from "@noopolis/ui/react";
import { installWorldPackage } from "../../simulation/world/index.ts";
import { editProject } from "../shared/index.ts";
import { outfitSummary, setClothesPreset, setClothesSlot } from "./agent-clothes.ts";
import { isClothingSlot, outfitSlots } from "./holding-looks.ts";

// Changes the agent's outfit, turning clothing on for the world when it is off.
function dress(id: string, change: (agent: Person, draft: Society) => void): void {
  editProject((draft) => {
    const agent = draft.people.find((p) => p.id === id);
    if (!agent) throw Error("This agent is no longer in the project.");
    const first = !clothingInstalled(draft);
    if (first) installWorldPackage(draft, "clothing");
    change(agent, draft);
    return first ? "Clothing is on for " + draft.name + ": everyone dresses for the weather." : undefined;
  });
}

export function AgentOutfit({ s, person }: { s: Society; person: Person }): React.JSX.Element {
  const clothes = clothesOf(s, person);
  const source = clothesSource(s, person);
  const summary = outfitSummary(s, person);
  const slots = outfitSlots(clothes);
  const wear = (slot: string, garment: string | undefined): void => {
    if (isClothingSlot(slot)) dress(person.id, (agent, draft) => setClothesSlot(draft, agent, slot, garment));
  };
  return (
    <Section title="Outfit" label="Outfit" action={person.clothes ? <LinkButton onClick={() => dress(person.id, (agent) => setClothesPreset(agent, ""))}>Reset</LinkButton> : undefined}>
      <Equipment label="Outfit" slots={slots} onPick={wear} onClear={(slot) => wear(slot, undefined)}
        summary={{ icon: "shirt", title: summary.title, note: summary.note }} />
      <Card>
        <Row stack label="Preset" hint="Residents start from the population's mix. Pick a preset, or set each slot by hand.">
          <select className="ds-inline" aria-label="Outfit preset" value={source.kind === "preset" ? source.preset.id : source.kind === "custom" ? "custom" : ""}
            onChange={(event) => { if (event.target.value !== "custom") dress(person.id, (agent) => setClothesPreset(agent, event.target.value)); }}>
            <option value="">{"Population" + (source.kind === "population" ? " (" + source.preset.name + ")" : "")}</option>
            {source.kind === "custom" && <option value="custom">Own outfit</option>}
            {clothesPresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
        </Row>
      </Card>
      <Note>{clothingInstalled(s)
        ? "With weather, a coat keeps them warm and an umbrella keeps them dry. They change at home, from the wardrobe."
        : "Pick a coat, scarf, boots or a whole outfit. The first pick turns clothing on for the world, so everyone dresses for the weather."}</Note>
    </Section>
  );
}
