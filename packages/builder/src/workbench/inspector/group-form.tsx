// The group form. A new group starts ready to create: its type as four big buttons, a name and a purpose fitting
// that type and the city, and where it goes (a real building of the city, or the kind of building its lot gets). The
// group goes inside the group it was added from. Everything else waits under "More", in plain words. The project's
// own group keeps its world fields: choosing a world or a city belongs there.
import * as React from "react";
import {
  ADDED_GROUP_TYPES, BUILDING_USES, COLORS, children, chosenSkin, defaultSkin, groupPurpose, mapSymbols, ownLayout, promptPreview,
  placeAffordanceSchema, resolvedLayout, type AddedGroupType, resolvedSkin, sceneLayout, skinLayout, suggestGroupName, teamFields, uid, type PlaceAffordance,
  type Society, type Team,
} from "@noopolis/model";
import { ChoiceTiles, Field, SelectField, type ChoiceTile, type Choices } from "@noopolis/ui/react";
import { PromptField, modal, promptValue, requiredName, textValue } from "../shared/index.ts";
import { mapBuildingChoice, streetOnMap } from "../../worlds/contract/index.ts";
import { GroupPlace, placeMode } from "./GroupPlace.tsx";
import { isDistrictGroup, type TeamEdit, type WorldEdit } from "./world-edit.ts";
import { AffordanceFields, DistrictFields, WorldFields } from "./world-fields.tsx";

const option = (n: { id: string; name: string }): [string, string] => [n.id, n.name];
const colourNames = ["Lavender", "Apricot", "Mint", "Gold"];

const typeTiles: Record<AddedGroupType, Omit<ChoiceTile<string>, "id">> = {
  Household: { label: "Household", detail: "People who live together", icon: "home" },
  Organization: { label: "Organization", detail: "A workplace or business", icon: "org" },
  Team: { label: "Team", detail: "People who work side by side", icon: "team" },
  Circle: { label: "Circle", detail: "Friends who meet up", icon: "people" },
};
// Inside an organization a team is one of its departments.
const typesIn = (parent: Team | undefined): ChoiceTile<string>[] => ADDED_GROUP_TYPES.map((id) => ({ id, ...typeTiles[id],
  ...(id === "Team" && parent?.groupType === "Organization" ? { label: "Department", detail: "A part of " + parent.name } : {}) }));

/** The type a new group starts as: a department inside an organization, a household in a world people live in, else a
 *  team. */
export const firstGroupType = (s: Society, parent?: Team): string =>
  parent?.groupType === "Organization" ? "Team" : s.projectType === "society" || streetOnMap(s) ? "Household" : "Team";

// How many people a new group of each type starts with.
const startingCount: Record<string, number> = { Household: 2, Organization: 3, Team: 3, Circle: 3 };

// The world a form saves when it shows the world fields; undefined leaves the world as it is.
export function worldOf(f: FormData, behavior: boolean, district: boolean): WorldEdit | undefined {
  if (!f.has("worldLayout")) return undefined;
  return {
    blueprint: textValue(f, "blueprint"), layout: textValue(f, "worldLayout"), skin: textValue(f, "sceneRenderer"),
    ...(behavior && { behavior: textValue(f, "behavior") }),
    ...(f.has("mapArea") && { mapArea: textValue(f, "mapArea") }),
    ...(district && { district: { realmId: textValue(f, "districtRealm"), polityId: textValue(f, "districtPolity"),
      layout: textValue(f, "districtLayout"), skin: textValue(f, "districtSkin"), behavior: textValue(f, "districtBehavior") } }),
  };
}

// The layout and skin a node shows when it names none: its parent's, or the project type's default.
export function inheritedWorld(s: Society, parent: Society | Team | null): { layout: string; skin: string } {
  if (!parent) {
    const skin = defaultSkin(s);
    return { layout: skinLayout(skin), skin };
  }
  return { layout: resolvedLayout(s, parent), skin: resolvedSkin(s, parent) };
}

