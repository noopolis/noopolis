// How the people look's authored body wears underwear (the Clothing bra and briefs): its own parts repainted by height
// in the standing frame, so nothing is modelled for it. The bra is a band round the whole chest and the briefs round
// the hips, both opaque and fully covering; skin shows between them, on the arms and the legs, the shins stockinged or
// bare (the palette's shin colour, look-person-dress.ts).

// The bra's band and the briefs' top on the torso, and where the briefs end and stockings begin on the thigh, in the
// model's standing heights (feet at 0, hips near 0.44, shoulders near 0.77).
const BRA = [0.612, 0.742] as const, BRIEFS_TOP = 0.505, BRIEFS_THIGH = 0.43, STOCKING_TOP = 0.35;
const TORSOS: ReadonlySet<string> = new Set(["woman", "man", "elder", "child"]);

export type Repaint = (paint: string, height: number) => string;

/** How a body part's paints change under underwear, or undefined for a part it leaves as it is. */
export function lingeriePaint(part: string, stockings: boolean): Repaint | undefined {
  if (TORSOS.has(part)) return (paint, y) => paint === "collar" ? "skin" : paint !== "top" ? paint
    : y < BRIEFS_TOP ? "lower" : y >= BRA[0] && y <= BRA[1] ? "top" : "skin";
  if (part === "arms") return (paint) => paint === "top" || paint === "sleeve" ? "skin" : paint;
  if (part === "legs") return (paint, y) => paint !== "lower" ? paint : y > BRIEFS_THIGH ? "lower" : stockings && y < STOCKING_TOP ? "shin" : "skin";
  if (part === "waist") return (paint) => paint === "belt" || paint === "button" ? "lower" : paint;
  return undefined;
}
