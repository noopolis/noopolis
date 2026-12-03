import type { Person, Society } from "@noopolis/model";
import { drawIcons } from "../../../ui/index.ts";
import type { Bounds4 } from "../layout/indoor-walk.ts";
import type { Point, SceneCamera } from "../layout/scene-camera.ts";
import { iconNode } from "./icon-node.ts";
import { placeLabel, type Occupied } from "./scene-labels.ts";

export const citySymbols: Readonly<Record<string, string>> = { house: "home", school: "book", office: "org", park: "park" };

// What the labels read of the view state.
export interface CityLabelUi { selected?: string | null | undefined; buildingRoom?: string | null | undefined; cityPlan?: boolean | undefined; zoom: number }
// A name set into the mesh: the button follows it when the signs are used.
interface Sign { at: Point }
// A building or place the labels name.
export interface LabelPlace { id: string; name: string; kind: string; anchor: Point; parkSign?: Sign | undefined; roofSign?: Sign | undefined }
export interface LabelDistrict { id: string; name: string; bounds: Bounds4 }
export interface LabelCity {
  places: ReadonlyMap<string, LabelPlace>;
  districts: ReadonlyMap<string, LabelDistrict>;
  footprints?: ReadonlyMap<string, unknown> | undefined;
}
// The opened building: its seats and beds, and the room names of its floor.
export interface LabelInside {
  id: string;
  index: number;
  seats: { p: Person; at: Point; station?: string | undefined }[];
  beds?: { id: string; at: Point }[] | undefined;
  labels: { id?: string | undefined; at: Point; shortLabel?: string | undefined; name: string; key: string }[];
}
// A live agent's pose, as far as the labels read it.
export interface LabelPose { posture?: string | undefined; inside?: { id: string; floor: number } | undefined; at?: Point | undefined; scale?: number | undefined }
export type AgentPoseOf = (id: string) => LabelPose | null | undefined;
export type PositionLabels = (camera: SceneCamera, w: number, h: number, inside: LabelInside | null | undefined,
  away?: ReadonlySet<string> | null, reserved?: readonly Occupied[] | null) => Occupied[];

interface Label {
  id: string | undefined;
  at: Point;
  style: string;
  title: string;
  fill: (el: HTMLElement) => void;
  type: string;
  priority: number;
  station?: string | null | undefined;
  roomKey?: string | undefined;
  el: HTMLElement;
  bedOnly?: boolean | undefined;
  place?: LabelPlace;
  sign?: Sign | undefined;
}

