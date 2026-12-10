// The Outfit section of an agent's Tools tab, shown only while the Clothing package is installed: a paper doll of
// body slots, a preset to start from and a reset to the population's pick.
import * as React from "react";
import { clothesOf, clothesPresets, clothesSource, type Person, type Society } from "@noopolis/model";
import { Card, Equipment, LinkButton, Note, Row, Section } from "@noopolis/ui/react";
import { editAgent } from "./agent-edit.ts";
import { outfitSummary, setClothesPreset, setClothesSlot } from "./agent-clothes.ts";
import { isClothingSlot, outfitSlots } from "./holding-looks.ts";

export function AgentOutfit({ s, person }: { s: Society; person: Person }): React.JSX.Element {
  const clothes = clothesOf(s, person);
  const source = clothesSource(s, person);
  const summary = outfitSummary(s, person);
  const slots = outfitSlots(clothes);
  const wear = (slot: string, garment: string | undefined): void => {
    if (isClothingSlot(slot)) editAgent(person.id, (agent) => setClothesSlot(s, agent, slot, garment));
  };
  return (
    <Section title="Outfit" label="Outfit" action={person.clothes ? <LinkButton onClick={() => editAgent(person.id, (agent) => setClothesPreset(agent, ""))}>Reset</LinkButton> : undefined}>
      <Equipment label="Outfit" slots={slots} onPick={wear} onClear={(slot) => wear(slot, undefined)}
        summary={{ icon: "shirt", title: summary.title, note: summary.note }} />
      <Card>
        <Row label="Preset" hint="Residents start from the population's mix. Pick a preset, or set each slot by hand.">
          <select className="ds-inline" aria-label="Outfit preset" value={source.kind === "preset" ? source.preset.id : source.kind === "custom" ? "custom" : ""}
            onChange={(event) => { if (event.target.value !== "custom") editAgent(person.id, (agent) => setClothesPreset(agent, event.target.value)); }}>
            <option value="">{"Population" + (source.kind === "population" ? " (" + source.preset.name + ")" : "")}</option>
            {source.kind === "custom" && <option value="custom">Own outfit</option>}
            {clothesPresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
        </Row>
      </Card>
      <Note>With weather, a coat keeps the agent warm and an umbrella keeps it dry. It changes at home, from the wardrobe.</Note>
    </Section>
  );
}
