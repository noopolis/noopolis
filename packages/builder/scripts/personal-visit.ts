// How much somebody wants to go and see a person they worry about. The record names the person and says how heavy the worry is.
/** `open` is how long the worry came back without a look, `since` how long ago I last was with them, `calm` how long that helps me. All in seconds. */
export function visitWant(weight: number, open: number, since: number, calm: number): number {
  return 1.6 + 1.1 * weight + weight * Math.min(.4, .15 * open / 3600) - 4.5 * Math.max(0, 1 - since / calm);
}
/** Only a heavy worry makes somebody get up from a film or the phone, and not soon after a look. */
export const getsUp = (weight: number, want: number) => weight > 2 && want > 4.5;
