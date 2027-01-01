// For tests of other folders: the frame a house hands over, and how it is read.
import { guest } from "./frame.ts";
export { guest, holding } from "./frame.ts";
export { StreetPeople } from "./gate.ts";
/** What the venues hand to the picture of this frame. */
export const handedOver = (): typeof guest.now => guest.now;
export { framesOf, type HouseFrame } from "./house-frame.ts";
