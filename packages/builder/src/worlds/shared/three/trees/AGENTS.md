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

## Grown trees (Detailed look)

`grown/<kind>.glb` holds three skeletons and their twigs, `grown/foliage.ktx2` the pictures (a layer each: twigs with leaves,
bark, and the whole tree from four sides and from above for the distance). `city-grown-trees.ts` names the layers of a kind.
The skeletons grow by space colonization (Runions 2007) from the measurements in `blender/crowns_grow.py`.
The leaves and barks are CC0 scans of [ambientCG](https://ambientcg.com) (1K PNG), each unpacked in a folder of its name:

| Kind | Leaves | Bark |
|---|---|---|
| elm | LeafSet014 | Bark001 |
| linden | LeafSet004 | Bark012 |
| plane | LeafSet010 | Bark009 |
| cherry, blossom | LeafSet014, the picture of the elm; flowers drawn by `flower()` and `cluster()` | Bark012, the picture of the linden |
| chestnut | LeafSet022 | Bark012, the picture of the linden |
| oak | LeafSet016 | Bark001, the picture of the elm |
| maple | LeafSet010, the picture of the plane | Bark001, the picture of the elm |
| beech, ash, robinia | LeafSet014, the picture of the elm | the pictures of the linden and the elm |
| birch | LeafSet014 | drawn by `birch()`, its furrows from Bark001 |

From packages/builder, with numpy, scipy, Pillow and Basis Universal 2.50 on PATH:

```sh
python3 blender/build_crowns.py /path/to/scans src/worlds/shared/three/trees/grown elm,linden,plane,cherry,chestnut,oak,birch
```

After the kinds come `BOUGHS`: whole boughs of elm, linden and oak for tall and farther trees, and the half grown leaves of
April that all kinds wear. `GROWN_KINDS` says how many metres each picture shows, so a leaf keeps its size on every tree.

The build also leaves the layers as l*.png beside its results. Do not commit those. A new kind needs its measurements,
its row here, and its layers and bark length in `GROWN_KINDS`.
