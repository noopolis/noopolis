// The Appearance editor of a person on a customizable adult base (model appearance-custom.ts): which base, a
// portrait preview drawn from the same file and look as the world, the seed and Vary, then face, complexion, hair,
// body and wardrobe. A control shows the look's value (the seed's until set); moving it saves that one field.
import * as React from "react";
import { BODY_CONTROLS, BODY_CONTROL_NAMES, CLOTHES_COLOR_IDS, CUSTOM_BASES, FACE_CONTROLS, FACE_CONTROL_NAMES, HAIR_COLOR_IDS, HAIR_CUTS,
  HAIR_CUT_NAMES, SKIN_TONE_IDS, customLook, isCustomBase, isMinor, withAppearance, withCustom, type CustomLook, type Person } from "@noopolis/model";
import { Card, Row, ToggleSwitch } from "@noopolis/ui/react";
import { useWorlds } from "../shared/index.ts";
import { editAgent } from "./agent-edit.ts";

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const BASE_NAMES: Readonly<Record<keyof typeof CUSTOM_BASES, string>> = { "custom/woman": "Custom adult, woman", "custom/man": "Custom adult, man" };
const WEAR_ROWS = [["top", "Top"], ["bottom", "Trousers"], ["shoes", "Shoes"], ["outer", "Jacket"], ["hat", "Hat"]] as const;

/** Saves one custom field (a dotted path) on a person. */
const save = (person: Person, path: string, value: number | string | string[] | undefined): void => editAgent(person.id, (agent) => {
  const next = withCustom(agent.appearance, path, value);
  if (next) agent.appearance = next;
  else delete agent.appearance;
});

/** A new seed for Vary: every field the seed fills is drawn again; picks the author made by hand go with them. */
export function varied(person: Person, seed: number): void {
  editAgent(person.id, (agent) => {
    const { description, glasses, facialHair } = agent.appearance ?? {};
    agent.appearance = { ...(description && { description }), ...(glasses && { glasses }), ...(facialHair && { facialHair }), seed };
  });
}

function Preview({ look, frame }: { look: CustomLook; frame: "face" | "body" }): React.JSX.Element {
  const worlds = useWorlds(), canvas = React.useRef<HTMLCanvasElement>(null);
  const [state, setState] = React.useState<"loading" | "drawn" | "none">("loading");
  const key = JSON.stringify(look);
  // The look is read through its key, so an equal look from a fresh render draws once.
  const latest = React.useRef(look);
  latest.current = look;
  React.useEffect(() => {
    const target = canvas.current;
    if (!worlds || !target) return;
    let live = true;
    void worlds.drawCharacterPortrait(target, latest.current, frame).then((drawn) => { if (live) setState(drawn ? "drawn" : "none"); }, () => { if (live) setState("none"); });
    return () => { live = false; };
  }, [worlds, key, frame]);
  return <canvas ref={canvas} className={"custom-look-" + frame} data-portrait={state} data-look-key={key.length + ":" + look.seed}
    role="img" aria-label={frame === "face" ? "Face preview" : "Body preview"} />;
}

function Slider({ id, label, value, set, min = -1, max = 1 }: { id: string; label: string; value: number; set: (v: number) => void; min?: number; max?: number }):
  React.JSX.Element {
  return (
    <Row label={label} htmlFor={id}>
      <input id={id} className="custom-look-range" type="range" min={min} max={max} step={0.05} value={value} aria-label={label}
        onChange={(event) => set(Math.round(Number(event.currentTarget.value) * 100) / 100)} />
    </Row>
  );
}

