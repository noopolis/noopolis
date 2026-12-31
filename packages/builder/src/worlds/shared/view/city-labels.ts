import type { Person, Society } from "@noopolis/model";
import type { LiveAgentVitals } from "../../core/index.ts";
import type { Bounds4, Point, SceneCamera } from "../layout/index.ts";
import { iconNode } from "./icon-node.ts";
import { atSeat, personTagAnchor, tagOrder } from "./person-tags.ts";
import { namesShown } from "./names-shown.ts";
import { hushRooms, type HushedRoom } from "./room-hover.ts";
import { measureLabels, placeLabel, type Occupied } from "./scene-labels.ts";

export const citySymbols: Readonly<Record<string, string>> = { house: "home", school: "book", office: "org", park: "park" };
// Once people are drawn this many pixels tall their names read, and room names step back to the pointer (room-hover.ts).
const ROOMS_HUSH_PX = 24;

// What the labels read of the view state.
export interface CityLabelUi {
  selected?: string | null | undefined;
  buildingRoom?: string | null | undefined;
  cityPlan?: boolean | undefined;
  showVitals?: boolean | undefined;
  showSentiments?: boolean | undefined;
  // Places a framing pinned (the Split overview's): their pins show even where the map letters their names.
  cityPinned?: readonly string[] | null | undefined;
  zoom: number;
}
// A name set into the mesh: the button follows it when the signs are used.
interface Sign { at: Point }
// A building or place the labels name.
export interface LabelPlace {
  id: string; name: string; kind: string; anchor: Point; parkSign?: Sign | undefined; roofSign?: Sign | undefined;
  // No name in the mesh (a place inside a landmark): the label stands in for one at every zoom.
  unlettered?: boolean | undefined;
}
export interface LabelDistrict { id: string; name: string; bounds: Bounds4 }
export interface LabelCity {
  places: ReadonlyMap<string, LabelPlace>;
  districts: ReadonlyMap<string, LabelDistrict>;
  footprints?: ReadonlyMap<string, unknown> | undefined;
  // Named buildings that are not places, shown below every place name.
  landmarks?: readonly { name: string; at: Point }[] | undefined;
  // Optional terrain surface height at (x, z) so labels occluded behind hills/cliffs hide automatically.
  terrainHeight?: ((x: number, z: number) => number) | undefined;
}
// The opened building: its seats and beds, and the room names of its floor.
export interface LabelInside {
  id: string;
  index: number;
  seats: { p: Person; at: Point; station?: string | undefined; doing?: string | undefined }[];
  beds?: { id: string; at: Point }[] | undefined;
  labels: { id?: string | undefined; at: Point; shortLabel?: string | undefined; name: string; key: string }[];
}
// A live agent's pose, as far as the labels read it.
export interface LabelPose {
  awake?: boolean;
  posture?: string | undefined;
  inside?: { id: string; floor: number } | undefined;
  at?: Point | undefined;
  scale?: number | undefined;
  offstage?: boolean | undefined;
}
export type AgentPoseOf = (id: string) => LabelPose | null | undefined;
// The top of a body's head as drawn this frame (three/body-crown.ts), when it is drawn.
export type CrownOf = (id: string) => Point | undefined;
export type AgentVitalsOf = () => Readonly<Record<string, LiveAgentVitals>> | undefined;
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
  // What the person does at this seat, read under their name while they are at it.
  doing?: string | undefined;
  // A guest on the open floor: always named where they are.
  visitor?: boolean | undefined;
  place?: LabelPlace;
  sign?: Sign | undefined;
}

