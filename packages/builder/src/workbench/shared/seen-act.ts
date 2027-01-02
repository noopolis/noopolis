// What a caption says of an act: only what somebody who looks can see. A thought, a last look over things or an aim is
// nothing to see; who sits or stands and thinks is seen to sit or to stand. The record keeps its own words.
const UNSEEN = /^(?:think something over|see that everything\b|support\b|get through\b)/, STILL = /^(sit|stand) and think\b/;

/** The words of `act` for a caption, or undefined where it has none. */
export function seenAct(act: string): string | undefined {
  const still = STILL.exec(act)?.[1];
  return UNSEEN.test(act) ? undefined : still ? act.replace(STILL, still === "sit" ? "sitting" : "standing") : act;
}
