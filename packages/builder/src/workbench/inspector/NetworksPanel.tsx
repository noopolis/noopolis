// The Tools tab's networks: a place installs the internet or its own intranet; an agent carries a phone or not and
// sees which networks it reaches from where. Agents get a network's tools only while they reach it.
import * as React from "react";
import { networkRecipes, recipesFor, setPlaceNetwork, societyNetworks, type GraphNode, type Person, type Society, type Team } from "@noopolis/model";
import { ToggleSwitch } from "../../ui/components.ts";
import { editProject } from "../shared/index.ts";
import { Card, Section } from "./kit.tsx";

const isPerson = (n: GraphNode): n is Person => "teamIds" in n;
const isTeam = (s: Society, n: GraphNode): n is Team => s.teams.some((t) => t.id === n.id);

function change(edit: (s: Society) => string | undefined): void {
  editProject((s) => edit(s));
}

function PlaceNetworks({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const fits = recipesFor(s, team);
  if (!fits.length) return <p className="insp-note">Networks go on places: a home or an organization. Agents with a phone reach the internet anywhere.</p>;
  return (
    <Card>
      <div className="insp-switches">
        {fits.map((recipe) => (
          <ToggleSwitch key={recipe} label={networkRecipes[recipe].name}
            description={networkRecipes[recipe].does + " " + networkRecipes[recipe].reach}
            checked={team.placeNetworks?.includes(recipe) ?? false}
            onCheckedChange={(on) => change((draft) => {
              const target = draft.teams.find((t) => t.id === team.id);
              if (!target) throw Error("This place is no longer in the project.");
              setPlaceNetwork(draft, target, recipe, on);
              return networkRecipes[recipe].name + (on ? " installed at " : " removed from ") + target.name + ".";
            })} />
        ))}
      </div>
    </Card>
  );
}

function AgentNetworks({ s, person }: { s: Society; person: Person }): React.JSX.Element {
  const placeName = (id: string): string => s.teams.find((t) => t.id === id)?.name ?? id;
  const reach = societyNetworks(s).filter((n) => !n.members || n.members.includes(person.id)).map((n) => {
    const at = "At " + n.places.map(placeName).join(", ");
    return { id: n.id, name: n.name, where: n.recipe === "internet" && person.phone ? "Anywhere, with the phone" : at };
  });
  return (
    <>
      <Card>
        <div className="insp-switches">
          <ToggleSwitch label="Phone" description="A phone reaches the internet anywhere, when some place in the society has it."
            checked={person.phone === true}
            onCheckedChange={(on) => change((draft) => {
              const agent = draft.people.find((p) => p.id === person.id);
              if (!agent) throw Error("This agent is no longer in the project.");
              if (on) agent.phone = true;
              else delete agent.phone;
              return undefined;
            })} />
        </div>
      </Card>
      {reach.length ? (
        <ul className="network-reach" aria-label="Networks this agent reaches">
          {reach.map((n) => <li key={n.id}><strong>{n.name}</strong><small>{n.where}</small></li>)}
        </ul>
      ) : (
        <p className="insp-note">No network reaches this agent yet. Install one on its home or workplace, in that place&rsquo;s Tools tab.</p>
      )}
    </>
  );
}

export function NetworksPanel({ s, n }: { s: Society; n: GraphNode }): React.JSX.Element | null {
  const body = isPerson(n) ? <AgentNetworks s={s} person={n} /> : isTeam(s, n) ? <PlaceNetworks s={s} team={n} /> : null;
  if (!body) return null;
  return (
    <Section title="Networks" label="Networks" className="networks-panel">
      <p className="insp-note">A network gives the agents who reach it tools to post and read notes. Agents gain and lose them as they come and go.</p>
      {body}
    </Section>
  );
}
