// The editor view a project opens with: its root selected, the skin's home camera, nothing scoped.
import type { Society, SkinCamera } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import type { ProjectView } from "./view-state.ts";

export function initialView(s: Society, home: SkinCamera = skins.resolve(s).camera(s)): ProjectView {
  return {
    societyId: s.id,
    focus: s.id,
    selected: s.rootGroupId || s.id,
    tab: "about",
    query: "",
    zoom: 1,
    canvasZoom: 1,
    canvasSize: null,
    orthographic: false,
    ...home,
    orbitPan: { x: 0, y: 0 },
    cameraTool: "pan",
    cityTourSeen: false,
    orbitPage: 0,
    orbitMembers: false,
    view: "3d",
    cityFloor: 0,
    cityVersion: 2,
    cityScope: null,
    cityFloorPlace: null,
    cityTarget: null,
    cityAnchor: null,
    buildingFloor: null,
    buildingRoom: null,
    mountedSkin: null,
    summitCamera: null,
    cityPlan: false,
    camera: { x: 0, y: 0 },
    canvasLayout: 2,
    autoFit: true,
    tool: "select",
    inspectorOpen: false,
    presetTab: "organizations",
    presetParent: null,
    reveal: null,
  };
}
