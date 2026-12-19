// The Look tab's appearance: hair, hair colour, facial hair, skin and glasses. "From profile" leaves a field to the
// profile's description, and with none to the body's own seeded look.
import * as React from "react";
import { FACIAL_HAIR, FACIAL_HAIR_NAMES, GLASSES, HAIR_COLOR_IDS, HAIR_STYLES, HAIR_STYLE_NAMES, SKIN_TONE_IDS, PICKED, customLook, describedAppearance, withAppearance,
  type Person } from "@noopolis/model";
import { Card, Row } from "@noopolis/ui/react";
import { editAgent } from "./agent-edit.ts";
import { BaseRow, CustomLookCard } from "./CustomLookCard.tsx";

type Field = (typeof PICKED)[number];
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const GLASSES_NAMES: Readonly<Record<(typeof GLASSES)[number], string>> = { none: "None", round: "Round", square: "Square", sun: "Sunglasses" };
const FIELDS: readonly { field: Field; label: string; options: readonly (readonly [string, string])[] }[] = [
  { field: "hair", label: "Hair", options: HAIR_STYLES.map((id) => [id, HAIR_STYLE_NAMES[id]] as const) },
  { field: "hairColor", label: "Hair colour", options: HAIR_COLOR_IDS.map((id) => [id, capital(id)] as const) },
  { field: "facialHair", label: "Facial hair", options: FACIAL_HAIR.map((id) => [id, FACIAL_HAIR_NAMES[id]] as const) },
  { field: "skin", label: "Skin", options: SKIN_TONE_IDS.map((id) => [id, capital(id)] as const) },
  { field: "glasses", label: "Glasses", options: GLASSES.map((id) => [id, GLASSES_NAMES[id]] as const) },
];

/** Sets one appearance field; an empty value hands it back to the profile. */
const setAppearance = (person: Person, field: Field, value: string): void => {
  const appearance = withAppearance(person.appearance, field, value);
  if (appearance) person.appearance = appearance;
  else delete person.appearance;
};

/** A person's appearance: which model it wears, then the custom base's editor or the person look's picks. */
export function AppearancePicker({ person }: { person: Person }): React.JSX.Element {
  return (
    <>
      <Card><BaseRow person={person} /></Card>
      {customLook(person) ? <CustomLookCard person={person} /> : <LookPicks person={person} />}
    </>
  );
}

function LookPicks({ person }: { person: Person }): React.JSX.Element {
  const described = describedAppearance(person.appearance?.description);
  return (
    <Card>
      {FIELDS.map(({ field, label, options }) => {
        const id = "agent-look-" + field, from = described[field];
        const fromName = from ? options.find(([key]) => key === from)?.[1] : undefined;
        return (
          <Row key={field} label={label} htmlFor={id}>
            <select id={id} className="ds-inline" aria-label={label} value={person.appearance?.[field] ?? ""}
              onChange={(event) => editAgent(person.id, (agent) => setAppearance(agent, field, event.target.value))}>
              <option value="">{fromName ? `From profile (${fromName})` : "From profile"}</option>
              {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </Row>
        );
      })}
    </Card>
  );
}
