/** Time spent working, without a guaranteed product. Ordinary decisions
 * can occur within one such period without consuming or restarting it. */
export const OPEN_ENDED_WORK: ReadonlySet<string> = new Set([
  "read", "watch", "write", "draw", "sketch", "practice", "play", "use laptop", "sew mask", "hem",
]);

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
    case "shelf": return action.startsWith("restock ");
    case "sink": return action === "wash hands";
    default: return false;
  }
}

/** A portable supply can be held or set down. A project name, a sketch of
 * a box, or words in the description of a room do not create one. */
export function cardboardSupply(label: string): boolean {
  return /^(?:(?:a|an|the|big|large|small|empty|flat|folded|spare|corrugated|brown|old|some|piece of|sheet of) )*cardboard(?: (?:box|sheet|pieces?|scraps?))?$/iu.test(label.trim().replace(/\s+/gu, " "));
}

/** Something blank to draw on. A newspaper, a novel or a paper bag is not. */
export const DRAWING_PAPER = /\b(?:(?:drawing|sketch|colou?ring|exercise|note) ?(?:books?|pads?|paper)|(?:sheets?|pieces?|pads?|stack) of (?:\w+ )?paper|(?:plain|blank|printer|scrap|colou?red) paper)$|^paper$/iu;

/** An item label, not a desk, charger or promise of internet access. */
export const LAPTOP_LABEL = /\blaptop(?: computer)?$/iu;
