// The What if arms step (Design-Board v33 whatifarm, whatifboth, withheld): what both arms share and arm B's one change, with its
// settings and when it starts. Every change offered is one an arm can make from the moment on without touching what
// came before it; one this design cannot make is shown disabled with the reason.
import * as React from "react";
import { isHousehold, type Person, type Team } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { ArmCards, ChangeTile, CreditField } from "./BranchSetup.tsx";
import { delays, type Kind } from "./branch-changes.ts";
import { MAX_TEXT, type Setup } from "./use-branch-setup.ts";

const length = (minutes: number): string => (minutes < 60 ? minutes + " min" : minutes / 60 + (minutes === 60 ? " hour" : " hours"));

export interface ArmOptions {
  team: Team; candidates: readonly Person[]; chats: readonly { building: string; name: string }[]; banking: boolean; ruled: boolean; rains: boolean; designLimit: number;
  /** The scheduled messages still to come after the moment, and the one arm B withholds. */
  pending: readonly { id: string; name: string }[]; held: string | undefined;
}

export function BranchArmStep({ setup, set, options, active, change, busy, onNext }: {
  setup: Setup; set<K extends keyof Setup>(key: K, value: Setup[K]): void; options: ArmOptions; active: string; change: string | undefined; busy: boolean; onNext(): void;
}): React.JSX.Element {
  const { team, candidates, chats, banking, ruled, rains, designLimit, pending, held } = options;
  const { kind, shared, channel } = setup;
  const offered = delays(kind, setup.window), delay = offered.includes(setup.after) ? setup.after : offered[0] ?? 0;
  const pick = (next: Kind): void => { set("kind", next); set("after", delays(next, setup.window)[0] ?? 0); };
  const tile = (id: Kind, icon: Parameters<typeof ChangeTile>[0]["icon"], title: string, hint: string, disabled = false): React.JSX.Element => (
    <ChangeTile id={id} icon={icon} title={title} hint={hint} picked={kind === id} disabled={disabled || busy} onPick={() => pick(id)} />
  );
  return <>
    <ArmCards shared={shared === null ? 0 : 1} active={active} changed={setup.changed} />
    <fieldset className="v33-branch-options" data-v33-branch="changed-arm"><legend>The change goes to</legend>
      {(["B", "A"] as const).map((arm) => (
        <button key={arm} type="button" aria-pressed={setup.changed === arm} disabled={busy} onClick={() => set("changed", arm)}>{"Arm " + arm}</button>
      ))}
    </fieldset>
    <section className="v33-branch-shared" aria-label="In both A and B" data-v33-branch="shared">
      <small className="v33-visits-label">In both A & B</small>
      {shared === null ? (
        <button type="button" className="v33-row" disabled={!banking || busy} data-v33-branch-shared="add" onClick={() => set("shared", designLimit)}>
          <i><Icon name="credit" /></i><span><b>Add a credit limit to both</b><small>{banking ? "Holds a Banking setting equal in A and B" : "Needs Banking"}</small></span>
        </button>
      ) : <>
        <CreditField label="Banking credit limit" value={shared} disabled={busy} onChange={(limit) => set("shared", limit)} />
        <button type="button" className="v33-row" disabled={busy} data-v33-branch-shared="remove" onClick={() => set("shared", null)}><span><b>Remove from both</b></span></button>
      </>}
    </section>
    <small className="v33-visits-label">{"Only arm " + setup.changed + " changes"}</small>
    <div className="v33-whatif-picks" role="group" aria-label={"Arm " + setup.changed + " changes"}>
      {tile("staff", "people", "Extra worker", candidates.length ? "One more person on shift" : "Nobody to add", !candidates.length || isHousehold(team))}
      {tile("close", "clock", "Closes early", ruled ? "A rule shuts " + team.name : "Needs a government", !ruled)}
      {tile("home", "home", "Everyone home", ruled ? "A rule keeps people home" : "Needs a government", !ruled)}
      {tile("credit", "credit", "Credit limit", banking ? "A Banking setting for everyone" : "Needs Banking", !banking)}
      {tile("message", "newspaper", "Message", "City TV or a building chat; reposts are not measured")}
      {tile("weather", "rain", "Rain", rains ? "Rain over the city from a time you pick" : "Needs the climate weather", !rains)}
      {tile("withhold", "minus", "Withhold a message", pending.length ? "The changed arm never sends one already scheduled" : "No message is scheduled after the moment", !pending.length)}
    </div>
    {kind === "staff" && (
      <label className="v33-branch-field">
        <span>Who works the extra shift</span>
        <select value={setup.person} disabled={busy} onChange={(event) => set("person", event.target.value)}>
          {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    )}
    {kind === "credit" && <CreditField label={"Arm " + setup.changed + "'s credit limit"} value={setup.credit} disabled={busy} onChange={(limit) => set("credit", limit)} />}
    {kind === "message" && <>
      <fieldset className="v33-branch-options" data-v33-branch="channel"><legend>Sent on</legend>
        <button type="button" aria-pressed={channel === "tv"} disabled={busy} onClick={() => set("channel", "tv")}>City TV</button>
        <button type="button" aria-pressed={channel === "chat"} disabled={busy || !chats.length} onClick={() => set("channel", "chat")}>Building chat</button>
      </fieldset>
      {channel === "chat" && (
        <label className="v33-branch-field">
          <span>Which building chat</span>
          <select value={setup.building} disabled={busy} data-v33-branch="building" onChange={(event) => set("building", event.target.value)}>
            {chats.map((chat) => <option key={chat.building} value={chat.building}>{chat.name}</option>)}
          </select>
        </label>
      )}
      <label className="v33-branch-field">
        <span>{"Message (" + setup.text.length + " of " + MAX_TEXT + ")"}</span>
        <textarea value={setup.text} maxLength={MAX_TEXT} rows={3} disabled={busy} data-v33-branch="bulletin" onChange={(event) => set("text", event.target.value)} />
      </label>
    </>}
    {kind === "withhold" && pending.length > 0 && (
      <label className="v33-branch-field">
        <span>{"Which scheduled message " + setup.changed + " withholds"}</span>
        <select value={held} disabled={busy} data-v33-branch="withheld" onChange={(event) => set("withheld", event.target.value)}>
          {pending.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
    )}
    {offered.length > 0 && (
      <fieldset className="v33-branch-options" data-v33-branch="delay"><legend>{kind === "message" ? "Sent" : "Starts"}</legend>
        {offered.map((d) => <button key={d} type="button" aria-pressed={delay === d} disabled={busy} onClick={() => set("after", d)}>{d === 0 ? "At the moment" : "After " + length(d)}</button>)}
      </fieldset>
    )}
    {change && <p className="v33-branch-note" data-v33-branch="change">{change}</p>}
    <button type="button" className="v33-branch-start" data-v33-branch="next" onClick={onNext}>Next: what to measure<Icon name="right" /></button>
  </>;
}
