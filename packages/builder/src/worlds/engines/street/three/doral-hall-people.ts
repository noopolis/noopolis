// The people of the plenary hall: whoever the simulation has in the ballroom sits at the table in the Detailed look, drawn
// from the people library. Delegates without an agent of their own fill the other chairs and the row behind while the summit meets.
import type { ClothesColorId, HairColorId, SkinToneId } from "@noopolis/model";
import type { LiveLooks } from "../../../core/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { AxisView } from "../../../shared/layout/index.ts";
import type { Figure } from "../../../shared/three/index.ts";

/** Metres from the middle of the hall: x, z and the way they face in degrees; the host's chair, then to its right. */
type Chair = readonly [x: number, z: number, facing: number];
const TABLE: readonly Chair[] = [
  [1.2, -3.79, 76], [0.23, -3.81, 68], [-0.72, -3.78, 71], [-1.57, -3.69, 82], [-2.43, -3.57, 102], [-3.28, -3.4, 62],
  [-4.12, -3.16, 53], [-4.94, -2.85, 48], [-5.72, -2.45, 41], [-6.47, -1.95, 44], [-7.12, -1.28, 17], [-7.48, -0.38, 27],
  [-7.4, 0.62, -23], [-6.94, 1.45, -26], [-6.27, 2.12, -62], [-5.48, 2.59, -55], [-4.65, 2.97, -75], [-3.81, 3.31, -66],
  [-2.93, 3.5, -63], [-2.05, 3.65, -97], [-1.16, 3.75, -92], [-0.24, 3.77, -86], [0.68, 3.76, -90], [1.6, 3.69, -95],
  [2.52, 3.59, -100], [3.42, 3.36, -88], [4.31, 3.1, -112], [5.19, 2.76, -118], [6.02, 2.29, -126], [6.76, 1.68, -133],
  [7.33, 0.85, -151], [7.48, -0.18, 173], [7.14, -1.16, 129], [6.5, -1.9, 152], [5.73, -2.47, 142], [4.87, -2.88, 108],
  [4, -3.22, 111], [3.11, -3.46, 113], [2.19, -3.63, 105],
];
const BEHIND: readonly Chair[] = [
  [-2.282, -4.518, 82], [-3.236, -4.343, 78], [-4.186, -4.096, 73], [-5.13, -3.76, 68], [-6.061, -3.311, 61], [-6.966, -2.697, 51],
  [-7.794, -1.822, 35], [-8.35, -0.55, 11], [-2.026, 4.553, -83], [-1.069, 4.647, -86], [-0.111, 4.683, -90], [0.847, 4.661, -93],
  [1.804, 4.581, -97], [2.76, 4.439, -100], [3.712, 4.229, -105], [4.659, 3.94, -110], [5.597, 3.552, -116], [6.518, 3.029, -124],
  [7.396, 2.301, -136], [8.13, 1.239, -156], [8.396, -0.204, 176], [7.96, -1.566, 149], [7.168, -2.523, 132], [6.274, -3.186, 121],
  [5.347, -3.668, 114], [4.406, -4.027, 108], [3.457, -4.293, 103],
];
const HALL = "legends-ballroom";
/** The chairs behind the plates of these delegations; everybody else sits in the row behind. */
const PLATES: Readonly<Record<string, number>> = {
  "donald-trump": 0, "xi-jinping": 1, "andy-burnham": 2, "evariste-ndayishimiye": 3, "javier-milei": 4, "anthony-albanese": 5,
  "luiz-inacio-lula-da-silva": 6, "mark-carney": 7, "ursula-von-der-leyen": 8, "emmanuel-macron": 9, "friedrich-merz": 10,
  "narendra-modi": 11, "prabowo-subianto": 12, "giorgia-meloni": 13, "sanae-takaichi": 14, "claudia-sheinbaum-pardo": 15,
  "vladimir-putin": 16, "mohammed-bin-salman": 17, "lee-jae-myung": 18, "recep-tayyip-erdogan": 38,
};
/** Who sits behind each plate, whether the leader has an agent or not: the library person nearest to them, with their skin,
 *  hair and, where the scan wears no jacket, a dark top. A plate without one has an empty chair. */
