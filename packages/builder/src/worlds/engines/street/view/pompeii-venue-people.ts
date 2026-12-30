// The people of Pompeii's venues and their things, in a chunk of its own: night-street-life.ts fetches it the first time
// that city is drawn, so no other city carries them.
import { guest } from "../../../shared/three/index.ts";
import { isPlayer, plays } from "../three/stage-actors.ts";

guest.plays = (f) => { if (isPlayer(f.id)) plays(f, performance.now() / 1000); };
export { seatAmphitheatre } from "./amphitheatre-romans.ts";
export { venueLifePoses } from "../layout/pompeii-theatre-life.ts";
export { marketItems, wallFootItems } from "../three/pompeii-amphitheatre-market.ts";
export { drawnStands } from "../three/pompeii-stands.ts";
export { offeringItems } from "../three/pompeii-temple-offerings.ts";
