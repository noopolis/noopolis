// The V33 Place sheet (Design-Board v33-desktop-hardware.jpg): a picture with the place's hours or status, then three
// rows. Settings opens the place's existing sections (details, place, members, how they work, ties); People opens
// its members; What if opens the playback timeline, where What if lives.
import * as React from "react";
import { children, isHousehold, isPerson, placeWindows, type Society, type Team } from "@noopolis/model";
import { Icon, PanelBody } from "@noopolis/ui/react";
import { timeText } from "../shared/index.ts";
import { groupKindTitle } from "./place-kind.ts";

export interface PlaceHubProps {
  s: Society;
  team: Team;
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

export function PlaceHub({ s, team, openSections }: PlaceHubProps): React.JSX.Element {
  const kind = groupKindTitle(team);
  const people = children(s, team.id).filter(isPerson).length;
  const openWhatIf = (event: React.MouseEvent<HTMLElement>): void => {
    event.currentTarget.closest(".shell, body")?.querySelector<HTMLElement>(".live-timeline-toggle")?.click();
  };
  return (
    <PanelBody label={team.name}>
      <div className="v33-place-photo" data-place-art={isHousehold(team) ? "home" : "lobby"}>
        <b>{placeStatus(s, team)}</b>
      </div>
      <button type="button" className="v33-row" data-v33-place-nav="settings" onClick={() => openSections()}>
        <i><Icon name="settings" /></i>
        <span><b>{kind} settings</b><small>Details, opening hours &amp; staff</small></span>
        <Icon name="right" />
      </button>
      <button type="button" className="v33-row" data-v33-place-nav="people" onClick={() => openSections("members")}>
        <i><Icon name="people" /></i>
        <span><b>{isHousehold(team) ? "Residents" : "People"}</b><small>{people} {people === 1 ? "person" : "people"} · See who is here</small></span>
        <Icon name="right" />
      </button>
      <button type="button" className="v33-row" data-v33-place-nav="what-if" onClick={openWhatIf}>
        <i><Icon name="layers" /></i>
        <span><b>What if</b><small>Try a change from any moment</small></span>
        <Icon name="right" />
      </button>
    </PanelBody>
  );
}
