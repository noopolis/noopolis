// The society, group and relationship forms.
import * as React from "react";
import {
  BUILDING_USES, COLORS, GROUP_TYPES, RELATIONS, children, chosenSkin, defaultSkin, descendants, skinLayout, entities, mapSymbols, ownLayout, placeAffordanceSchema,
  promptPreview, resolvedLayout, resolvedSkin, uid, type GraphNode, type PlaceAffordance, type Relation, type Society, type Team,
} from "@noopolis/model";
import { Field, SelectField, type Choices } from "../../ui/components.ts";
import { PromptField, modal, promptValue, requiredName, textValue } from "../shared/index.ts";
import { isDistrictGroup, type TeamEdit, type WorldEdit } from "./world-edit.ts";
export type { TeamEdit } from "./world-edit.ts";
import { AffordanceFields, DistrictFields, WorldFields } from "./world-fields.tsx";

const option = (n: { id: string; name: string }): [string, string] => [n.id, n.name];
const colourNames = ["Lavender", "Apricot", "Mint", "Gold"];

// The world a form saves: the preset, layout, skin and behavior fields, and a district group's district fields.
function worldOf(f: FormData, behavior: boolean, district: boolean): WorldEdit {
  return {
    blueprint: textValue(f, "blueprint"), layout: textValue(f, "worldLayout"), skin: textValue(f, "sceneRenderer"),
    ...(behavior && { behavior: textValue(f, "behavior") }),
    ...(f.has("mapArea") && { mapArea: textValue(f, "mapArea") }),
    ...(district && { district: { realmId: textValue(f, "districtRealm"), polityId: textValue(f, "districtPolity"),
      layout: textValue(f, "districtLayout"), skin: textValue(f, "districtSkin"), behavior: textValue(f, "districtBehavior") } }),
  };
}
// Explicit affordances from the hidden JSON field; empty means the place kind and building use decide.
function affordancesOf(f: FormData): PlaceAffordance[] | undefined {
  const text = textValue(f, "affordances");
  if (!text) return undefined;
  const parsed = placeAffordanceSchema.array().safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("Give every affordance a kind and at least one need it satisfies.");
  return parsed.data;
}

// The layout and skin a node shows when it names none: its parent's, or the project type's default.
function inheritedWorld(s: Society, parent: Society | Team | null): { layout: string; skin: string } {
  if (!parent) {
    const skin = defaultSkin(s);
    return { layout: skinLayout(skin), skin };
  }
  return { layout: resolvedLayout(s, parent), skin: resolvedSkin(s, parent) };
}

export function societyForm(
  s: Society,
  onSave: (name: string, description: string, prompt: string | undefined, landscape: string, world: WorldEdit) => void,
): void {
  const generated = promptPreview(s, s.id);
  const landscapes: Choices = [["canal", "Canal and bridges"], ["park", "Park and promenade"]];
  modal(
    "Edit society",
    <>
      <Field title="Society name" name="name" value={s.name} required />
      <Field title="Description" name="description" value={s.description} area />
      <WorldFields blueprint={s.blueprint} layout={ownLayout(s, s)} skin={chosenSkin(s)} behavior={s.behavior}
        inherited={inheritedWorld(s, null)} nested={false} mapArea={s.mapArea} />
      <SelectField title="City landscape" name="cityLandscape" choices={landscapes} value={s.cityLandscape || "canal"} />
      <PromptField file="TEAM.md" name="prompt" value={s.prompt} generated={generated} />
    </>,
    "Save changes",
    (f) => onSave(requiredName(f), textValue(f, "description"), promptValue(f, "prompt", s.prompt, generated),
      textValue(f, "cityLandscape"), worldOf(f, true, false)),
  );
}

interface TeamFieldsProps { s: Society; t: Team | null; parent: string | null; projectRoot: boolean; generated: string }

