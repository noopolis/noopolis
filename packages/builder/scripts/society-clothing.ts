// Clothing in a mind run (docs/clothing.md): what an agent wears shows in its wake with how the weather feels in it,
// and every change of clothes goes through a place's wear or take off action, the wardrobe every home carries while
// the Clothing package is installed. A body with a model picks those actions itself; a body without one follows the
// seeded dress rule over the same actions, so no place has its own code path.
import {
  dressChange, dressJitter, feltText, feltWeather, garmentById, takeOffGarment, wearGarment, wornText,
  type Clothes, type DressRules, type PlaceSetup, type WakeInput, type WeatherNow,
} from "@noopolis/model";

/** What a wear or take off action does. */
export interface Dress { wears?: string | undefined; takesOff?: string | undefined }

/** `clothes` after a wear or take off action, and what the agent is told. Unchanged clothes keep their identity. */
export function dressAgent(clothes: Clothes, dress: Dress): { clothes: Clothes; text: string } {
  if (dress.wears) {
    const garment = garmentById(dress.wears);
    if (!garment) return { clothes, text: "There is no " + dress.wears + " to wear here." };
    if (clothes[garment.slot] === garment.id) return { clothes, text: "You already wear the " + garment.id + "." };
    return { clothes: wearGarment(clothes, garment.id), text: "You put on the " + garment.id + "." };
  }
  const id = dress.takesOff ?? "";
  const next = takeOffGarment(clothes, id);
  return next === clothes ? { clothes, text: "You are not wearing " + (id || "that") + "." } : { clothes: next, text: "You take off the " + id + "." };
}

/** The wake's clothing values: what the agent wears and, outdoors in weather, how it feels in it. */
export function clothingWake(clothes: Clothes, weather: WeatherNow | undefined, outdoors: boolean): Pick<WakeInput, "wearing" | "feel"> {
  const wearing = wornText(clothes);
  return { wearing: wearing || "nothing over your underclothes", ...(weather && outdoors && { feel: feltText(feltWeather(clothes, weather)) }) };
}

/** The action a body without a model takes to dress for the weather where it stands, or none. Seeded bodies shift
 * the coat threshold by their own draw; fixed ones keep it. */
export function mechanicalDress(place: PlaceSetup | undefined, clothes: Clothes, weather: WeatherNow | undefined, rules: DressRules,
  body: { seed: string; id: string; rules: "deterministic" | "stochastic" }): { dress: Dress; thing: string; name: string } | undefined {
  if (!place || !weather) return undefined;
  const actions = place.things.flatMap((thing) => thing.actions.filter((action) => action.who === "anyone" && !action.needs.length && (action.wears || action.takesOff))
    .map((action) => ({ thing: thing.label, action })));
  const offered = actions.flatMap(({ action }) => (action.wears ? [action.wears] : []));
  const change = dressChange(clothes, weather, rules, offered, body.rules === "stochastic" ? dressJitter(body.seed, body.id) : 0);
  if (!change) return undefined;
  const found = actions.find(({ action }) => ("wear" in change ? action.wears === change.wear : action.takesOff === change.takeOff));
  return found && { dress: { wears: found.action.wears, takesOff: found.action.takesOff }, thing: found.thing, name: found.action.name };
}
