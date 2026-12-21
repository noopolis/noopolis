# @noopolis/ui

The Noopolis design system: design tokens, icons and React components built on Base UI. It knows no project
document, registry or world: features in `@noopolis/builder` compose these parts and never restyle them.

## Entries

| Import | Holds |
|---|---|
| `@noopolis/ui` | Plain helpers: icon outlines and painting, escaping, counts, tones, themes, canvas palettes, tooltips. No JSX, so plain Node loads it. |
| `@noopolis/ui/react` | Every React component. |
| `@noopolis/ui/tokens.css` | Every design token: colours, feature tints, type, space, radius, control and layer scales. |

## Folders

```
src/
  index.ts  react.ts     the two entries
  tokens/                colors.css, app-colors.css, world-colors.css, tokens.css, canvas-colors.ts, index.css
  icons/                 outlines (icons.ts) and the React icons (Icon.tsx)
  foundations/           text helpers, tones, themes, tooltips
  primitives/<Name>/     controls on Base UI: Action, Chip, CopyButton, Dialog, LinkButton, Menu, Segmented, Switch
  layout/<Name>/         Panel, RailTabs, Section, Card, Row, Settings
  display/<Name>/        DataTable, DocRow, DockCard, Empty, Equipment, Inventory, Kicker, Note, PresetCard, SkyArt
  forms/<Name>/          Field, InlineText, Select, CodeEditor
```

Each component folder holds `index.ts` (its public barrel), `<Name>.tsx`, the sub-components it is built from, its
own stylesheet when it has one, `store.ts` only when it keeps state, and its tests. Other folders import a component
through its `index.ts`; the builder imports only the package entries.

## Rules

- Every font size, weight, colour, space and radius is a token from `tokens/`. The builder's
  `styles/stylesheets.test.ts` rejects raw colours and type in any other stylesheet; `tokens/colors.test.ts` holds the
  colour roles to WCAG 2.2 AA and apart under simulated colour blindness.
- Every native select and checkbox in the app takes the shared look (`forms/Select`, `primitives/Switch`): a select
  matches the Dropdown, a checkbox is drawn as a toggle. Text is never smaller than 12px.
- The sample page shows every part: `pnpm --filter @noopolis/builder gallery`.
- The agent profile sidebar is the reference look: its sections, cards, rows and tabs are the canonical parts. The
  Add to sim panel's left rail is the canonical vertical tab list.
- No imports of other workspace packages (ESLint). Behaviour and keyboard handling come from Base UI.
- Strict TypeScript, files under 400 lines, tests beside the files they cover.
