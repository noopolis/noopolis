import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Equipment, type EquipmentSlot } from "./Equipment.tsx";

const slots: EquipmentSlot[] = [
  { id: "head", label: "Head", area: "head", icon: "hat", value: "hat", choices: [{ value: "hat", label: "Hat", icon: "hat" }] },
  { id: "feet", label: "Feet", area: "feet", icon: "boot", choices: [{ value: "boots", label: "Boots", icon: "boot" }] },
];
const draw = (readOnly?: boolean): string => renderToStaticMarkup(React.createElement(Equipment, { label: "Outfit", slots, onPick: () => undefined, onClear: () => undefined, readOnly }));

describe("Equipment", () => {
  it("marks every tile as one that opens a menu, with a quiet pen and a hint", () => {
    const html = draw();
    expect(html.match(/ds-equipment-edit/g)).toHaveLength(2);
    expect(html).toContain('title="Head: Hat. Click to change."');
    expect(html).toContain('title="Feet: empty. Click to change."');
  });

  it("shows a read-only doll with no menus and no pen", () => {
    const html = draw(true);
    expect(html).not.toContain("ds-equipment-edit");
    expect(html).not.toContain("<button");
    expect(html).toContain('aria-label="Head: Hat"');
  });
});
