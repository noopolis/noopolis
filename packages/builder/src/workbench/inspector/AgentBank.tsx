// The Bank section of an agent's Tools tab (docs/banking.md), shown only while the Banking package is installed: what
// its account opens with, which cards it starts with, and its credit card's limit. Cards are items it holds, so the
// switches add and remove them from its starting items.
import * as React from "react";
import {
  CREDIT_CARD, DEBIT_CARD, findItem, offeredItemPresets, openingBank, readBanking, setPersonBank, uid, type BankingSettings, type Person, type Society,
} from "@noopolis/model";
import { Card, Note, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import { editProject } from "../shared/index.ts";

function editAgent(id: string, change: (person: Person, project: Society) => void): void {
  editProject((draft) => {
    const person = draft.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person, draft);
    return undefined;
  });
}

/** Gives or takes a card from an agent's starting items. */
function setCard(person: Person, project: Society, label: string, on: boolean): void {
  const rest = (person.items ?? []).filter((item) => item.label !== label);
  const make = offeredItemPresets(project)[label];
  const items = on && make ? [...rest, { id: uid(label), ...make() }] : rest;
  if (items.length) person.items = items;
  else delete person.items;
}

const whole = (text: string): number => Math.max(0, Math.round(Number(text) || 0));

export function AgentBank({ s, person }: { s: Society; person: Person }): React.JSX.Element | null {
  const settings: BankingSettings | undefined = readBanking(s);
  if (!settings) return null;
  const opening = openingBank(person, settings);
  const holds = (label: string): boolean => !!findItem(person.items ?? [], label);
  const credit = holds(CREDIT_CARD);
  return (
    <Section title="Bank" label="Bank">
      <Card>
        <Row label="Opening balance" hint="What its account holds when a run starts.">
          <input className="ds-inline" type="number" min={0} step={10} aria-label="Opening balance" value={opening.balance}
            onChange={(event) => editAgent(person.id, (agent) => setPersonBank(agent, { balance: whole(event.target.value) }, settings))} />
        </Row>
        <div className="ds-switches">
          <ToggleSwitch label="Debit card" description="Pays from the account, takes cash out at a cash machine." checked={holds(DEBIT_CARD)}
            onCheckedChange={(on) => editAgent(person.id, (agent, project) => setCard(agent, project, DEBIT_CARD, on))} />
          <ToggleSwitch label="Credit card" description="Pays on credit up to its limit; the debt is paid off by phone." checked={credit}
            onCheckedChange={(on) => editAgent(person.id, (agent, project) => setCard(agent, project, CREDIT_CARD, on))} />
        </div>
        {credit && (
          <Row label="Credit limit">
            <input className="ds-inline" type="number" min={0} step={50} aria-label="Credit limit" value={opening.creditLimit}
              onChange={(event) => editAgent(person.id, (agent) => setPersonBank(agent, { creditLimit: whole(event.target.value) }, settings))} />
          </Row>
        )}
      </Card>
      <Note>Cards pay at every counter, and wages from a place with payroll land in the account. With a phone it checks its balance, sends money and pays off its card anywhere.</Note>
    </Section>
  );
}