const LOOKS: Readonly<Record<number, readonly [person: string, skin: SkinToneId, hair: HairColorId, top?: ClothesColorId]>> = {
  1: ["delegate-4", "light", "black"], // China
  2: ["jacket-dark", "fair", "dark brown"], // United Kingdom
  3: ["security-1", "deep", "black"], // African Union
  4: ["delegate-1", "light", "dark brown"], // Argentina
  5: ["berlin-m14", "fair", "dark brown", "charcoal"], // Australia
  6: ["berlin-w-m03", "olive", "white", "charcoal"], // Brazil
  7: ["jacket-dark", "fair", "grey"], // Canada
  8: ["short-grey", "fair", "blonde"], // European Union
  9: ["delegate-1", "fair", "brown"], // France
  10: ["elder-tie", "fair", "grey"], // Germany
  11: ["berlin-w-m03", "light brown", "white", "cream"], // India
  12: ["berlin-m14", "tan", "black", "navy"], // Indonesia
  13: ["security-4", "light", "blonde"], // Italy
  14: ["blazer-jeans", "light", "dark brown"], // Japan
  15: ["press-2", "light olive", "brown"], // Mexico
  16: ["elder-tie", "fair", "light brown"], // Russia
  17: ["security-1", "olive", "black"], // Saudi Arabia
  18: ["delegate-4", "light", "black"], // South Korea
  19: ["berlin-m14", "light", "dark brown", "charcoal"], // Armenia
  20: ["jacket-dark", "light olive", "grey"], // Azerbaijan
  21: ["elder-tie", "olive", "grey"], // Egypt
  22: ["delegate-1", "fair", "light brown"], // Finland
  23: ["berlin-m14", "fair", "dark brown", "navy"], // Ireland
  24: ["delegate-4", "light", "black"], // Kazakhstan
  25: ["security-1", "deep", "black"], // Kenya
  26: ["jacket-dark", "fair", "brown"], // Netherlands
  28: ["delegate-1", "fair", "grey"], // Norway
  29: ["press-1", "fair", "brown"], // Poland
  30: ["security-1", "olive", "black"], // Qatar
  31: ["delegate-4", "light", "black"], // Singapore
  32: ["delegate-1", "light olive", "dark brown"], // Spain
  33: ["elder-tie", "fair", "white"], // Switzerland
  34: ["security-1", "olive", "black"], // United Arab Emirates
  35: ["berlin-m14", "light olive", "dark brown", "charcoal"], // Uzbekistan
  36: ["delegate-4", "light", "black"], // Vietnam
  37: ["elder-tie", "fair", "white"], // United Nations
  38: ["jacket-dark", "light olive", "grey"], // Türkiye
};

export interface Guest { readonly id: string; readonly place?: string | undefined; readonly moving?: boolean | undefined }
export interface HallPeople { readonly agents: ReadonlySet<string>; readonly figures: readonly Figure[] }

// Build the jacket list only for the hall and only once for a given library.
type People = Parameters<NonNullable<Figure["among"]>>[0];
const jackets = new WeakMap<People, People>();
function among(people: People, formal?: boolean | string): People {
  if (typeof formal === "string") return people.filter(p => p.id === formal);
  let group = jackets.get(people);
  if (!group) {
    group = people.filter(p => p.kind.includes("b") && p.id !== "delegate-2");
    jackets.set(people, group);
  }
  return group;
}

/** Everybody who sits in the hall now, for a view from inside it; undefined from anywhere else or while nobody is there. */
export const doralHall = (spot: (view: AxisView) => readonly [number, number, number] | undefined) =>
  (view: AxisView, guests: readonly Guest[] = [], looks?: LiveLooks): HallPeople | undefined => {
    const middle = spot(view), present = middle ? guests.filter((g) => !g.moving && g.place?.split("/")[0] === HALL) : [];
    if (!middle || !present.length) return undefined;
    const taken = new Map<number, string>();
    for (const { id } of present) if (id in PLATES) taken.set(PLATES[id]!, id);
    let next = TABLE.length;
    for (const { id } of present) if (!(id in PLATES)) {
      while (taken.has(next)) next++;
      taken.set(next, id);
    }
    const unit = 1 / CITY_UNIT;
    return { agents: new Set(present.map((g) => g.id)), figures: [...TABLE, ...BEHIND].flatMap(([x, z, facing], chair): Figure[] => {
      const look = LOOKS[chair], id = taken.get(chair);
      if (chair < TABLE.length && !look) return [];
      return [{ id: id ?? "delegate." + chair, x: middle[0] + x * unit, y: middle[1] - (chair < TABLE.length ? .1 * unit : 0), z: middle[2] + z * unit,
        ahead: Math.cos(facing * Math.PI / 180), across: Math.sin(facing * Math.PI / 180), unit, act: "sit", stride: 0, room: 1, among, formal: look?.[0] ?? true,
        profile: look ? { years: 50, picks: { skin: look[1], hairColor: look[2], ...(look[3] && { top: look[3] }) }, key: "plate." + chair } : id ? looks?.profile?.(id) : undefined }];
    }) };
  };
