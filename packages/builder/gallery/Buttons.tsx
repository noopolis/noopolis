import * as React from "react";
import { Action, CopyButton, DockCard, Icon, LinkButton } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const looks = [
  ["button ink", "Main action"], ["button outline", "Second action"], ["button quiet", "Quiet action"],
  ["button subtle", "Subtle action"], ["button coral-action", "Coral action"], ["button danger", "Danger"], ["button", "Plain button"],
] as const;
// Buttons the app draws with classes of its own screen; each is a candidate to fold into a shared look.
const strays = [
  ["sidebar-action", "Sidebar action"], ["lr-action-btn", "Run action"], ["lr-action-btn primary", "Run action, primary"],
  ["tl-jump-cta", "Jump to now"], ["live-replay-play", "Replay"], ["outline-tool", "Outline tool"],
  ["hud-chip", "HUD chip"], ["cross-match-chip", "Match chip"],
] as const;

// Every button look: the shared ones, then the ones still styled screen by screen.
export function Buttons(): React.JSX.Element {
  return (
    <>
      <Group id="buttons" title="Buttons" intro="Action sends a workspace action; its look comes from the button classes.">
        <Item label="Action with each button look">
          <div className="gallery-wrap">{looks.map(([className, label]) => <Action key={className} action="gallery" className={className} icon="plus" label={label} />)}</div>
        </Item>
        <Item label="Icon only (Action only) · LinkButton · CopyButton">
          <div className="gallery-wrap">
            <Action action="gallery" only icon="edit" label="Edit" />
            <Action action="gallery" only icon="x" label="Close" />
            <LinkButton icon="plus">Add</LinkButton>
            <LinkButton icon="edit">Edit</LinkButton>
            <CopyButton text="noopolis" className="button outline" />
          </div>
        </Item>
        <Item label="Disabled">
          <div className="gallery-wrap">
            <button type="button" className="button ink" disabled>Main action</button>
            <button type="button" className="button outline" disabled>Second action</button>
          </div>
        </Item>
      </Group>
      <Group id="cards" title="Dock cards" intro="One entry of a dock list: art, a title, detail and a hover mark.">
        <Item label="DockCard">
          <div className="gallery-dock">
            <DockCard art={<Icon name="home" />} title="Bakery" detail="A place people buy bread on the way to work." />
            <DockCard art={<Icon name="agent" />} title="A very long agent name that has to wrap" detail="Detail clamps at two lines so nothing in a card overflows at any width, however long." />
          </div>
        </Item>
      </Group>
    </>
  );
}

// Buttons still styled screen by screen, shown last so the shared looks come first.
export function Strays(): React.JSX.Element {
  return (
    <Group id="strays" title="Not shared yet" intro="Buttons found in the app with looks of their own. Outside their screen some look broken; each should become one of the shared looks above.">
      {strays.map(([className, label]) => (
        <Item key={className} label={"." + className.replace(" ", ".")}>
          <button type="button" className={className}>{label}</button>
        </Item>
      ))}
    </Group>
  );
}
