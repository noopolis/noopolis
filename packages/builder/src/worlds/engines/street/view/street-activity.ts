// A read-only, screen-reader list of what the project's people drawn in the world are doing at home this frame
// ("Mara: applaud"), from the poses the painter actually drew, with each body's height on screen (`data-pixels`) and
// place in the scene (`data-at`, x,y,z) and facing (`data-facing`, x,z) for checks that frame and measure them. Neighbours the scene adds and bodies
// too small to pose are left out. Looks only: the simulation never reads it.
import type { Society } from "@noopolis/model";
import type { PosedBody } from "../../../shared/view/index.ts";

export interface StreetActivity { update(posed: ReadonlyMap<string, PosedBody>): void; dispose(): void }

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
      const rows = people.flatMap((p) => { const body = posed.get(p.id); return body ? [[p, body] as const] : []; });
      const place = (body: PosedBody): string => body.at.slice(0, 3).map((n) => n.toFixed(2)).join(",");
      const key = rows.map(([p, body]) => `${p.id}:${body.act}:${Math.round(body.pixels)}:${place(body)}`).join(" ");
      if (key === shown) return;
      shown = key;
      list.replaceChildren(...rows.map(([p, body]) => {
        const item = document.createElement("li");
        item.dataset["person"] = p.id;
        item.dataset["act"] = body.act;
        item.dataset["pixels"] = String(Math.round(body.pixels));
        item.dataset["at"] = place(body);
        item.dataset["facing"] = body.facing.slice(0, 2).map((n) => n.toFixed(3)).join(",");
        item.textContent = `${p.name}: ${body.act}`;
        return item;
      }));
      list.dataset["acts"] = rows.map(([p, body]) => p.id + ":" + body.act).join(" ");
    },
    dispose: () => list.remove(),
  };
}
