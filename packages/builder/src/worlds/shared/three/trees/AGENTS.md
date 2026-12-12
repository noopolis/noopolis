# Tree models

Each GLB holds variants 0 to 2 for a city tree kind. Keep model names in sync with the register.

The five most frequent named Amsterdam groups use [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree)
at d3cfc7a03ee77707db04beb3019f503afd46ce6f (MIT, see ProcThreeTree.LICENSE).
The register groups by genus and growth form. The corresponding library presets are American Elm,
American Sycamore (plane), Small-leaved Lime (linden), Sugar Maple and Apple Tree (blossom).
The other trees come from the builder's Blender tree script.

From packages/builder, run the following with a checkout at that revision, three 0.187.0 installed
in it, Python 3 and Basis Universal 2.50 on PATH. The generator is an offline input only.

```sh
node --conditions=noopolis-source scripts/city-map-bake-tree-models.ts /path/to/ProcThreeTree
```

This rebuilds the five GLBs and all layers of crowns.ktx2. Each kind has a side and overhead
view for each seed, then a leaf mask. Rebuild the atlas after any change to a tree model.