function text(tag: "b" | "small" | "span", value: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

export function cityLabels(layer: HTMLElement, s: Society, u: CityLabelUi, city: LabelCity, whole: boolean,
  sectionPlaces: readonly LabelPlace[], agentPose?: AgentPoseOf, crownOf?: CrownOf): PositionLabels {
  const people = new Map(s.people.map(p => [p.id, p]));
  const places = [...city.places.values()],
    symbols = citySymbols;
  let labels: Label[] = [],
    mode = "";
  // Everyone on the open floor who has no seat there: guests, named where they stand like the people at their seats.
  let seatedOf: LabelInside | undefined, seatedIds = new Set<string>();
  function visitorsOn(inside: LabelInside): Person[] {
    if (seatedOf !== inside) {
      seatedOf = inside;
      seatedIds = new Set(inside.seats.map((seat) => seat.p.id));
    }
    return agentPose ? s.people.filter((p) => {
      if (seatedIds.has(p.id)) return false;
      const pose = agentPose(p.id);
      return !!pose && !pose.offstage && !!pose.at && pose.inside?.id === inside.id && pose.inside.floor === inside.index;
    }) : [];
  }
  function setLabels(nextMode: string, inside: LabelInside | null | undefined, visitors: readonly Person[] = []): void {
    mode = nextMode;
    // A person keeps their tag node when someone comes or goes, so it keeps its place and never blinks.
    const kept = new Map(labels.flatMap((n) => n.type === "person" && n.id ? [[n.id, n.el] as const] : []));
    labels = [];
    const add = (id: string | undefined, at: Point, style: string, title: string, fill: (el: HTMLElement) => void, type: string,
      priority = 0, station?: string | null, roomKey?: string): Label => {
      const old = type === "person" && id ? kept.get(id) : undefined;
      if (old) old.replaceChildren();
      const label: Label = { id, at, style, title, fill, type, priority, station, roomKey, el: old ?? document.createElement(id ? "button" : "span") };
      labels.push(label);
      return label;
    };
    if (inside) {
      const seated = new Set(inside.seats.map(seat => seat.p.id));
      const upperBeds = (inside.beds || []).filter(bed => !seated.has(bed.id)).flatMap(bed => {
        const p = people.get(bed.id);
        return p ? [{ p, at: bed.at, station: undefined, doing: undefined, bedOnly: true }] : [];
      });
      for (const seat of [...inside.seats.map(entry => ({ ...entry, bedOnly: undefined })), ...upperBeds]) {
        const label = add(
          seat.p.id,
          seat.at,
          "city-resident" + (seat.p.id === u.selected ? " chosen" : ""),
          "Inspect " + seat.p.name,
          el => el.append(text("b", seat.p.name), ...(seat.doing ? [text("small", seat.doing)] : [])),
          "person",
          seat.p.id === u.selected ? 5 : 3,
          seat.station,
        );
        label.bedOnly = seat.bedOnly;
        label.doing = seat.doing;
      }
      for (const p of visitors) add(p.id, [0, 0, 0], "city-resident" + (p.id === u.selected ? " chosen" : ""), "Inspect " + p.name,
        el => el.append(text("b", p.name)), "person", p.id === u.selected ? 5 : 2).visitor = true;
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
          el => {
            const icon = iconNode(String(symbols[p.kind]));
            el.append(icon, text("span", p.name));
          },
          p.kind,
          priority,
        );
        label.place = p;
        label.sign = sign;
      }
      if (!inside && whole) for (const landmark of city.landmarks ?? [])
        add(undefined, landmark.at, "city-landmark", landmark.name, el => el.append(text("span", landmark.name)), "landmark", 0);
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
  }
  function positionLabels(camera: SceneCamera, w: number, h: number, inside: LabelInside | null | undefined,
    away?: ReadonlySet<string> | null, reserved?: readonly Occupied[] | null): Occupied[] {
    const useSigns = !u.cityPlan;
    layer.classList.toggle("physical-place-names", useSigns);
    const visitors = inside ? visitorsOn(inside) : [];
    const nextMode = inside
      ? "inside:" + inside.id + "/" + inside.index + "/" + u.selected + "/" + (u.buildingRoom || "") + "/" + visitors.map((p) => p.id).join(",")
      : whole && city.districts.size > 1 && u.zoom < 1.32
        ? "districts"
        : "places";
    if (mode !== nextMode) setLabels(nextMode, inside, visitors);
    // A place pin shows the selection where it stands, without rebuilding the labels.
    for (const n of labels) if (n.place) {
      n.el.classList.toggle("chosen", n.id === u.selected);
      n.el.classList.toggle("pinned", !!n.id && !!u.cityPinned?.includes(n.id));
    }
    // Pinned and chosen places are placed before the district titles take their room: a pin may cover map lettering,
    // never go missing. Every other label keeps clear of the titles.
    const accepted: Occupied[] = [], focusOnly: Occupied[] = [];
    let titles = false;
    const reserveTitles = (): void => { if (!titles) accepted.push(...(reserved || [])); titles = true; };
    const names = namesShown();
    const at = labels.map(n => {
      const crown = n.type === "person" && n.id ? crownOf?.(n.id) : undefined;
      const tag = n.type === "person" ? personTagAnchor(agentPose?.(n.id ?? ""), inside, n.at, crown) : undefined;
      if (n.doing) n.el.dataset["away"] = String(!atSeat(tag, n.at));
      const anchor: Point = tag ? tag.at : useSigns && n.sign ? n.sign.at : n.at;
      let occluded = false;
      if (!inside && city.terrainHeight && n.type !== "district") {
        const [ax = 0, ay = 0, az = 0] = anchor;
        const [fx, fy, fz] = camera.front;
        for (const d of [6, 12, 20, 30, 42, 56, 74, 96]) {
          if (city.terrainHeight(ax + fx * d, az + fz * d) > ay + fy * d + 1.4) { occluded = true; break; }
        }
      }
      return { ...n, relocated: !!tag?.onBody, elsewhere: tag === null, occluded, head: !!crown || !!tag?.onBody, ...camera.project(anchor) };
    });
    const distance = (n: { x: number; y: number }): number => Math.hypot(n.x - w / 2, n.y - h / 2);
    // A pinned or chosen place shows its card even where the map letters it, so it is placed first and keeps its room.
    const held = (n: Label): boolean => !!n.place && !!n.id && (n.id === u.selected || !!u.cityPinned?.includes(n.id));
    at.sort((a, b) => a.type === "person" && b.type === "person" ? tagOrder(a, b)
      : Number(held(b)) - Number(held(a)) || b.priority - a.priority || distance(a) - distance(b));
    const shown = at.filter((n) => {
      const sign = useSigns && n.sign;
      // A landmark name waits until the city is close enough to read it among the places.
      const reveal = held(n) || (n.type === "landmark" ? mode !== "districts" && u.zoom >= 2.4
        : sign || n.place?.unlettered || mode !== "districts" || n.type === "district" || (n.type === "office" && w > 640 && places.length <= 90));
      // Avoid duplicating resident name pills when overhead vitals badges are shown for that floor.
      const suppressedByVitals = Boolean(u.showVitals && n.type === "person" && inside);
      // A live agent away from this seat is drawn where it is now.
      const absent = suppressedByVitals || (n.type === "person" && (!names || (!n.relocated && (n.elsewhere || n.bedOnly || (n.id !== undefined && away?.has(n.id))))));
      const show = !absent && !n.occluded && reveal && n.x >= 2 && n.y >= 2 && n.x <= w - 2 && n.y <= h - 2;
      if (!show && !n.el.hidden) n.el.hidden = true;
      return show;
    });
    measureLabels(shown.map((n) => n.el), camera);
    // Near enough to read people, the room names give way to them, all but the chosen room's.
    const hush = 1.2 * camera.scale >= ROOMS_HUSH_PX, hushed: HushedRoom[] = [];
    // Cap unpinned floating place cards by viewport width and zoom so the city stays legible; omitted places remain
    // reachable through Find and reveal naturally as the viewer zooms in.
    const placeCap = w <= 620
      ? (camera.scale >= 6 ? 10 : camera.scale >= 3.5 ? 5 : 3)
      : (camera.scale >= 6 ? 24 : camera.scale >= 3.5 ? 14 : 7);
    let shownPlaces = 0;
    for (const n of shown) {
      if (!held(n)) reserveTitles();
      // Pointer selection belongs to the lettering in the mesh. Its keyboard
      // button appears on focus and leaves nearby district labels free.
      focusOnly.length = 0;
      const signed = useSigns && !!n.sign;
      const floatingPlace = !inside && !u.cityPlan && !!n.place && !held(n) && !signed;
      if (floatingPlace && shownPlaces >= placeCap) {
        if (!n.el.hidden) n.el.hidden = true;
        continue;
      }
      const options = { person: n.type === "person", room: n.type === "room", anchor: n.type === "room" ? 0 : 0.82,
        head: n.head, focusedSeat: n.type === "person" && !!inside,
        ...(floatingPlace ? { padX: 12, padY: 10 } : {}) };
      const quiet = n.type === "room" && hush && n.id !== u.selected;
      if (n.type === "room") n.el.classList.toggle("is-hushed", quiet);
      // A hushed room name keeps clear of the others but takes no room from them.
      placeLabel(n.el, n, camera, quiet ? [...accepted] : signed && !held(n) ? focusOnly : accepted, options);
      if (floatingPlace && !n.el.hidden) shownPlaces++;
      if (quiet && !n.el.hidden) hushed.push({ el: n.el, x: n.x, y: n.y });
    }
    hushRooms(layer, hushed);
    reserveTitles();
    return accepted;
  }
  return positionLabels;
}
