// An agent's outfit as the Tools tab edits it: a slot set by hand turns the outfit into the agent's own, a preset
// replaces it, and resetting goes back to the population's pick.
import {
  clothesOf, clothesPreset, clothesSource, wornGarments, type ClothingSlot, type Garment, type Person, type Society,
} from "@noopolis/model";

/** Puts `garment` in `slot`, or clears the slot when `garment` is undefined. The outfit becomes the agent's own. */
export function setClothesSlot(project: Society, person: Person, slot: ClothingSlot, garment: string | undefined): void {
  const worn = { ...clothesOf(project, person) };
  if (garment) worn[slot] = garment;
  else delete worn[slot];
  person.clothes = { worn };
}

/** Dresses the agent in a preset; an empty id goes back to the population's pick. */
export function setClothesPreset(person: Person, preset: string): void {
  if (!preset) delete person.clothes;
  else if (!clothesPreset(preset)) throw Error("Choose an outfit preset.");
  else person.clothes = { preset };
}

/** One garment in a slot's menu: "+8 warm, rain 1". */
export function garmentNote(garment: Garment): string {
  return [...(garment.warmth ? ["+" + garment.warmth + " warm"] : []), ...(garment.rain ? ["rain " + garment.rain] : [])].join(", ");
}

/** The strip under the doll: where the outfit comes from, and its warmth and rain protection added up. */
export function outfitSummary(project: Society, person: Person): { title: string; note: string } {
  const source = clothesSource(project, person);
  const worn = wornGarments(clothesOf(project, person));
  const warmth = worn.reduce((sum, garment) => sum + garment.warmth, 0);
  const rain = worn.reduce((sum, garment) => sum + garment.rain, 0);
  const title = source.kind === "custom" ? "Own outfit" : source.preset.name;
  const from = source.kind === "population" ? "From the population. " : "";
  return { title, note: from + "Warmth +" + warmth + ", keeps off " + (rain ? Math.min(rain, 3) + " rain band" + (Math.min(rain, 3) > 1 ? "s" : "") : "no rain") };
}
