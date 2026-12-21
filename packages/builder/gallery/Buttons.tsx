import * as React from "react";
import { Action, ChipButton, CopyButton, DockCard, Icon, LinkButton } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const looks = [
  ["button ink", "Main action"], ["button outline", "Second action"], ["button quiet", "Quiet action"],
  ["button subtle", "Subtle action"], ["button coral-action", "Coral action"], ["button danger", "Danger"], ["button", "Plain button"],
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
        <Item label="ChipButton (a row of quick choices; neutral, selected, gold, green, disabled)">
          <div className="gallery-wrap">
            <ChipButton mono>1×</ChipButton>
            <ChipButton mono selected>10×</ChipButton>
            <ChipButton mono tone="gold">Jump to 09:00</ChipButton>
            <ChipButton mono tone="green">Back to live</ChipButton>
            <ChipButton disabled>Trends</ChipButton>
          </div>
        </Item>
        <Item label="DockCard (a dock list entry)">
          <div className="gallery-dock">
            <DockCard art={<Icon name="home" />} title="Bakery" detail="A place people buy bread on the way to work." />
            <DockCard art={<Icon name="agent" />} title="A very long agent name that has to wrap" detail="Detail clamps at two lines so nothing in a card overflows at any width, however long." />
          </div>
        </Item>
        <Item label="Disabled">
          <div className="gallery-wrap">
            <button type="button" className="button ink" disabled>Main action</button>
            <button type="button" className="button outline" disabled>Second action</button>
          </div>
        </Item>
      </Group>
    </>
  );
}

