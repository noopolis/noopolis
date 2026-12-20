// What the run's scheduled bulletins and chat messages did for one resident (LEDGER.md): each one that reached
// their home TV or their phone, when, and where they were. The run records presence, not watching or reading, so
// the line says only that. Read from the run's ledger only.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { transmissionLedger } from "../../simulation/live/index.ts";
import { useTransmissions } from "../shared/index.ts";

const clock = (minute: number): string => {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

export function PhoneBulletins({ society, person }: { society: Society; person: Person }): React.JSX.Element | null {
  const { events, provisional } = useTransmissions(society.id);
  const place = (id: string): string => society.teams.find((t) => t.id === id)?.name ?? id;
  const rows = transmissionLedger(events).flatMap((r) => {
    const got = r.delivered.find((d) => d.person === person.id);
    if (!got) return [];
    const seen = r.received.find((d) => d.person === person.id), gone = r.expired.find((d) => d.person === person.id);
    const state = seen ? (r.channel === "tv" ? "At home " : "At " + place(seen.place) + " ") + clock(seen.minute) + ", " + (r.channel === "tv" ? "viewing" : "reading") + " not recorded"
      : gone ? "Expired " + clock(gone.minute) + ", not seen at a place for 24 hours" : r.channel === "tv" ? "Away while it aired" : "Not at a place yet";
    return [{ r, got, seen, state }];
  });
  if (!rows.length) return null;
  return (
    <ul className="phone-bulletins" aria-label={person.name + "'s bulletins and messages"}>
      {rows.map(({ r, got, seen, state }) => (
        <li key={r.id} data-transmission={r.id} data-state={seen ? "received" : "delivered"} data-provisional={provisional || undefined}
          data-source-issue={r.sourceIssue?.id}>
          <strong>{r.channel === "tv" ? "City TV" : "Building chat"} · {r.sender}</strong>
          <span>{r.text}</span>
          {r.sourceIssue && <small data-issue>{r.sourceIssue.issuer} report {r.sourceIssue.id}{r.issued !== undefined && ", issued " + clock(r.issued)}</small>}
          <small>{r.id} · {r.channel === "tv" ? "Aired " : "Delivered "}{clock(got.minute)} · {provisional ? "provisional, the whole city is still catching up" : state}</small>
        </li>
      ))}
    </ul>
  );
}
