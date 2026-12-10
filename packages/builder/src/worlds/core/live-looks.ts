// The body each walker wears, following the design while the world stays mounted. A body is looks only, so
// changing an agent's body shows on the next frames instead of drawing the whole world again.
import { bodyLookResolver, type BodyLookOf, type Society } from "@noopolis/model";

type LookedSociety = Pick<Society, "id" | "people" | "bodyLooks">;

/** A look resolver that notices body edits (checked a few times a second); robots wherever none is chosen. */
export function liveBodyLooks(project: LookedSociety, now: () => number = () => performance.now()): BodyLookOf {
  let key: string | undefined, resolve: BodyLookOf | undefined, checked = -Infinity;
  const stamp = (): string => JSON.stringify(project.bodyLooks?.mix ?? []) + "|" + project.people.map((p) => p.bodyLook ?? "").join(",");
  return (id) => {
    const at = now();
    if (at - checked > 200) {
      checked = at;
      const next = stamp();
      if (next !== key) { key = next; resolve = bodyLookResolver(project); }
    }
    return resolve ? resolve(id) : "robot";
  };
}
