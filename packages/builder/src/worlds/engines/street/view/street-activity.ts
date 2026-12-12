// A read-only, screen-reader list of what the project's people drawn in the world are doing at home this frame
// ("Mara: applaud"), from the poses the painter actually drew. Neighbours the scene adds and bodies too small to pose
// are left out. It changes only when the drawn acts change. Looks only: the simulation never reads it.
import type { Society } from "@noopolis/model";

export interface StreetActivity { update(posed: ReadonlyMap<string, string>): void; dispose(): void }

export function streetActivity(pane: HTMLElement, project: Society): StreetActivity {
  const list = document.createElement("ul");
  list.className = "world-activity";
  list.setAttribute("aria-label", "What the people in view are doing");
  // Visually hidden, read by assistive technology and by checks.
  Object.assign(list.style, { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap", margin: "-1px", padding: "0", border: "0" });
  pane.append(list);
  const people = project.people;
  let shown = "";
  return {
    update(posed) {
      const rows = people.filter((p) => posed.has(p.id)).map((p) => [p, posed.get(p.id) ?? ""] as const);
      const key = rows.map(([p, act]) => p.id + ":" + act).join(" ");
      if (key === shown) return;
      shown = key;
      list.replaceChildren(...rows.map(([p, act]) => {
        const item = document.createElement("li");
        item.dataset["person"] = p.id;
        item.dataset["act"] = act;
        item.textContent = `${p.name}: ${act}`;
        return item;
      }));
      list.dataset["acts"] = key;
    },
    dispose: () => list.remove(),
  };
}
