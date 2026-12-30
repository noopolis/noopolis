// The Tools tab's Bundles panel (TOOLS_DESIGN.md section 6): a place's attached bundles as cards with their params
// forms, an Add picker from the library (starter bundles and saved templates), the checks, "What an agent sees here"
// and Save as template. Every agent gets the same eight verbs; the bundles decide what they reach here.
import * as React from "react";
import {
  bundleById, checkBundles, defaultBundles, installedPackages, offeredBundles, previewWake, recipesFor, type AttachedBundle, type GraphNode, type ParamValue, type Society, type Team,
} from "@noopolis/model";
import { Action, AddRow, Card, Icon, Note, Row, Section } from "@noopolis/ui/react";
import { placeTemplates, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { editProject } from "../shared/index.ts";
import { AgentItems } from "./AgentItems.tsx";
import { BundleParams } from "./BundleParams.tsx";
import { PlaceMoney } from "./PlaceMoney.tsx";

const isPerson = (n: GraphNode): boolean => "teamIds" in n;
const isPlace = (s: Society, n: GraphNode): n is Team => s.teams.some((t) => t.id === n.id) && n.id !== s.rootGroupId && (n as Team).groupType !== "Circle";

/** Changes one place's bundles in the project. */
function editBundles(teamId: string, change: (bundles: AttachedBundle[]) => AttachedBundle[], note?: string): void {
  editProject((draft) => {
    const team = draft.teams.find((t) => t.id === teamId);
    if (!team) throw Error("This place is no longer in the project.");
    const next = change(team.bundles?.length ? team.bundles.map((entry) => ({ ...entry })) : defaultBundles(false));
    if (next.length) team.bundles = next;
    else delete team.bundles;
    return note;
  });
}

function AddPicker({ team, templates, packages }: { team: Team; templates: ReturnType<typeof placeTemplates>; packages: readonly string[] }): React.JSX.Element {
  const attached = new Set((team.bundles ?? []).map((entry) => entry.bundle));
  const [choice, setChoice] = React.useState("");
  const add = (): void => {
    if (choice.startsWith("template:")) {
      const template = templates.find((entry) => "template:" + entry.id === choice);
      if (template) editBundles(team.id, () => template.bundles.map((entry) => ({ ...entry })), template.name + " applied to " + team.name + ".");
    } else if (choice) {
      const bundle = bundleById(choice);
      editBundles(team.id, (bundles) => [...bundles, { bundle: choice }], (bundle?.name ?? choice) + " added to " + team.name + ".");
    }
    setChoice("");
  };
  return (
    <Card>
      <AddRow addLabel="Add bundle" canAdd={Boolean(choice)} onAdd={add}>
        <select aria-label="Add a bundle" value={choice} onChange={(event) => setChoice(event.target.value)}>
          <option value="">Add from the library...</option>
          <optgroup label="Bundles">
            {offeredBundles("place", packages).filter((bundle) => !attached.has(bundle.id) && (bundle.id !== "household-items" || team.groupType === "Household")).map((bundle) => <option key={bundle.id} value={bundle.id}>{bundle.name}</option>)}
          </optgroup>
          {templates.length > 0 && (
            <optgroup label="My templates">
              {templates.map((template) => <option key={template.id} value={"template:" + template.id}>{template.name}</option>)}
            </optgroup>
          )}
        </select>
      </AddRow>
    </Card>
  );
}

function WakePreview({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const sampleIds = s.people.map((person) => person.id);
  const [sample, setSample] = React.useState(s.people.find((person) => !person.teamIds.includes(team.id))?.id ?? sampleIds[0] ?? "");
  const person = s.people.find((entry) => entry.id === sample);
  return (
    <Section title="What an agent sees here" label="What an agent sees here">
      <Card>
        <Row label="Sample agent">
          <select className="ds-inline" aria-label="Sample agent" value={sample} onChange={(event) => setSample(event.target.value)}>
            {s.people.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </Row>
        <pre className="bundle-wake" aria-label="Wake preview">{previewWake(s, team, person)}</pre>
      </Card>
      <Note>The wake {person?.name ?? "an agent"} reads standing at the first spot here. Its headings never change; read, say, go, leave, wait, use, hand and take act on what it lists.</Note>
    </Section>
  );
}

function PlaceBundles({ s, team, data }: { s: Society; team: Team; data: LibraryWorkspace }): React.JSX.Element {
  const bundles = team.bundles?.length ? team.bundles : defaultBundles(false);
  const problems = checkBundles(bundles, "place");
  const recipes = recipesFor(s, team);
  return (
    <>
      <PlaceMoney s={s} team={team} />
      <Section title="Bundles" label="Bundles"
        action={<Action action="save-place-template" id={team.id} label="Save as template" icon="plus" className="ds-link" />}>
        <Note>What this place gives the agents in it: its space, rules, spots, things they can use and networks they reach.{team.bundles?.length ? "" : " It has none yet, so it runs as a plain room."}</Note>
        {bundles.map((entry, index) => {
          const bundle = bundleById(entry.bundle);
          const name = bundle?.name ?? entry.bundle;
          return (
            <Card key={entry.bundle + index} className="bundle-card">
              <Row label={name} hint={bundle?.description}>
                <button type="button" className="icon-btn" aria-label={"Remove " + name} title={"Remove " + name}
                  onClick={() => editBundles(team.id, (list) => list.filter((_, i) => i !== index), name + " removed from " + team.name + ".")}>
                  <Icon name="x" />
                </button>
              </Row>
              {bundle && <BundleParams bundle={bundle} attached={entry} people={s.people} recipes={recipes}
                onChange={(params: Record<string, ParamValue>) => editBundles(team.id, (list) => list.map((item, i) => (i === index ? { ...item, params } : item)))} />}
            </Card>
          );
        })}
        {problems.length > 0 && <div role="group" aria-label="Bundle checks">{problems.map((problem, i) => <Note key={i} error>{problem.message}</Note>)}</div>}
        <AddPicker team={team} templates={placeTemplates(data)} packages={installedPackages(s)} />
      </Section>
      <WakePreview s={s} team={team} />
    </>
  );
}

export function BundlesPanel({ s, n, data }: { s: Society; n: GraphNode; data: LibraryWorkspace }): React.JSX.Element | null {
  if (isPerson(n)) {
    const person = s.people.find((entry) => entry.id === n.id);
    return person ? <AgentItems s={s} person={person} /> : null;
  }
  if (isPlace(s, n)) return <PlaceBundles s={s} team={n} data={data} />;
  return <Note>Bundles go on places: a home, a shop, an office. Agents carry items, such as a phone, in their own Tools tab.</Note>;
}