function Pick({ id, label, value, options, set }: { id: string; label: string; value: string; options: readonly (readonly [string, string])[]; set: (v: string) => void }):
  React.JSX.Element {
  return (
    <Row label={label} htmlFor={id}>
      <select id={id} className="ds-inline" aria-label={label} value={value} onChange={(event) => set(event.target.value)}>
        {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </Row>
  );
}

/** Which body a person wears: its own look, or one of the customizable adult bases (adults only). */
export function BaseRow({ person }: { person: Person }): React.JSX.Element {
  const minor = isMinor(person), value = isCustomBase(person.character) ? person.character : "";
  const authored = person.character && !isCustomBase(person.character) ? person.character : undefined;
  return (
    <Row label="Model" htmlFor="agent-look-base" hint={minor ? "Customizable adult models are for adults only." : authored ? "An authored character keeps its own face." : undefined}>
      <select id="agent-look-base" className="ds-inline" aria-label="Model" value={authored ?? value} disabled={minor && !value}
        onChange={(event) => editAgent(person.id, (agent) => {
          if (event.target.value) agent.character = event.target.value;
          else delete agent.character;
        })}>
        <option value="">Person look</option>
        {authored && <option value={authored}>{authored}</option>}
        {Object.entries(BASE_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </Row>
  );
}

export function CustomLookCard({ person }: { person: Person }): React.JSX.Element | null {
  const look = customLook(person);
  if (!look) return null;
  const appearance = person.appearance;
  const colours = CLOTHES_COLOR_IDS.map((id) => [id, capital(id)] as const);
  const worn = (slot: (typeof WEAR_ROWS)[number][0]): string => appearance?.wear?.[slot] ?? "";
  return (
    <Card className="custom-look">
      <div className="custom-look-previews">
        <Preview look={look} frame="face" />
        <Preview look={look} frame="body" />
      </div>
      <Row label="Seed" htmlFor="agent-look-seed" hint="The same seed gives the same person.">
        <span className="custom-look-seed">
          <input id="agent-look-seed" className="ds-inline" type="number" min={0} max={4294967295} aria-label="Seed" value={look.seed}
            onChange={(event) => { const n = Number(event.currentTarget.value); if (Number.isInteger(n) && n >= 0 && n <= 0xffffffff) varied(person, n); }} />
          <button type="button" className="button outline" onClick={() => varied(person, Math.floor(Math.random() * 0xffffffff))}>Vary</button>
        </span>
      </Row>
      <h4 className="custom-look-group">Face</h4>
      {FACE_CONTROLS.map((c) => <Slider key={c} id={"agent-face-" + c} label={FACE_CONTROL_NAMES[c]} value={look.face[c]} set={(v) => save(person, "face." + c, v)} />)}
      <h4 className="custom-look-group">Complexion</h4>
      <Pick id="agent-look-skin" label="Skin tone" value={appearance?.skin ?? ""} options={[["", "From seed"], ...SKIN_TONE_IDS.map((id) => [id, capital(id)] as const)]}
        set={(v) => editAgent(person.id, (agent) => { const next = withAppearance(agent.appearance, "skin", v); if (next) agent.appearance = next; else delete agent.appearance; })} />
      <Slider id="agent-look-shade" label="Shade" value={look.shade} set={(v) => save(person, "complexion.shade", v)} />
      <Slider id="agent-look-undertone" label="Undertone" value={look.undertone} set={(v) => save(person, "complexion.undertone", v)} />
      <h4 className="custom-look-group">Hair</h4>
      <Pick id="agent-look-cut" label="Hair cut" value={look.hairCut} options={HAIR_CUTS.map((id) => [id, HAIR_CUT_NAMES[id]] as const)} set={(v) => save(person, "hairCut", v)} />
      <Pick id="agent-look-hair-colour" label="Hair colour" value={appearance?.hairColor ?? ""} options={[["", "From seed"], ...HAIR_COLOR_IDS.map((id) => [id, capital(id)] as const)]}
        set={(v) => editAgent(person.id, (agent) => { const next = withAppearance(agent.appearance, "hairColor", v); if (next) agent.appearance = next; else delete agent.appearance; })} />
      <h4 className="custom-look-group">Body</h4>
      {BODY_CONTROLS.map((c) => <Slider key={c} id={"agent-body-" + c} label={BODY_CONTROL_NAMES[c]} value={look.body[c]} set={(v) => save(person, "body." + c, v)} />)}
      <h4 className="custom-look-group">Wardrobe</h4>
      {WEAR_ROWS.map(([slot, label]) => <Pick key={slot} id={"agent-wear-" + slot} label={label} value={worn(slot)} options={[["", "From seed"], ...colours]}
        set={(v) => save(person, "wear." + slot, v || undefined)} />)}
      <div className="ds-switches">
        {(["jacket", "hat"] as const).map((layer) => (
          <ToggleSwitch key={layer} label={"Wear " + layer} checked={look.layers.includes(layer)}
            onCheckedChange={(on) => save(person, "wear.layers", on ? [...new Set([...look.layers, layer])] : look.layers.filter((l) => l !== layer))} />
        ))}
      </div>
    </Card>
  );
}
