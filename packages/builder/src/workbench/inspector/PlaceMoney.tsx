// A shop's or bar's money in its own sidebar (docs/banking.md): how customers pay at its counter (card, cash or either),
// what its till opens with and holds now, and the wage it pays its staff each day, set right here instead of hunting
// the Library for a package or a bundle. It writes the same counter and payroll bundles the Bundles panel lists, and
// installs Banking when asked, which gives every adult a debit card and some cash to pay with.
import * as React from "react";
import { fillWallets, installBanking, placeMoney, setPayment, setPayroll, type PaymentMethod, type PlacePayroll, type Society, type Team } from "@noopolis/model";
import { Card, Note, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import { editProject, mindRunning, onLiveFrame, readLiveTill } from "../shared/index.ts";

function editPlace(teamId: string, change: (team: Team, project: Society) => void, note?: string): void {
  editProject((draft) => {
    const team = draft.teams.find((entry) => entry.id === teamId);
    if (!team) throw Error("This place is no longer in the project.");
    change(team, draft);
    return note;
  });
}

/** What the place's till holds in the running world, asked again on every live frame; null while nothing runs. */
function useLiveTill(projectId: string, placeId: string): number | null {
  const [till, setTill] = React.useState<number | null>(null);
  React.useEffect(() => {
    let asking = false, gone = false;
    const ask = (): void => {
      if (asking) return;
      asking = true;
      void readLiveTill(projectId, placeId).then((value) => { if (!gone) setTill(value); }, () => undefined).finally(() => { asking = false; });
    };
    ask();
    const off = onLiveFrame((id) => { if (id === projectId) ask(); });
    return () => { gone = true; off(); };
  }, [projectId, placeId]);
  return till;
}

const whole = (text: string): number => Math.max(0, Math.round(Number(text) || 0));

function PayrollFields({ team, payroll }: { team: Team; payroll: PlacePayroll }): React.JSX.Element {
  const field = (key: keyof PlacePayroll, label: string, hint: string, step: number, max?: number): React.JSX.Element => (
    <Row label={label} hint={hint}>
      <input className="ds-inline" type="number" min={key === "wage" ? 1 : 0} max={max} step={step} aria-label={label} value={payroll[key]}
        onChange={(event) => editPlace(team.id, (place) => setPayroll(place, { [key]: whole(event.target.value) }))} />
    </Row>
  );
  return <>
    {field("till", "Till opens with", "The owner's money in the till when a run starts.", 50)}
    {field("wage", "Wage a day", "Paid to each staff member from the till.", 5)}
    {field("payday", "Payday hour", "0 to 23: when the day's wages are paid.", 1, 23)}
  </>;
}

const PAYMENTS: readonly [PaymentMethod | "none", string, string][] = [
  ["none", "Sells nothing", "No counter: nobody pays here."],
  ["card", "Card", "Customers pay each menu item by debit or credit card at the card reader."],
  ["cash", "Cash", "Customers pay each menu item in cash at the till."],
  ["both", "Card or cash", "Customers pay by card when they hold one, else in cash."],
];

function Payment({ team, payment }: { team: Team; payment: PaymentMethod | undefined }): React.JSX.Element {
  const now = payment ?? "none";
  const choose = (value: PaymentMethod | "none"): void => {
    const label = PAYMENTS.find(([key]) => key === value)?.[1] ?? value;
    editPlace(team.id, (place) => setPayment(place, value === "none" ? null : value), value === "none" ? team.name + " sells nothing now." : team.name + " takes " + label.toLowerCase() + ".");
  };
  return <Row label="Payment" hint={PAYMENTS.find(([key]) => key === now)?.[2]}>
    <div className="week-days" role="radiogroup" aria-label="Payment">
      {PAYMENTS.map(([value, label]) => <button key={value} type="button" role="radio" className="chip" aria-checked={now === value} aria-pressed={now === value}
        onClick={() => choose(value)}>{label}</button>)}
    </div>
  </Row>;
}

export function PlaceMoney({ s, team }: { s: Society; team: Team }): React.JSX.Element | null {
  const till = useLiveTill(s.id, team.id);
  if (team.groupType === "Household") return null;
  const money = placeMoney(s, team);
  if (!money.banking) {
    return (
      <Section title="Money" label="Money">
        <Note>Cards, a till and wages need the Banking package: every agent gets a bank account and every counter takes cards.</Note>
        <button type="button" className="button" onClick={() => editPlace(team.id, (_, project) => { installBanking(project); fillWallets(project.people); },
          "Banking installed: every adult now has a debit card and some cash.")}>Install Banking</button>
      </Section>
    );
  }
  const names = new Map(s.people.map((person) => [person.id, person.name]));
  const staff = money.staff.map((id) => names.get(id) ?? id);
  return (
    <Section title="Money" label="Money">
      <Card>
        <Payment team={team} payment={money.payment} />
        <div className="ds-switches">
          <ToggleSwitch label="Pays wages" description="Pays every staff member a wage from its till once a day."
            checked={!!money.payroll} onCheckedChange={(on) => editPlace(team.id, (place) => setPayroll(place, on ? {} : null), on ? team.name + " pays wages." : team.name + " pays no wages.")} />
        </div>
        {money.payroll && <PayrollFields team={team} payroll={money.payroll} />}
        {money.payroll && <Row label="Paid staff">{staff.length ? staff.join(", ") : "None yet: pick staff at its counter, or add people who work here."}</Row>}
        {mindRunning(s.id) && <Row label="Till now" hint="What the till holds in the running world; each sale shows in the Feed.">{till === null ? "No sale yet" : till + " credits"}</Row>}
      </Card>
    </Section>
  );
}
