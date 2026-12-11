// One attached bundle's params as a form (TOOLS_DESIGN.md section 6): rules text, spots and signs one per line, a menu
// of rows, staff picked from the society's people, networks. Each field saves when it changes or loses focus.
import * as React from "react";
import { bundleParams, GOODS_USES, networkRecipes, type Bundle, type AttachedBundle, type MenuRow, type NetworkRecipe, type ParamField, type ParamValue, type Person } from "@noopolis/model";
import { Icon, InlineText, LinkButton, Row } from "@noopolis/ui/react";

type Commit = (name: string, value: ParamValue) => void;

function DraftArea({ label, value, onCommit, rows }: { label: string; value: string; onCommit: (next: string) => void; rows: number }): React.JSX.Element {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  return <textarea className="ds-inline bundle-area" aria-label={label} rows={rows} value={draft}
    onChange={(event) => setDraft(event.target.value)} onBlur={() => { if (draft !== value) onCommit(draft); }} />;
}

/** A menu row with its use set, or without one ("keep": the item is not used up). */
const withUse = (row: MenuRow, use: string): MenuRow => {
  const out: MenuRow = { item: row.item, price: row.price };
  const known = GOODS_USES.find((entry) => entry === use);
  if (known) out.use = known;
  return out;
};

function MenuRows({ label, rows, onCommit }: { label: string; rows: MenuRow[]; onCommit: (next: MenuRow[]) => void }): React.JSX.Element {
  const change = (index: number, patch: Partial<MenuRow>): void => onCommit(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div className="bundle-menu" role="group" aria-label={label}>
      {rows.map((row, index) => (
        <div key={index} className="bundle-menu-row">
          <InlineText label={label + " item " + (index + 1)} value={row.item} required onCommit={(item) => change(index, { item })} />
          <input className="ds-inline" type="number" min={0} step={0.5} aria-label={label + " price " + (index + 1)} value={row.price}
            onChange={(event) => change(index, { price: Math.max(0, Number(event.target.value) || 0) })} />
          <select className="ds-inline" aria-label={label + " use " + (index + 1)} value={row.use ?? ""}
            onChange={(event) => onCommit(rows.map((r, i) => (i === index ? withUse(r, event.target.value) : r)))}>
            <option value="">keep</option>
            {GOODS_USES.map((use) => <option key={use} value={use}>{use}</option>)}
          </select>
          <button type="button" className="icon-btn" aria-label={"Remove " + row.item} onClick={() => onCommit(rows.filter((_, i) => i !== index))}><Icon name="x" /></button>
        </div>
      ))}
      <LinkButton icon="plus" onClick={() => onCommit([...rows, { item: "new item", price: 1 }])}>Add a row</LinkButton>
    </div>
  );
}

function Field({ name, field, value, people, recipes, onCommit }: {
  name: string; field: ParamField; value: ParamValue | undefined; people: readonly Person[]; recipes: readonly NetworkRecipe[]; onCommit: Commit;
}): React.JSX.Element {
  const list = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
  switch (field.type) {
    case "text":
      return field.long
        ? <Row label={field.label}><DraftArea label={field.label} rows={3} value={typeof value === "string" ? value : ""} onCommit={(next) => onCommit(name, next.trim())} /></Row>
        : <Row label={field.label}><InlineText label={field.label} value={typeof value === "string" ? value : ""} onCommit={(next) => onCommit(name, next)} /></Row>;
    case "number":
      return (
        <Row label={field.label}>
          <input className="ds-inline" type="number" aria-label={field.label} value={typeof value === "number" ? value : field.default}
            {...(field.min !== undefined && { min: field.min })} {...(field.max !== undefined && { max: field.max })} step={field.step ?? 1}
            onChange={(event) => {
              const n = Number(event.target.value);
              if (Number.isFinite(n)) onCommit(name, Math.min(field.max ?? n, Math.max(field.min ?? n, n)));
            }} />
        </Row>
      );
    case "list":
      return <Row label={field.label} hint="One per line."><DraftArea label={field.label} rows={2} value={list.join("\n")} onCommit={(next) => onCommit(name, next.split("\n").map((line) => line.trim()).filter(Boolean))} /></Row>;
    case "people":
      return (
        <Row label={field.label} hint={list.length ? undefined : "Nobody picked: the people who work here are staff."}>
          <div className="bundle-checks" role="group" aria-label={field.label}>
            {people.map((person) => (
              <label key={person.id} className="choice">
                <input type="checkbox" checked={list.includes(person.id)}
                  onChange={(event) => onCommit(name, event.target.checked ? [...list, person.id] : list.filter((id) => id !== person.id))} />
                {person.name}
              </label>
            ))}
          </div>
        </Row>
      );
    case "choice":
      return (
        <Row label={field.label}>
          <select className="ds-inline" aria-label={field.label} value={String(value)} onChange={(event) => onCommit(name, event.target.value)}>
            {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </Row>
      );
    case "menu":
      return <Row label={field.label}><MenuRows label={field.label} rows={Array.isArray(value) ? value.filter((row): row is MenuRow => typeof row === "object") : []} onCommit={(rows) => onCommit(name, rows)} /></Row>;
    case "networks":
      return (
        <Row label={field.label}>
          <div className="bundle-checks" role="group" aria-label={field.label}>
            {recipes.map((recipe) => (
              <label key={recipe} className="choice">
                <input type="checkbox" checked={list.includes(recipe)}
                  onChange={(event) => onCommit(name, event.target.checked ? [...list, recipe] : list.filter((id) => id !== recipe))} />
                {networkRecipes[recipe].name}
              </label>
            ))}
          </div>
        </Row>
      );
  }
}

/** The params form of one attached bundle. */
export function BundleParams({ bundle, attached, people, recipes, onChange }: {
  bundle: Bundle; attached: AttachedBundle; people: readonly Person[]; recipes: readonly NetworkRecipe[]; onChange: (params: Record<string, ParamValue>) => void;
}): React.JSX.Element | null {
  const fields = Object.entries(bundle.params ?? {});
  if (!fields.length) return null;
  const values = bundleParams(bundle, attached);
  return (
    <>
      {fields.map(([name, field]) => (
        <Field key={name} name={name} field={field} value={values[name]} people={people} recipes={recipes}
          onCommit={(key, value) => onChange({ ...attached.params, [key]: value })} />
      ))}
    </>
  );
}
