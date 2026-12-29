// The V33 Place sheet (Design-Board v33-desktop-hardware.jpg): a picture with the place's hours or status, then three
// rows. Settings opens the place's existing sections (details, place, members, how they work, ties). A home's second
// row opens its residents; any other place shows its Visitor history from the recording and its What if, which runs
// two arms of the run from the moment the clock stands at with one change in arm B.
// Show inside on the picture opens the place's interior where the world draws one.
import * as React from "react";
import { children, isHousehold, isPerson, placeWindows, type Society, type Team } from "@noopolis/model";
import { Action, Icon, PanelBody } from "@noopolis/ui/react";
import { closeOpenInterior, hasChat, SHIP_SHOW, startShipShow, timeText, toggleAwning, useAwning, useShipShow, useOpenInterior } from "../shared/index.ts";
import { groupKindTitle } from "./place-kind.ts";
import { PlaceVisitsView } from "./PlaceVisits.tsx";
import { PlaceBranch } from "./PlaceBranch.tsx";
import { isDistrictGroup } from "./world-edit.ts";

export type PlaceView = "hub" | "visits" | "whatif";

export interface PlaceHubProps {
  s: Society;
  team: Team;
  view: PlaceView;
  onView(view: PlaceView): void;
  /** The world draws interiors here (not on the map view). */
  showInterior: boolean;
  /** Opens the place's sections, on `tab` when given. */
  openSections(tab?: "members"): void;
}

/** The line over the picture: visitor hours where the place keeps them, else who it holds. */
export function placeStatus(s: Society, team: Team): string {
  const windows = placeWindows(s, team.id);
  if (windows.length) return "Open · " + windows.map(([from, to]) => timeText(from) + " to " + timeText(to)).join(", ");
  const people = children(s, team.id).filter(isPerson).length;
  const word = isHousehold(team) ? (people === 1 ? "resident" : "residents") : (people === 1 ? "member" : "members");
  return groupKindTitle(team) + " · " + people + " " + word;
}

/** The sheet's title and subtitle for a view other than the hub. */
export function placeViewTitle(team: Team, view: PlaceView): { title: string; subtitle: string } | null {
  if (view === "visits") return { title: "Visitor history", subtitle: team.name + " · Recorded entries" };
  if (view === "whatif") return { title: "What if", subtitle: team.name + " · Compare one change from now" };
  return null;
}

function Row({ nav, icon, title, hint, onClick }: { nav: string; icon: "settings" | "people" | "clock" | "layers"; title: string; hint: string; onClick(): void }): React.JSX.Element {
  return <button type="button" className="v33-row" data-v33-place-nav={nav} onClick={onClick}>
    <i><Icon name={icon} /></i>
    <span><b>{title}</b><small>{hint}</small></span>
    <Icon name="right" />
  </button>;
}

export function PlaceHub({ s, team, view, onView, showInterior, openSections }: PlaceHubProps): React.JSX.Element {
  const openInterior = useOpenInterior(), awning = useAwning(team.id), ships = useShipShow(team.id);
  if (view === "visits") return <PlaceVisitsView s={s} team={team} />;
  if (view === "whatif") return <PlaceBranch s={s} team={team} />;
  const kind = groupKindTitle(team), home = isHousehold(team);
  const people = children(s, team.id).filter(isPerson).length;
  const canInterior = showInterior && !isDistrictGroup(team) && team.mapSymbol !== "park";
  const chatAvailable = hasChat(s, team);
  return (
    <PanelBody label={team.name}>
      <div className="v33-place-photo" data-place-art={home ? "home" : "lobby"}>
        <b>{placeStatus(s, team)}</b>
        {canInterior && (openInterior === team.id
          ? <button type="button" className="v33-place-inside" onClick={closeOpenInterior}><Icon name="x" /><span>Close interior</span></button>
          : <Action action="visit-place" label="Show inside" icon="open" className="v33-place-inside" id={team.id} canvas />)}
        {canInterior && awning !== undefined
          && <button type="button" className="v33-place-inside v33-place-awning" onClick={toggleAwning}><Icon name="layers" /><span>{awning ? "Close awning" : "Open awning"}</span></button>}
        {canInterior && ships
          && <button type="button" className="v33-place-inside v33-place-ships" disabled={ships !== "ready"} onClick={startShipShow}><Icon name="ticket" /><span>{SHIP_SHOW.label[ships]}</span></button>}
      </div>
      {canInterior && ships && <p className="v33-place-known">{SHIP_SHOW.known}</p>}
      {chatAvailable && (
        <button type="button" className="v33-row" data-action="chat" data-id={team.id} data-v33-place-nav="chat">
          <i><Icon name="chat" /></i>
          <span><b>{home ? "Building chat" : "Place chat"}</b><small>Read and send messages here</small></span>
          <Icon name="right" />
        </button>
      )}
      <Row nav="settings" icon="settings" title={kind + " settings"} hint="Details, opening hours & staff" onClick={() => openSections()} />
      {home
        ? <Row nav="people" icon="people" title="Residents" hint={people + " " + (people === 1 ? "person" : "people") + " · See who is here"} onClick={() => openSections("members")} />
        : <>
          <Row nav="visits" icon="clock" title="Visitor history" hint="See recorded entries" onClick={() => onView("visits")} />
          <Row nav="what-if" icon="layers" title="What if" hint="Staff, rules: compare one change" onClick={() => onView("whatif")} />
        </>}
    </PanelBody>
  );
}
