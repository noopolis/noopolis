import * as React from "react";
import { Choice, CodeEditor, Dropdown, Field, InlineText, Segmented, SegmentedTabs, SelectField, ToggleSwitch } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const speeds = [{ id: "slow", label: "Slow" }, { id: "normal", label: "Normal" }, { id: "fast", label: "Fast" }] as const;
const views = [{ value: "all", label: "All", count: 12 }, { value: "people", label: "People", count: 9 }, { value: "robots", label: "Robots", count: 3 }] as const;
const models = [{ value: "mechanical", label: "Mechanical rules", icon: "agent" }, { value: "llm", label: "LLM agent", meta: "needs a provider" }] as const;
const yaml = "name: Bakery\nopens: \"06:00\"\nstaff:\n  - baker\n  - shop assistant\n";

// Every input: switches, segmented choices, menus, fields and the code editor.
export function Controls(): React.JSX.Element {
  const [on, setOn] = React.useState(true);
  const [speed, setSpeed] = React.useState<string>("normal");
  const [view, setView] = React.useState("all");
  const [model, setModel] = React.useState("mechanical");
  const [name, setName] = React.useState("Pieter de Vries");
  const [code, setCode] = React.useState(yaml);
  return (
    <Group id="controls" title="Controls" intro="Behaviour and keyboard come from Base UI; every control is a token-styled shared part.">
      <Item label="ToggleSwitch">
        <div className="gallery-stack is-wide">
          <ToggleSwitch label="Show names" description="Draw each agent's name over their head." checked={on} onCheckedChange={setOn} />
          <ToggleSwitch label="Disabled" checked={false} disabled onCheckedChange={() => undefined} />
        </div>
      </Item>
      <Item label="Segmented · SegmentedTabs">
        <div className="gallery-stack">
          <Segmented label="Speed" value={speed} options={speeds} onChange={setSpeed} />
          <SegmentedTabs label="Show" value={view} options={views} onChange={setView} />
        </div>
      </Item>
      <Item label="Dropdown">
        <Dropdown label="Mind" value={model} options={models} onChange={setModel} action={{ label: "Set up providers", icon: "settings", onSelect: () => undefined }} />
      </Item>
      <Item label="InlineText (inside a row)">
        <InlineText label="Call sign" value={name} onCommit={setName} />
      </Item>
      <Item label="Field · SelectField · Choice (a checkbox, drawn as a toggle)">
        <div className="form-body gallery-form">
          <Field title="Name" name="name" value="Bakery" />
          <Field title="About" name="about" area value="Bread before seven, cake after noon." />
          <SelectField title="Kind" name="kind" choices={[["shop", "Shop"], ["home", "Home"]]} value="shop" />
          <Choice name="open" value="sunday" defaultChecked>Open on Sundays</Choice>
          <label className="gallery-check"><input type="checkbox" defaultChecked /> A plain checkbox is drawn as a toggle too</label>
        </div>
      </Item>
      <Item label="CodeEditor" wide>
        <CodeEditor label="Place file" value={code} onChange={setCode} language="yaml" minHeight={120} />
      </Item>
    </Group>
  );
}