function text(tag: "b" | "span", value: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

export function cityLabels(layer: HTMLElement, s: Society, u: CityLabelUi, city: LabelCity, whole: boolean,
  sectionPlaces: readonly LabelPlace[], agentPose?: AgentPoseOf): PositionLabels {
  const people = new Map(s.people.map(p => [p.id, p]));
  const places = [...city.places.values()],
    symbols = citySymbols;
  let labels: Label[] = [],
    mode = "";
  function setLabels(nextMode: string, inside: LabelInside | null | undefined): void {
    mode = nextMode;
    labels = [];
    const add = (id: string | undefined, at: Point, style: string, title: string, fill: (el: HTMLElement) => void, type: string,
      priority = 0, station?: string | null, roomKey?: string): Label => {
      const label: Label = { id, at, style, title, fill, type, priority, station, roomKey, el: document.createElement(id ? "button" : "span") };
      labels.push(label);
      return label;
    };
    if (inside) {
      const seated = new Set(inside.seats.map(seat => seat.p.id));
      const upperBeds = (inside.beds || []).filter(bed => !seated.has(bed.id)).flatMap(bed => {
        const p = people.get(bed.id);
        return p ? [{ p, at: bed.at, station: undefined, bedOnly: true }] : [];
      });
      for (const seat of [...inside.seats.map(entry => ({ ...entry, bedOnly: undefined })), ...upperBeds]) {
        const label = add(
          seat.p.id,
          seat.at,
          "city-resident" + (seat.p.id === u.selected ? " chosen" : ""),
          "Inspect " + seat.p.name,
          el => el.append(text("b", seat.p.name)),
          "person",
          seat.p.id === u.selected ? 5 : 3,
          seat.station,
        );
        label.bedOnly = seat.bedOnly;
      }
      for (const r of inside.labels)
        add(r.id, r.at, r.shortLabel ? "city-room short-delegation" : "city-room", "Open " + r.name,
          el => { el.textContent = r.shortLabel || r.name; }, "room", r.id && !u.buildingRoom ? 4 : 1, null, r.key);
    }
    {
      if (!inside && whole && city.districts.size > 1)
        for (const d of city.districts.values()) {
          if (d.id === s.id || city.footprints?.has(d.id)) continue;
          const [l, r, b, t] = d.bounds;
          add(
            d.id,
            [(l + r) / 2, 3.3, (b + t) / 2],
            "city-district",
            "Explore " + d.name,
            el => el.append(document.createElement("i"), d.name),
            "district",
            mode === "districts" ? 5 : 1,
          );
        }
      const sites = whole ? places : sectionPlaces;
      for (const p of sites) {
        if (p.id === inside?.id) continue;
        const sign = p.parkSign || p.roofSign;
        const style = "city-building " + p.kind + (sign ? " city-world-label" : ""),
          priority = inside ? 0 : p.kind === "house" ? 2 : 3;
        const label = add(
          p.id,
          p.anchor,
          style,
          "Open " + p.name,
          el => el.append(iconNode(String(symbols[p.kind])), text("span", p.name)),
          p.kind,
          priority,
        );
        label.place = p;
        label.sign = sign;
      }
    }
    for (const n of labels) {
      const el = n.el;
      if (n.id) {
        el.className = n.style;
        el.setAttribute("type", "button");
        el.dataset["orbitId"] = n.id;
        el.dataset["placeKind"] = n.type;
        el.setAttribute("aria-label", n.title);
        if (n.roomKey) el.dataset["roomKey"] = n.roomKey;
        if (n.station) {
          el.setAttribute("aria-description", n.station);
          el.title = n.station;
        } else if (n.place) el.title = n.place.name;
      } else el.className = n.style;
      n.fill(el);
    }
    layer.replaceChildren(...labels.map(n => n.el));
    drawIcons(layer);
  }
  function positionLabels(camera: SceneCamera, w: number, h: number, inside: LabelInside | null | undefined,
    away?: ReadonlySet<string> | null, reserved?: readonly Occupied[] | null): Occupied[] {
    const useSigns = !u.cityPlan;
    layer.classList.toggle("physical-place-names", useSigns);
    const nextMode = inside
      ? "inside:" + inside.id + "/" + inside.index + "/" + u.selected + "/" + (u.buildingRoom || "")
      : whole && city.districts.size > 1 && u.zoom < 1.32
        ? "districts"
        : "places";
    if (mode !== nextMode) setLabels(nextMode, inside);
    const accepted: Occupied[] = [...(reserved || [])], focusOnly: Occupied[] = [];
    const at = labels.map(n => {
      const pose = n.type === "person" ? agentPose?.(n.id ?? "") : undefined;
      const onFloor = pose && inside && pose.inside?.id === inside.id && pose.inside.floor === inside.index && pose.at
        ? pose.at : undefined;
      const relocated = onFloor && (pose?.posture === "sleeping" || (n.id !== undefined && away?.has(n.id)))
        ? onFloor : undefined;
      const [px = 0, py = 0, pz = 0] = relocated ?? [];
      const lift = pose?.posture === "sleeping" ? .55 : 1.25;
      const anchor: Point = relocated ? [px, py + lift * (pose?.scale ?? 1), pz] : useSigns && n.sign ? n.sign.at : n.at;
      return { ...n, relocated: !!relocated, ...camera.project(anchor) };
    });
    const distance = (n: { x: number; y: number }): number => Math.hypot(n.x - w / 2, n.y - h / 2);
    at.sort((a, b) => b.priority - a.priority || distance(a) - distance(b));
    for (const n of at) {
      const el = n.el;
      const sign = useSigns && n.sign;
      const reveal = sign || mode !== "districts" || n.type === "district" || (n.type === "office" && w > 640 && places.length <= 90);
      // A live agent away from this seat is drawn where it is now.
      const absent = n.type === "person" && !n.relocated && (n.bedOnly || (n.id !== undefined && away?.has(n.id)));
      if (absent || !reveal || n.x < 2 || n.y < 2 || n.x > w - 2 || n.y > h - 2) {
        if (!el.hidden) el.hidden = true;
        continue;
      }
      // Pointer selection belongs to the lettering in the mesh. Its keyboard
      // button appears on focus and leaves nearby district labels free.
      focusOnly.length = 0;
      placeLabel(el, n, camera, sign ? focusOnly : accepted, {
        person: n.type === "person",
        room: n.type === "room",
        anchor: n.type === "room" ? 0 : 0.82,
      });
    }
    return accepted;
  }
  return positionLabels;
}
