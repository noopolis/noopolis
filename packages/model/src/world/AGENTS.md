# src/world

The three independent world axes and the normalized world graph. DOM-free, like the rest of the model.

| File | Holds |
|---|---|
| `layouts.ts` | The layout registry (`layoutRegistry`, `knownLayout`, `layoutEngine`, `isStreetLayout`): physical morphology per engine, joined with registry `layout` entries by `createLayoutCatalog`. |
| `blueprints.ts` | The blueprint registry (`blueprintRegistry`, `knownBlueprint`): one-click presets bundling a layout, a skin and optionally a behavior, joined with registry `blueprint` entries by `createBlueprintCatalog`. |
| `axes.ts` | Resolution (`resolvedLayout`, `resolvedSkin`, `resolvedArtSet`, `resolvedBehavior`, `sceneLayout`, `chosenSkin`) and one-axis edits (`setSkin`, `setLayout`, `applyBlueprint`, `setDistrictOverride`). |
| `districts.ts` | Districts, places and corridors: realm defaults, place ids and `checkWorldAxes`, which `validateSociety` runs. |
| `cities.ts` | A real city's configuration schema (`cityDefinitionSchema`, `parseCityDefinition`, docs/cities.md) and the projection every city shares (`cityProjection`, `CITY_UNIT`). |
| `city-areas.ts` | A city's GeoJSON areas (`parseCityAreas`, `projectAreas`) and the plane helpers areas need (`insideRing`, `polygonCentre`). |
| `corridors.ts` | The open corridor class registry (`corridorRegistry`, `createCorridorRegistry`): each class's network, width and the modes that physically fit (`fits`), and `navigationCorridorClasses`, which reads the classes a navigation graph's sections name. |

## Rules

- A skin is looks only; its art set is the one look axis. A layout never chooses looks; a skin never pins a layout.
- `setSkin` touches only the skin, `setLayout` only the layout (the skin only when its engine cannot draw the layout),
  and `applyBlueprint` is the one edit that sets both.
- `sceneArchitecture` and `dressedArchitecture` are deprecated pass-throughs to the skin's art set for street
  engine callers; new code reads `resolvedArtSet`.
- A corridor class id is the edge surface string the layout already writes. `fits` is physical: a behavior's
  corridor rules (`effectiveCorridorRule` in `../behavior/`) narrow it and never widen it; a skin only paints it.
- `applyBlueprint` swaps a behavior only while the node runs by none or by the previous preset's; a chosen one stays.
- Rules here and registry entries must agree: the catalogs throw when an entry's engine or bundle differs.