function TeamFields({ s, t, parent, projectRoot, generated }: TeamFieldsProps): React.JSX.Element {
  const [type, setType] = React.useState(t?.groupType || "Team");
  const [landmark, setLandmark] = React.useState(t?.mapSymbol || "");
  const exclude = t ? descendants(s, t.id) : new Set<string>();
  const parents: Choices = [...(s.rootGroupId ? [] : [["", s.name] as const]), ...s.teams.filter((n) => !exclude.has(n.id)).map(option)];
  const reports = t ? children(s, t.id) : [];
  const districts = s.teams.filter((g) => g.id !== t?.id && (g.groupType === "Circle" || g.mapSymbol === "district" || g.id === t?.cityDistrict));
  const parentGroup = s.teams.find((group) => group.id === (t ? t.parentId : parent));
  const group = projectRoot ? t?.groupType : type;
  return (
    <>
      <Field title="Group name" name="name" value={t?.name} required />
      {!projectRoot && (
        <SelectField title="Group type" name="groupType" choices={GROUP_TYPES.map((v) => [v, v])} value={t?.groupType || "Team"}
          onChange={(event) => setType(event.currentTarget.value)} />
      )}
      <Field title="Purpose" name="description" value={t?.description} area />
      <WorldFields nested={!projectRoot} blueprint={projectRoot ? s.blueprint : t?.blueprint}
        layout={t ? ownLayout(s, t) : undefined} skin={t ? chosenSkin(s, t) : undefined} behavior={projectRoot ? s.behavior : t?.behavior}
        inherited={inheritedWorld(s, projectRoot ? null : parentGroup || s)} />
      {t && !projectRoot && isDistrictGroup(t) && <DistrictFields s={s} team={t} />}
      {!projectRoot && !isDistrictGroup({ mapSymbol: landmark, groupType: group }) &&
        <AffordanceFields affordances={t?.affordances} />}
      <SelectField title="3D landmark" name="mapSymbol" choices={[["", "Automatic"], ...Object.entries(mapSymbols)]}
        value={t?.mapSymbol || ""} onChange={(event) => setLandmark(event.currentTarget.value)} />
      <SelectField title="Workplace building" name="buildingUse" choices={[["", "Automatic"], ...Object.entries(BUILDING_USES)]}
        value={t?.buildingUse || ""} hidden={landmark ? landmark !== "office" : !["Organization", "Team"].includes(group ?? "")} />
      {districts.length > 0 && (
        <SelectField title="City district" name="cityDistrict" choices={[["", "Automatic"], ...districts.map(option)]} value={t?.cityDistrict || ""} />
      )}
      {!projectRoot && <SelectField title="Parent group" name="parent" choices={parents} value={(t ? t.parentId : parent) || s.rootGroupId || ""} />}
      <SelectField title="Group colour" name="color" choices={COLORS.map((v, i) => [v, colourNames[i] ?? v])} value={t?.color || COLORS[s.teams.length % 4]} />
      {reports.length > 0 && <SelectField title="Who leads?" name="lead" choices={[["", "Peer-led"], ...reports.map(option)]} value={t?.leadId || ""} />}
      <Field title="Group dynamics" name="dynamics" value={t?.dynamics} area rows={3} />
      <PromptField file="TEAM.md" name="prompt" value={t?.prompt} generated={generated} />
    </>
  );
}

export function teamForm(
  s: Society,
  t: Team | null,
  parent: string | null,
  onSave: (team: TeamEdit, world: WorldEdit) => void,
  remove: () => void,
): void {
  const projectRoot = !!t && t.id === s.rootGroupId;
  const generated = t ? promptPreview(s, t.id) : "";
  modal(
    t ? "Edit group" : "New group",
    <TeamFields s={s} t={t} parent={parent} projectRoot={projectRoot} generated={generated} />,
    t ? "Save group" : "Create group",
    (f) => {
      const name = requiredName(f), lead = textValue(f, "lead");
      onSave({
        id: t?.id || uid(name),
        name,
        description: textValue(f, "description"),
        groupType: projectRoot ? t?.groupType : textValue(f, "groupType"),
        mapSymbol: textValue(f, "mapSymbol") || undefined,
        buildingUse: textValue(f, "buildingUse") || undefined,
        cityDistrict: textValue(f, "cityDistrict") || undefined,
        affordances: projectRoot ? t?.affordances : affordancesOf(f),
        parentId: projectRoot ? null : textValue(f, "parent") || s.rootGroupId || null,
        color: textValue(f, "color"),
        mode: lead ? "hierarchical" : "swarm",
        leadId: lead || null,
        dynamics: textValue(f, "dynamics"),
        prompt: promptValue(f, "prompt", t?.prompt, generated),
      }, worldOf(f, true, !!t && !projectRoot && isDistrictGroup(t)));
    },
    t && !projectRoot ? remove : null,
  );
}

export function relationForm(
  s: Society,
  r: Relation | null,
  from: string | null | undefined,
  onSave: (relation: Relation) => void,
  remove: () => void,
  target: string | undefined,
): void {
  const nodes: GraphNode[] = entities(s).filter((n) => n.id !== s.id);
  const first = nodes[0];
  if (nodes.length < 2 || !first) throw new Error("Add two agents or teams to create a relationship.");
  const origin = r?.from || nodes.find((n) => n.id === from)?.id || first.id;
  const to = r?.to || nodes.find((n) => n.id === target && n.id !== origin)?.id || nodes.find((n) => n.id !== origin)?.id;
  modal(
    r ? "Edit relationship" : "New relationship",
    <>
      <SelectField title="From" name="from" choices={nodes.map(option)} value={origin} />
      <label className="field">
        <span>Relationship</span>
        <input aria-label="Relationship" name="type" list="relation-types" defaultValue={r?.type || "Consults"} required />
        <datalist id="relation-types">{RELATIONS.map((v) => <option key={v}>{v}</option>)}</datalist>
      </label>
      <SelectField title="To" name="to" choices={nodes.map(option)} value={to} />
      <Field title="Context" name="note" value={r?.note} area />
    </>,
    r ? "Save relationship" : "Create relationship",
    (f) => {
      const from = textValue(f, "from"), to = textValue(f, "to"), type = textValue(f, "type");
      if (from === to || !type) throw new Error("Choose two different people or teams and name the relationship.");
      onSave({ id: r?.id || uid("tie"), from, to, type, note: textValue(f, "note") });
    },
    r ? remove : null,
  );
}
