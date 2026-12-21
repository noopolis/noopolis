// Where the observer stands inside people's heads: whose heads are open (one, or two side by side) and which inner part
// is drilled into. Every move is one step, so Back always steps out one level: from a part to the head, from the head
// to the world.
export interface InsideView {
  /** The people whose heads are open, the first being the one entered. */
  heads: string[];
  /** The inner part drilled into, by person and part id. */
  part?: { agent: string; part: string } | undefined;
}

export interface InsideUi { inside?: InsideView | null | undefined; selected?: string | null | undefined; inspectorOpen?: boolean | undefined }

/** One move, as a data-action "inside" id: `enter:<person>`, `pair:<person>`, `unpair:<person>`, `part:<person>/<part>`,
 * `head:<person>`, `back` or `world`. */
export function moveInside(ui: InsideUi, move: string): void {
  const [verb = "", target = ""] = move.split(/:(.*)/s);
  const now = ui.inside;
  if (verb === "enter" && target) {
    Object.assign(ui, { inside: { heads: [target] }, selected: target, inspectorOpen: true });
  } else if (!now) {
    return;
  } else if (verb === "back") {
    ui.inside = now.part ? { heads: now.heads } : null;
  } else if (verb === "world") {
    ui.inside = null;
  } else if (verb === "pair" && target && !now.heads.includes(target)) {
    ui.inside = { heads: [now.heads[0] ?? target, target].filter((id, index, all) => all.indexOf(id) === index) };
  } else if (verb === "unpair" && now.heads.length > 1) {
    const heads = now.heads.filter((id) => id !== target);
    ui.inside = { heads };
    ui.selected = heads[0];
  } else if (verb === "head" && target) {
    ui.inside = { heads: now.heads.includes(target) ? now.heads : [target] };
  } else if (verb === "part") {
    const [agent = "", part = ""] = target.split("/");
    if (agent && part) ui.inside = { heads: now.heads.includes(agent) ? now.heads : [agent], part: { agent, part } };
  }
}

/** The trail the breadcrumbs show, each step with the move that goes back to it: World, the heads, the part. */
export function insideTrail(view: InsideView, name: (id: string) => string, partName: (agent: string, part: string) => string): { label: string; move?: string }[] {
  const heads = { label: view.heads.map(name).join(" & "), ...(view.part && { move: "head:" + view.part.agent }) };
  return [{ label: "World", move: "world" }, heads, ...(view.part ? [{ label: partName(view.part.agent, view.part.part) }] : [])];
}
