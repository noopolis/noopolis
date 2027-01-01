// The people of Pompeii's venues and their things, in a chunk of its own: night-street-life.ts fetches it the first time
// that city is drawn, so no other city carries them.
import { renderLook } from "../../../core/index.ts";

type Romans = typeof import("./pompeii-romans.ts");
let romans: Romans | undefined, asked = false;
/** The guests of the amphitheatre in their dressed bodies; undefined in a plain look, and until their code and files are in. */
export const seatAmphitheatre: Romans["seatAmphitheatre"] = (map, minute, camera, hides, again, canvas) => {
  if (renderLook() !== "detailed") return undefined;
  if (!romans && !asked) { asked = true; void import("./pompeii-romans.ts").then((code) => { code.dressPlayers(); romans = code; again(); }, () => { asked = false; }); }
  return romans?.seatAmphitheatre(map, minute, camera, hides, again, canvas);
};
export { venueLifePoses } from "../layout/pompeii-theatre-life.ts";
export { marketItems, wallFootItems } from "../three/pompeii-amphitheatre-market.ts";
export { drawnStands } from "../three/pompeii-stands.ts";
export { offeringItems } from "../three/pompeii-temple-offerings.ts";
