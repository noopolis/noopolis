// An agent's daily trips: the Routine tab and the trip form.
import * as React from "react";
import { TRAVEL_MODES, uid, validTrip, type Person, type Trip } from "@noopolis/model";
import { Action, CanvasIcon, Field } from "../../ui/components.ts";
import { Kicker, confirmChange, modal, textValue } from "../shared/index.ts";

function clock(minutes: number): string {
  const day = minutes % 1440;
  return String(Math.floor(day / 60)).padStart(2, "0") + ":" + String(day % 60).padStart(2, "0");
}
function timing(trip: Trip): { end: string; duration: string } {
  const [h = 0, m = 0] = trip.departure.split(":").map(Number);
  const end = h * 60 + m + trip.minutes;
  const duration = [
    Math.floor(trip.minutes / 60) ? Math.floor(trip.minutes / 60) + "h" : "",
    trip.minutes % 60 ? (trip.minutes % 60) + "m" : "",
  ].filter(Boolean).join(" ");
  return { end: clock(end) + (end >= 1440 ? " +1d" : ""), duration };
}

export function Routine({ person }: { person: Person }): React.JSX.Element {
  const trips = [...(person.trips || [])].sort((a, b) => a.departure.localeCompare(b.departure));
  return (
    <section>
      <Kicker>Daily trips</Kicker>
      {trips.length ? trips.map((t) => {
        const time = timing(t);
        return (
          <button key={t.id} className="trip-row" data-action="edit-trip" data-id={t.id}>
            <span className="trip-times">{t.departure}<i />{time.end}</span>
            <b>{t.from} <i>→</i> {t.to}</b><small>{t.mode} · {time.duration}</small>
            {t.channels.length > 0 && <span className="trip-media"><CanvasIcon name="globe" />{t.channels.join(" · ")}</span>}
          </button>
        );
      }) : <p>Add a regular journey and the media this person encounters along the way.</p>}
      <Action action="new-trip" label="Add daily trip" icon="plus" className="button outline" id={person.id} canvas />
    </section>
  );
}

export function tripForm(p: Person, trip: Trip | null | undefined, persist: () => void): void {
  const modes = [...new Set([...TRAVEL_MODES, trip?.mode].filter((m): m is string => !!m))];
  const plain = { maxLength: null };
  modal(
    trip ? "Edit daily trip" : "New daily trip",
    <>
      <Field title="From" name="from" value={trip?.from || ""} required maxLength={120} />
      <Field title="To" name="to" value={trip?.to || ""} required maxLength={120} />
      <div className="trip-fields">
        <Field title="Departure" name="departure" value={trip?.departure || "18:00"} type="time" required {...plain} />
        <Field title="Travel minutes" name="minutes" value={trip?.minutes ?? 120} type="number" min="1" max="1440" required {...plain} />
      </div>
      <label className="field">
        <span>Transport</span>
        <select name="mode" aria-label="Transport" defaultValue={trip?.mode || "Walk"}>
          {modes.map((m) => <option key={m}>{m}</option>)}
        </select>
      </label>
      <Field title="Travel group (optional)" name="party" value={trip?.party || ""} placeholder="Shared name for people leaving together" {...plain} />
      <Field title="Media along the way, separated by commas" name="channels" value={(trip?.channels || []).join(", ")}
        placeholder="Public notices, word of mouth" {...plain} />
    </>,
    trip ? "Save trip" : "Add trip",
    (f) => {
      const party = textValue(f, "party");
      const entry: Trip = {
        id: trip?.id || uid("trip"),
        from: textValue(f, "from"),
        to: textValue(f, "to"),
        departure: textValue(f, "departure"),
        minutes: Number(textValue(f, "minutes")),
        mode: textValue(f, "mode"),
        ...(party ? { party } : {}),
        channels: [...new Set(textValue(f, "channels").split(",").map((v) => v.trim()).filter(Boolean))],
      };
      if (!validTrip(entry)) throw new Error("Enter locations, a departure time and a duration between 1 and 1440 minutes.");
      p.trips = trip ? (p.trips || []).map((t) => (t.id === trip.id ? entry : t)) : [...(p.trips || []), entry];
      persist();
    },
    trip
      ? () => confirmChange("Remove daily trip?", "This journey will be removed from the character’s routine.", "Remove trip", () => {
        p.trips = (p.trips || []).filter((t) => t.id !== trip.id);
        persist();
      })
      : null,
  );
}
