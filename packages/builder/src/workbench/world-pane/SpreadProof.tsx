// Spread, shown with its proof: for each bulletin the counts, then every receipt, queued message and repost the run
// recorded, each with its time and place. A receipt says the world put the message in front of a resident (a TV on at home,
// a chat read at a place). It does not say they paid attention, and the card never claims it.
import * as React from "react";
import type { SpreadRow, SpreadView } from "../shared/index.ts";

const clock = (minute: number): string => {
  const whole = Math.floor(minute + 1e-6), day = Math.floor(whole / 1440), m = whole % 1440;
  return `${day > 0 ? `day ${day + 1} ` : ""}${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

function Row({ row }: { row: SpreadRow }): React.JSX.Element {
  const channel = row.channel === "tv" ? "TV" : "Chat";
  return (
    <li className="v33-spread-row" data-bulletin={row.id}>
      <p><b>{channel} · {row.sender}</b><small> · due {clock(row.scheduledMinute)}{row.issuedMinute !== undefined ? `, issued ${clock(row.issuedMinute)}` : ""}</small></p>
      {row.text ? <blockquote>{row.text}</blockquote> : null}
      <p className="v33-spread-counts">
        <span><b>{row.exposed.length}</b> of {row.tracked} tracked with a receipt</span>
        <span><b>{row.addresses}</b> {row.addresses === 1 ? "address" : "addresses"}</span>
        <span><b>{row.queued.length}</b> {row.channel === "tv" ? "aired, not home" : "queued on the phone, no receipt"}</span>
        {row.expired.length > 0 ? <span><b>{row.expired.length}</b> expired with no receipt</span> : null}
        {row.repostsKnown
          ? <span><b>{row.reposts.length}</b> {row.reposts.length === 1 ? "repost" : "reposts"} with a source message</span>
          : <span data-reposts="unknown"><b>?</b> reposts, unknown: no message records to check them</span>}
      </p>
      {row.unproven > 0 ? <p className="v33-meas-note">{row.unproven} {row.unproven === 1 ? "share names" : "shares name"} no source message, so provenance is missing and {row.unproven === 1 ? "it is" : "they are"} not counted.</p> : null}
      {row.unverified > 0 ? <p className="v33-meas-note">{row.unverified} {row.unverified === 1 ? "share names" : "shares name"} a message that no accepted message record backs (or none was given), so {row.unverified === 1 ? "it is" : "they are"} not counted.</p> : null}
      {row.denied > 0 ? <p className="v33-meas-note">{row.denied} denied {row.denied === 1 ? "post was" : "posts were"} never sent and not counted.</p> : null}
      {row.untracked > 0 ? <p className="v33-meas-note">{row.untracked} in its audience {row.untracked === 1 ? "is" : "are"} not tracked here and not counted.</p> : null}
      <ul aria-label={`Receipts for ${row.id}`}>
        {row.exposed.map((t) => <li key={"r" + t.person}>{clock(t.minute)} · {t.person} {row.channel === "tv" ? "was home while it aired" : "was at"} {t.place || "an unknown place"}{row.channel === "tv" ? "" : " after it reached their phone"}</li>)}
        {row.queued.map((t) => <li key={"q" + t.person}>{clock(t.minute)} · {t.person} {row.channel === "tv" ? "was not home while it aired" : "has it queued on the phone, no receipt yet"}</li>)}
        {row.expired.map((t) => <li key={"x" + t.person}>{clock(t.minute)} · {t.person} did not get a receipt in 24 hours: it expired from the phone</li>)}
        {row.reposts.map((r) => <li key={r.eventId}>{clock(r.minute)} · {r.person} reposted message {r.messageId}, from {r.originId}</li>)}
      </ul>
    </li>
  );
}

export function SpreadProof({ view, label }: { view: SpreadView; label: string }): React.JSX.Element | null {
  if (view.availability === "none") return null;
  return (
    <>
      {view.provisional ? <p className="v33-meas-note" data-provisional="true">Provisional: the run is still catching up, so these counts are not final and may change.</p> : null}
      <ul className="v33-spread-list" aria-label={`Bulletins at ${label}`}>{view.rows.map((row) => <Row key={row.id} row={row} />)}</ul>
      {view.unmatched.length > 0 ? <p className="v33-meas-note">{view.unmatched.length} {view.unmatched.length === 1 ? "repost has" : "reposts have"} no receipt behind {view.unmatched.length === 1 ? "it" : "them"}: no origin can be named, not counted.</p> : null}
    </>
  );
}
