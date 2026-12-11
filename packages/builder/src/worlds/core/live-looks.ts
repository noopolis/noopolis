// The body each walker wears, following the design while the world stays mounted. A body is looks only, so
// changing an agent's body shows on the next frames instead of drawing the whole world again.
import { bodyLookResolver, type BodyLookOf, type Society } from "@noopolis/model";
import { presentations, type Presentation } from "./live-presentation.ts";

type LookedSociety = Pick<Society, "id" | "people" | "bodyLooks">;

/** The body each id wears and, for a person body, how its profile says it presents (live-presentation.ts). */
export type LiveLooks = BodyLookOf & { presents?: (id: string) => Presentation | undefined };

/** A look resolver that notices body and profile edits (checked a few times a second); robots wherever none is
 * chosen. */
export function liveBodyLooks(project: LookedSociety, now: () => number = () => performance.now()): LiveLooks {
  let key: string | undefined, resolve: BodyLookOf | undefined, shown: ReadonlyMap<string, Presentation> = new Map(), checked = -Infinity;
  const stamp = (): string => JSON.stringify(project.bodyLooks?.mix ?? []) + "|" +
    project.people.map((p) => (p.bodyLook ?? "") + ":" + p.story.length + ":" + (p.goal ?? "").length + ":" + (p.instructions ?? "").length).join(",");
  const fresh = (): void => {
    const at = now();
    if (at - checked <= 200) return;
    checked = at;
    const next = stamp();
    if (next !== key) { key = next; resolve = bodyLookResolver(project); shown = presentations(project.people); }
  };
  const looks: LiveLooks = (id) => {
    fresh();
    return resolve ? resolve(id) : "robot";
  };
  looks.presents = (id) => {
    fresh();
    return shown.get(id);
  };
  return looks;
}
