// The society, group and relationship forms.
import * as React from "react";
import {
  BUILDING_USES, COLORS, GROUP_TYPES, RELATIONS, architectureKits, children, chosenSkin, descendants, entities,
  mapSymbols, nodeLayout, promptPreview, sceneArchitecture, sceneLayout, uid, type GraphNode, type Relation, type Society, type Team,
} from "@noopolis/model";
import { Field, SelectField, type Choices } from "../../ui/components.ts";
import { behaviors, skins } from "../../worlds/contract/index.ts";
import { SkinSample } from "./SkinSample.tsx";
import { PromptField, modal, promptValue, requiredName, textValue } from "../shared/index.ts";

const option = (n: { id: string; name: string }): [string, string] => [n.id, n.name];
const colourNames = ["Lavender", "Apricot", "Mint", "Gold"];

const streetLayoutChoices: readonly [string, string][] = [
  ["city", "City"],
  ["amsterdam", "Amsterdam (canal rows)"],
  ["metropolis", "Metropolis"],
  ["roman-empire", "Roman Empire"],
];

// The skin choice with its example picture, street layout selector, and city architecture when supported.
function SkinChoice({ skin, layout, architecture, inherited, nested }: {
  skin: string; layout?: string | undefined; architecture: string | undefined; inherited?: string | undefined; nested: boolean;
}): React.JSX.Element {
  const [chosen, setChosen] = React.useState(skin);
  const [kit, setKit] = React.useState(architecture || "");
  const choices: Choices = [["", nested ? "Inherit from parent" : "Skin default"], ...Object.entries(architectureKits)];
  const street = skins.get(chosen || layout)?.engine === "street";
  const layoutChoices: Choices = [
    ...(nested ? ([["", "Follow visual skin"]] as const) : []),
    ...streetLayoutChoices,
    ...(layout && !streetLayoutChoices.some(([id]) => id === layout) ? ([[layout, skins.get(layout)?.name ?? layout]] as const) : []),
  ];
  return (
    <>
      <SelectField title="Visual skin" name="sceneRenderer" choices={skins.choices} value={skin}
        onChange={(event) => setChosen(event.currentTarget.value)} />
      <SkinSample skin={chosen} architecture={kit || inherited} />
      <SelectField title="World layout" name="worldLayout" choices={layoutChoices} value={layout || ""}
        hidden={!street} />
      <SelectField title="City architecture" name="cityArchitecture" choices={choices} value={architecture || ""}
        hidden={!skins.get(chosen)?.architecture} onChange={(event) => setKit(event.currentTarget.value)} />
    </>
  );
}

// How the project runs, chosen apart from its skin: any preset can run in any costume.
function BehaviorChoice({ behavior }: { behavior: string | undefined }): React.JSX.Element {
  return <SelectField title="Behavior" name="behavior" choices={behaviors.choices} value={behavior || ""} />;
}

export function societyForm(
  s: Society,
  onSave: (name: string, description: string, prompt: string | undefined, landscape: string, skin: string, architecture: string | undefined,
    behavior: string, worldLayout: string) => void,
): void {
  const generated = promptPreview(s, s.id);
  const landscapes: Choices = [["canal", "Canal and bridges"], ["park", "Park and promenade"]];
  modal(
    "Edit society",
    <>
      <Field title="Society name" name="name" value={s.name} required />
      <Field title="Description" name="description" value={s.description} area />
      <SkinChoice skin={chosenSkin(s) || ""} layout={sceneLayout(s)} architecture={s.cityArchitecture} nested={false} />
      <BehaviorChoice behavior={s.behavior} />
      <SelectField title="City landscape" name="cityLandscape" choices={landscapes} value={s.cityLandscape || "canal"} />
      <PromptField file="TEAM.md" name="prompt" value={s.prompt} generated={generated} />
    </>,
    "Save changes",
    (f) => onSave(requiredName(f), textValue(f, "description"), promptValue(f, "prompt", s.prompt, generated),
      textValue(f, "cityLandscape"), textValue(f, "sceneRenderer"), textValue(f, "cityArchitecture") || undefined, textValue(f, "behavior"),
      textValue(f, "worldLayout")),
  );
}

// Fields a group edit may clear: undefined removes the saved value.
type Clearable = "groupType" | "mapSymbol" | "buildingUse" | "cityDistrict" | "cityArchitecture" | "prompt" | "sceneRenderer";
interface TeamFields extends Pick<Team, "id" | "name" | "description" | "parentId" | "color" | "mode" | "dynamics"> {
  leadId: string | null;
}
export type TeamEdit = TeamFields & { [K in Clearable]?: string | undefined };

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
      <SkinChoice skin={t ? chosenSkin(s, t) || "" : ""} layout={projectRoot ? sceneLayout(s) : t ? nodeLayout(t) : undefined} nested={!projectRoot}
        architecture={projectRoot ? s.cityArchitecture ?? t?.cityArchitecture : t?.cityArchitecture}
        inherited={projectRoot ? undefined : sceneArchitecture(s, parentGroup || s)} />
      {projectRoot && <BehaviorChoice behavior={s.behavior} />}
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
  onSave: (team: TeamEdit, skin: string, behavior: string | undefined, worldLayout: string) => void,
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
        cityArchitecture: textValue(f, "cityArchitecture") || undefined,
        parentId: projectRoot ? null : textValue(f, "parent") || s.rootGroupId || null,
        color: textValue(f, "color"),
        mode: lead ? "hierarchical" : "swarm",
        leadId: lead || null,
        dynamics: textValue(f, "dynamics"),
        prompt: promptValue(f, "prompt", t?.prompt, generated),
      }, textValue(f, "sceneRenderer"), projectRoot ? textValue(f, "behavior") : undefined, textValue(f, "worldLayout"));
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