// A line of help under a field in "More".
const Help = ({ children: text }: { children: string }): React.JSX.Element => <p className="form-note field-help">{text}</p>;

interface GroupFieldsProps {
  s: Society; t: Team | null; parent: string | null; projectRoot: boolean; generated: string; firstType: string; building: number | undefined;
}

function GroupFields({ s, t, parent, projectRoot, generated, firstType, building }: GroupFieldsProps): React.JSX.Element {
  const [type, setType] = React.useState(t?.groupType || firstType);
  const [landmark, setLandmark] = React.useState(t?.mapSymbol || "");
  const touched = React.useRef({ name: !!t, purpose: !!t });
  const layout = sceneLayout(s);
  const taken = s.teams.map((team) => team.name);
  const [suggested, setSuggested] = React.useState(() => ({ name: suggestGroupName(type, taken, layout), purpose: groupPurpose(type) }));
  function pickType(next: string): void {
    setType(next);
    setSuggested((now) => ({
      name: touched.current.name ? now.name : suggestGroupName(next, taken, layout),
      purpose: touched.current.purpose ? now.purpose : groupPurpose(next),
    }));
  }
  const id = t?.id ?? "new-group";
  const draft: Team = { ...(t ?? teamFields(id, suggested.name, parent ?? s.rootGroupId ?? null, "blue")), groupType: type,
    ...(landmark ? { mapSymbol: landmark } : {}) };
  const mode = projectRoot ? { mode: "none" as const } : placeMode(s, draft);
  const reports = t ? children(s, t.id) : [];
  const districts = s.teams.filter((g) => g.id !== t?.id && (g.groupType === "Circle" || g.mapSymbol === "district" || g.id === t?.cityDistrict));
  const parentGroup = s.teams.find((group) => group.id === (t ? t.parentId : parent));
  const group = projectRoot ? t?.groupType : type;
  // A group of a world on a real map shares the city's world, so only the project's own group chooses one.
  const ownWorld = projectRoot || !streetOnMap(s);
  const world = <WorldFields nested={!projectRoot} blueprint={projectRoot ? s.blueprint : t?.blueprint}
    layout={t ? ownLayout(s, t) : undefined} skin={t ? chosenSkin(s, t) : undefined} behavior={projectRoot ? s.behavior : t?.behavior}
    inherited={inheritedWorld(s, projectRoot ? null : parentGroup || s)} />;
  const workplace = mode.mode !== "lot" && (landmark ? landmark === "office" : ["Organization", "Team"].includes(group ?? ""));
  return (
    <>
      {!projectRoot && <div className="field"><span>What kind of group?</span>
        <ChoiceTiles label="Group type" name="groupType" value={type} options={typesIn(parentGroup)} onChange={pickType} className="group-types" /></div>}
      <Field key={"name-" + suggested.name} title="Name" name="name" value={t?.name ?? suggested.name} required
        onInput={() => { touched.current.name = true; }} />
      <Field key={"purpose-" + suggested.purpose} title="Purpose" name="description" value={t?.description ?? suggested.purpose} area
        onInput={() => { touched.current.purpose = true; }} />
      {!t && <>
        <Field key={"people-" + type} title="People to start with" name="people" type="number" min={0} max={12} value={startingCount[type] ?? 2} />
        <Help>Each gets a name that fits. Change them in their profiles.</Help>
      </>}
      {projectRoot && world}
      <GroupPlace key={mode.mode + type} s={s} mode={mode} building={t ? t.mapBuilding : building} team={t} />
      <details className="form-more">
        <summary>More</summary>
        <SelectField title="Colour" name="color" choices={COLORS.map((v, i) => [v, colourNames[i] ?? v])} value={t?.color || COLORS[s.teams.length % 4]} />
        {reports.length > 0 && <SelectField title="Who leads?" name="lead" choices={[["", "Nobody, they decide together"], ...reports.map(option)]} value={t?.leadId || ""} />}
        <Field title="How they work together" name="dynamics" value={t?.dynamics} area rows={3} placeholder="Who decides, how often they meet, what they argue about" />
        <Help>Shapes how its members treat each other.</Help>
        <SelectField title="Building shape" name="mapSymbol" choices={[["", "Automatic"], ...Object.entries(mapSymbols)]}
          value={t?.mapSymbol || ""} onChange={(event) => setLandmark(event.currentTarget.value)} />
        <Help>How it is drawn on the map. Automatic follows the kind of group.</Help>
        {workplace && <>
          <SelectField title="Kind of workplace" name="buildingUse" choices={[["", "Automatic"], ...Object.entries(BUILDING_USES)]} value={t?.buildingUse || ""} />
          <Help>What its building is used for: an office, a cafe, a clinic.</Help>
        </>}
        {districts.length > 0 && <>
          <SelectField title="Neighbourhood" name="cityDistrict" choices={[["", "Automatic"], ...districts.map(option)]} value={t?.cityDistrict || ""} />
          <Help>The neighbourhood it belongs to in the city.</Help>
        </>}
        {t && !projectRoot && isDistrictGroup(t) && <DistrictFields s={s} team={t} />}
        {!projectRoot && !isDistrictGroup({ mapSymbol: landmark, groupType: group }) && <AffordanceFields affordances={t?.affordances} />}
        {!projectRoot && ownWorld && t && world}
        <PromptField file="TEAM.md" name="prompt" value={t?.prompt} generated={generated} />
      </details>
    </>
  );
}

