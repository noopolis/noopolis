/** One of each per home, even if another occupant stands in a different zone. */
export const EXCLUSIVE_HOME_PROPS: ReadonlySet<string> = new Set(["kettle", "stove", "shower", "sewing table", "cello case"]);

/** Only work modeled as continuously occupying both hands. A laptop,
 * reading and a meal may include pauses without a change of activity. */
export function requiresBothHands(prop: string, action: string): boolean {
  switch (prop) {
    case "cello case": return ["tune", "practice", "play"].includes(action);
    case "sewing table": return action === "sew mask" || action === "hem";
    case "table": return action === "cut cardboard";
    case "window": return action === "applaud";
    case "sink": return action === "wash hands";
    default: return false;
  }
}
