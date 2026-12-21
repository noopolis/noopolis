// A person in the people look dressed in a Clothing outfit (docs/clothing.md): each worn garment picks the shared
// part the look already draws (a coat body, a brimmed hat, a shoulder bag), and the palette recolours what the garment
// is made of. Nothing new is modelled per person, so a dressed crowd shares its parts like any other.
import { packRgb, type Palette } from "../layout/index.ts";
import type { Garment, Hat, Person } from "./look-person-traits.ts";
import { dressPeriodPerson } from "./look-person-period.ts";
import type { WornHead, WornLook, WornOuter } from "./worn-look.ts";

// A headscarf is the look's own headscarf hair under no hat.
const hats: Readonly<Record<WornHead, Hat>> = { hat: "brim", cap: "cap", hood: "beanie", headscarf: "none" };
const outers: Readonly<Record<WornOuter, Garment>> = { coat: "coat", raincoat: "coat", cloak: "coat", jacket: "jacket", robe: "coat" };
// Outerwear with a colour of its own; a coat or jacket keeps the person's accent.
const outerColors: Partial<Record<WornOuter, string>> = { raincoat: "#e2b43a", cloak: "#5b4a3c", robe: "#5b2a3e" };
// Opaque dark stockings.
const STOCKINGS = "#1d191b";
const shoeColors = { boots: "#4a3324", sandals: "#7a4f2e" } as const;
// Palette slots (look-person-traits.ts): skin, hair, lower, accent, sleeve, shin, shoes, eyes.
const SKIN = 0, LOWER = 2, ACCENT = 3, SLEEVE = 4, SHIN = 5, SHOES = 6;

/** The body garment a look wears: outerwear first, then a tunic or skirt, else a plain top. */
function bodyGarment(person: Person, look: WornLook): Garment {
  if (look.outer) return outers[look.outer];
  if (look.top === "bra" || look.legs === "briefs") return "fitted";
  // A top the profile names (a hoodie, a tee) stays over a plain outfit's.
  if (person.ownCut && look.top !== "tunic") return person.garment;
  if (look.top === "tunic") return "dress";
  if (look.legs === "skirt") return "skirt";
  if (look.top === "sweater" || look.top === "shirt") return "fitted";
  return person.garment;
}

/** `person` in the garments of `look`; slots the look leaves empty keep the person's own. Indoors (`settled`) the coat or
 * jacket, a hat and any bag are put by, on the chair when seated (`putBy` draws them there): the body wears the top beneath. */
export function dressPerson(person: Person, look: WornLook): Person {
  if (look.period) person = dressPeriodPerson(person, look.period);
  const worn = bodyGarment(person, look), coat = worn === "coat" || worn === "jacket", palette: number[] = [...person.palette];
  const garment = look.settled && coat ? (person.ownCut && person.garment !== "coat" && person.garment !== "jacket" ? person.garment : "fitted") : worn;
  const set = (slot: number, hex: string): void => { palette[slot] = packRgb(hex); };
  const outer = look.outer && outerColors[look.outer];
  if (outer) set(ACCENT, outer);
  if (garment === "coat" || garment === "jacket") palette[SLEEVE] = palette[ACCENT]!;
  else if (look.top === "sweater" || look.top === "tunic" || garment !== worn) palette[SLEEVE] = packRgb(person.shirt);
  if (look.legs === "shorts" || garment === "dress" || garment === "skirt") palette[SHIN] = palette[SKIN]!;
  else if (look.legs === "trousers") palette[SHIN] = palette[LOWER]!;
  if (look.feet === "boots" || look.feet === "sandals") set(SHOES, shoeColors[look.feet]);
  // Underwear: the bra in the top's colour and the briefs in the lower colour, bare arms, the shins bare or stockinged.
  const underwear = look.top === "bra" || look.legs === "briefs", stockings = look.feet === "stockings", outfit = look.outfit;
  if (underwear) {
    if (garment !== "coat") palette[SLEEVE] = palette[SKIN]!;
    palette[SHIN] = stockings ? packRgb(STOCKINGS) : palette[SKIN]!;
    // A window figure's own set: the far models read the top from the instance paint and the briefs from the lower slot.
    if (outfit) { set(LOWER, outfit.set); set(SHOES, outfit.shoes); }
  }
  const headscarf = look.head === "headscarf";
  const dressed: Person = {
    ...person, garment, palette: palette as Palette,
    ...(underwear && { lingerie: { stockings, ...(outfit && { outfit }) }, bag: "none" as const, scarf: false, cane: false, hat: "none" as const }),
    ...(underwear && outfit && { shirt: outfit.set }),
    ...(look.head && { hat: hats[look.head], ...(headscarf && { hair: "headscarf" as const }) }),
    ...(look.carry === "bag" && { bag: "shoulder" as const }), ...(look.carry === "basket" && { bag: "tote" as const }),
    ...(look.carry === "scarf" && { scarf: true }), ...(look.carry === "apron" && { apron: true }), ...(look.tray && { tray: look.tray }),
  };
  if (look.settled === "bed") {
    set(SHOES, "#ded6c9");
    return { ...dressed, glasses: "none", hat: "none", bag: "none", cane: false, apron: false, scarf: false };
  }
  // A brimmed hat or a flat cap comes off indoors with the coat; a cap, beanie or headscarf stays on.
  const hat = !!look.settled && (dressed.hat === "brim" || dressed.hat === "flatcap");
  if (!look.settled || (!coat && !hat && dressed.bag === "none")) return dressed;
  return { ...dressed, bag: "none", ...(hat && { hat: "none" as const }),
    ...(look.settled === "chair" && { putBy: { coat, bag: dressed.bag, ...(hat && { hat: dressed.hat }) } }) };
}
