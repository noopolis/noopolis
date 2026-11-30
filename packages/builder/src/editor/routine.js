import { modal, confirmChange } from "../forms/index.js";
import { btn, kicker } from "../workbench/shared/index.ts";
import { TRAVEL_MODES, uid, validTrip } from "@noopolis/model";
import { esc as e, iconMarkup as icon } from "../ui/index.ts";

function clock(minutes) {
  const day = minutes % 1440;
  return String(Math.floor(day / 60)).padStart(2, "0") + ":" + String(day % 60).padStart(2, "0");
}
function timing(trip) {
  const [h, m] = trip.departure.split(":").map(Number);
  const end = h * 60 + m + trip.minutes;
  const duration = [
    Math.floor(trip.minutes / 60) ? Math.floor(trip.minutes / 60) + "h" : "",
    trip.minutes % 60 ? (trip.minutes % 60) + "m" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { end: clock(end) + (end >= 1440 ? " +1d" : ""), duration };
}
export function routineView(person) {
  const trips = [...(person.trips || [])].sort((a, b) => a.departure.localeCompare(b.departure));
  return `<section>${kicker("Daily trips")}${
    trips
      .map((t) => {
        const time = timing(t);
        return `<button class="trip-row" data-action="edit-trip" data-id="${e(t.id)}"><span class="trip-times">${e(t.departure)}<i></i>${e(time.end)}</span>
      <b>${e(t.from)} <i>→</i> ${e(t.to)}</b><small>${e(t.mode)} · ${time.duration}</small>
      ${t.channels.length ? `<span class="trip-media">${icon("globe")}${e(t.channels.join(" · "))}</span>` : ""}</button>`;
      })
      .join("") || "<p>Add a regular journey and the media this person encounters along the way.</p>"
  }${btn("new-trip", "Add daily trip", "plus", "button outline", person.id)}</section>`;
}
export function tripForm(p, trip, persist) {
  const field = (label, name, value, options = "") =>
    `<label class="field"><span>${label}</span><input name="${name}" aria-label="${label}" value="${e(value)}" ${options}></label>`;
  const options = [...new Set([...TRAVEL_MODES, trip?.mode].filter(Boolean))];
  const form =
    field("From", "from", trip?.from || "", 'required maxlength="120"') +
    field("To", "to", trip?.to || "", 'required maxlength="120"') +
    `<div class="trip-fields">${field("Departure", "departure", trip?.departure || "18:00", 'type="time" required')}${field("Travel minutes", "minutes", trip?.minutes ?? 120, 'type="number" min="1" max="1440" required')}</div>` +
    `<label class="field"><span>Transport</span><select name="mode" aria-label="Transport">${options.map((m) => `<option ${m === (trip?.mode || "Walk") ? "selected" : ""}>${e(m)}</option>`).join("")}</select></label>` +
    field("Travel group (optional)", "party", trip?.party || "", 'placeholder="Shared name for people leaving together"') +
    field(
      "Media along the way, separated by commas",
      "channels",
      (trip?.channels || []).join(", "),
      'placeholder="Public notices, word of mouth"',
    );
  modal(
    trip ? "Edit daily trip" : "New daily trip",
    form,
    trip ? "Save trip" : "Add trip",
    (f) => {
      const val = (k) => String(f.get(k) || "").trim();
      const entry = {
        id: trip?.id || uid("trip"),
        from: val("from"),
        to: val("to"),
        departure: val("departure"),
        minutes: Number(val("minutes")),
        mode: val("mode"),
        ...(val("party") ? { party: val("party") } : {}),
        channels: [
          ...new Set(
            val("channels")
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean),
          ),
        ],
      };
      if (!validTrip(entry)) throw new Error("Enter locations, a departure time and a duration between 1 and 1440 minutes.");
      p.trips = trip ? p.trips.map((t) => (t.id === trip.id ? entry : t)) : [...(p.trips || []), entry];
      persist();
    },
    trip
      ? () =>
          confirmChange(
            "Remove daily trip?",
            "This journey will be removed from the character’s routine.",
            "Remove trip",
            () => {
              p.trips = p.trips.filter((t) => t.id !== trip.id);
              persist();
            },
          )
      : null,
  );
}