/** The group form: a new group inside `parent` (in the map building `building`, when one was clicked), or the group `t`. */
export function teamForm(
  s: Society,
  t: Team | null,
  parent: string | null,
  onSave: (team: TeamEdit, world: WorldEdit | undefined, people: number) => void,
  remove: () => void,
  building?: number,
): void {
  const firstType = building !== undefined && mapBuildingChoice(s, building)?.use !== "house" ? "Organization"
    : firstGroupType(s, s.teams.find((team) => team.id === parent));
  const projectRoot = !!t && t.id === s.rootGroupId;
  const generated = t ? promptPreview(s, t.id) : "";
  modal(
    t ? "Edit group" : "New group",
    <GroupFields s={s} t={t} parent={parent} projectRoot={projectRoot} generated={generated} firstType={firstType} building={building} />,
    t ? "Save group" : "Create group",
    (f) => {
      const name = requiredName(f), lead = textValue(f, "lead"), building = textValue(f, "mapBuilding");
      onSave({
        id: t?.id || uid(name),
        name,
        description: textValue(f, "description"),
        groupType: projectRoot ? t?.groupType : textValue(f, "groupType"),
        mapSymbol: textValue(f, "mapSymbol") || undefined,
        buildingUse: textValue(f, "buildingUse") || undefined,
        cityDistrict: textValue(f, "cityDistrict") || undefined,
        affordances: projectRoot ? t?.affordances : affordancesOf(f),
        mapBuilding: building ? Number(building) : f.has("mapBuilding") ? undefined : t?.mapBuilding,
        parentId: projectRoot ? null : t ? t.parentId : parent || s.rootGroupId || null,
        color: textValue(f, "color"),
        mode: lead ? "hierarchical" : "swarm",
        leadId: lead || null,
        dynamics: textValue(f, "dynamics"),
        prompt: promptValue(f, "prompt", t?.prompt, generated),
      }, worldOf(f, true, !!t && !projectRoot && isDistrictGroup(t)), Math.max(0, Math.min(12, Number(textValue(f, "people")) || 0)));
    },
    t && !projectRoot ? remove : null,
    "group-form",
  );
}

// Explicit affordances from the hidden JSON field; empty means the place kind and building use decide.
function affordancesOf(f: FormData): PlaceAffordance[] | undefined {
  const text = textValue(f, "affordances");
  if (!text) return undefined;
  const parsed = placeAffordanceSchema.array().safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("Give every affordance a kind and at least one need it satisfies.");
  return parsed.data;
}
