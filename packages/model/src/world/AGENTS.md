# src/world

The three independent world axes and the normalized world graph. DOM-free, like the rest of the model.

| File | Holds |
|---|---|
| `layouts.ts` | The layout registry (`layoutRegistry`, `knownLayout`, `layoutEngine`, `isStreetLayout`): physical morphology per engine, joined with registry `layout` entries by `createLayoutCatalog`. |
| `blueprints.ts` | The blueprint registry (`blueprintRegistry`, `knownBlueprint`): one-click presets bundling a layout, a skin and optionally a behavior, joined with registry `blueprint` entries by `createBlueprintCatalog`. |
| `axes.ts` | Resolution (`resolvedLayout`, `resolvedSkin`, `resolvedArtSet`, `resolvedBehavior`, `sceneLayout`, `chosenSkin`) and one-axis edits (`setSkin`, `setLayout`, `applyBlueprint`, `setDistrictOverride`). |
| `districts.ts` | Districts, places and corridors: realm defaults, place ids and `checkWorldAxes`, which `validateSociety` runs. |

## Rules

- A skin is looks only; its art set is the one look axis. A layout never chooses looks; a skin never pins a layout.
- `setSkin` touches only the skin, `setLayout` only the layout (the skin only when its engine cannot draw the layout),
  and `applyBlueprint` is the one edit that sets both.
- `sceneArchitecture` and `dressedArchitecture` are deprecated pass-throughs to the skin's art set for street
  engine callers; new code reads `resolvedArtSet`.
- Rules here and registry entries must agree: the catalogs throw when an entry's engine or bundle differs.
