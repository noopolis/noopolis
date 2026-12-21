import * as React from "react";
import { iconPaths, type IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";
import { Group, Item } from "./parts.tsx";

const colors: readonly (readonly [string, readonly string[]])[] = [
  ["Surfaces", ["surface-base", "surface-chrome", "surface-panel", "surface-raised", "surface-hover", "well", "soft"]],
  ["Text", ["text-strong", "text-muted", "text-faint", "text-on-accent"]],
  ["Lines", ["line-subtle", "line-control", "accent-line", "focus-ring"]],
  ["Accent and brand", ["accent", "accent-hover", "brand", "brand-fill", "brand-ink", "brand-soft"]],
  ["Status", ["positive", "negative", "warning", "info", "error-surface", "error-line"]],
  ["Groups", ["group-blue", "group-coral", "group-green", "group-gold"]],
  ["Data series", ["series-1", "series-2", "series-3", "series-4", "series-5", "series-6", "series-7"]],
];
const sizes = ["sm", "md", "lg", "xl", "2xl"] as const;
const weights = ["regular", "medium", "strong", "heavy"] as const;
const spaces = ["1", "2", "3", "4", "5", "6", "8", "10"] as const;
const radii = ["xs", "sm", "md", "lg", "pill"] as const;
const glass = [["glass", "Panels and docks"], ["glass-strong", "Menus and popovers"], ["surface-panel", "Solid, for comparison"]] as const;
const icons = Object.keys(iconPaths) as IconName[];

// Colours, type, space, radius and icons: the tokens every part is built from.
export function Foundations(): React.JSX.Element {
  return (
    <>
      <Group id="colors" title="Colours" intro="Semantic roles from tokens/colors.css. Parts use roles, never raw colours.">
        {colors.map(([name, roles]) => (
          <Item key={name} label={name}>
            <div className="gallery-swatches">
              {roles.map((role) => <span key={role} className="gallery-swatch"><i style={{ background: `var(--${role})` }} />--{role}</span>)}
            </div>
          </Item>
        ))}
      </Group>
      <Group id="type" title="Type" intro="12px is the smallest size anywhere. Body and labels are 14px.">
        <Item label="Sizes (--text-*)">
          <div className="gallery-stack">{sizes.map((size) => <span key={size} style={{ fontSize: `var(--text-${size})` }}>--text-{size} The quick brown fox</span>)}</div>
        </Item>
        <Item label="Weights (--weight-*)">
          <div className="gallery-stack">{weights.map((weight) => <span key={weight} style={{ fontWeight: `var(--weight-${weight})` }}>--weight-{weight} The quick brown fox</span>)}</div>
        </Item>
      </Group>
      <Group id="space" title="Space and corners">
        <Item label="Space (--space-*)">
          <div className="gallery-stack">{spaces.map((space) => <span key={space} className="gallery-bar"><i style={{ width: `var(--space-${space})` }} />--space-{space}</span>)}</div>
        </Item>
        <Item label="Corners (--radius-*)">
          <div className="gallery-wrap">{radii.map((radius) => <span key={radius} className="gallery-radius" style={{ borderRadius: `var(--radius-${radius})` }}>{radius}</span>)}</div>
        </Item>
      </Group>
      <Group id="glass" title="Glass" stage intro="Floating panels are glass over the world: a see-through fill, a blur and a thin light edge.">
        {glass.map(([fill, label]) => (
          <div key={fill} className="gallery-glass" style={{ background: `var(--${fill})` }}><strong>--{fill}</strong><span>{label}</span></div>
        ))}
      </Group>
      <Group id="icons" title={`Icons (${icons.length})`}>
        <div className="gallery-icons">{icons.map((name) => <span key={name}><Icon name={name} />{name}</span>)}</div>
      </Group>
    </>
  );
}
