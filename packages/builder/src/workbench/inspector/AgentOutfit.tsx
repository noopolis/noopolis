// The Outfit section of an agent's Tools tab, shown only while the Clothing package is installed: a paper doll of
// body slots, a preset to start from and a reset to the population's pick.
import * as React from "react";
import {
  clothesOf, clothesPresets, clothesSource, clothingSlotNames, clothingSlots, slotGarments, type ClothingSlot, type Person, type Society,
} from "@noopolis/model";
import { iconPaths, type IconName } from "@noopolis/ui";
import { Card, Equipment, LinkButton, Note, Row, Section, type EquipmentArea, type InventoryTone } from "@noopolis/ui/react";
import { editAgent } from "./agent-edit.ts";
import { garmentNote, outfitSummary, setClothesPreset, setClothesSlot } from "./agent-clothes.ts";

const SLOT_LOOKS: Record<ClothingSlot, { area: EquipmentArea; icon: IconName; tone: InventoryTone }> = {
  head: { area: "head", icon: "hat", tone: "blue" },
  top: { area: "chest", icon: "shirt", tone: "blue" },
  legs: { area: "legs", icon: "trousers", tone: "blue" },
  feet: { area: "feet", icon: "boot", tone: "blue" },
  outerwear: { area: "left", icon: "coat", tone: "gold" },
  accessory: { area: "right", icon: "bag", tone: "green" },
};
const iconOf = (name: string, fallback: IconName): IconName => (Object.hasOwn(iconPaths, name) ? (name as IconName) : fallback);

export function AgentOutfit({ s, person }: { s: Society; person: Person }): React.JSX.Element {
  const clothes = clothesOf(s, person);
  const source = clothesSource(s, person);
  const summary = outfitSummary(s, person);
  const slots = clothingSlots.map((slot) => ({
    id: slot, label: clothingSlotNames[slot], ...SLOT_LOOKS[slot], value: clothes[slot],
    choices: slotGarments(slot).map((garment) => ({ value: garment.id, label: garment.name, icon: iconOf(garment.icon, SLOT_LOOKS[slot].icon), note: garmentNote(garment) })),
  }));
  const isSlot = (id: string): id is ClothingSlot => (clothingSlots as readonly string[]).includes(id);
  const wear = (slot: string, garment: string | undefined): void => {
    if (isSlot(slot)) editAgent(person.id, (agent) => setClothesSlot(s, agent, slot, garment));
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
