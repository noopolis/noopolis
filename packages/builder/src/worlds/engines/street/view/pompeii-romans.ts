// The dressed bodies of Pompeii's shows, for the Detailed look alone: the guests of the amphitheatre and the players of the
// theatre. pompeii-venue-people.ts fetches them, so the plain looks never load the code of the Romans.
import { guest } from "../../../shared/three/index.ts";
import { isPlayer, plays } from "../three/stage-actors.ts";

/** From now on the players of the theatre wear their costume and mask. */
export const dressPlayers = (): void => { guest.plays = (f) => { if (isPlayer(f.id)) plays(f, performance.now() / 1000); }; };
export { seatAmphitheatre } from "./amphitheatre-romans.ts";
