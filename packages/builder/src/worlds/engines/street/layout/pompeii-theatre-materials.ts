// Reusable sourced Pompeii material palette for the Large Theatre (VIII.7.20), built directly on
// shared/layout/ancient-paint.ts (18 production finishes) and skin-pompeii-materials.ts.
// Using explicit AncientPaint tokens guarantees identical material rendering in isolated inspection and full city views.
// Sources: Mau 1899 ch. XXI (public domain); Pompeii Park Guide p.113 (facts); docs/cities/pompeii/colours.md.
import { ancientPaint, type AncientPaint } from "../../../shared/layout/index.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

export const THEATRE_MAT = {
  // Nocera grey tuff ashlar outer drum, parodos portals, wing walls and retaining plinth.
  greyTuff: ancientPaint("greyTuff", C.tuff),
  // Darker tuff / yellow tuff for blind-arcade recesses and west parodos satyr keystone.
  tuffRecess: ancientPaint("yellowTuff", C.tuffDark),
  // Opus incertum structural masonry: reveals, stair substructures, rear postscaenium perimeter.
  incertum: ancientPaint("incertum", "#8d806c"),
  // AD 63-79 latericium brick-faced work on the scaenae frons, hyposcaenium and rear piers.
  brick: ancientPaint("latericium", C.brick),
  brickDark: ancientPaint("latericium", C.brickDark),
  // Augustan white marble: orchestra, ima and media cavea seats, tribunalia, architect's plaque, stage pilasters.
  marble: ancientPaint("whiteMarble", C.marble),
  marbleShade: ancientPaint("whiteMarble", C.marbleShade),
  // Coloured marble trim for scaenae frons door surrounds and cornice accents.
  colouredMarble: ancientPaint("colouredMarble", "#cbbba4"),
  // Dressed limestone / travertine: rim coping, string courses, wall caps, crypta and parodos floors.
  limestone: ancientPaint("limestone", C.travertine),
  // Porous local Sarno limestone: diazoma, summa cavea benches, cavea stairs and outside stair treads.
  sarno: ancientPaint("sarno", C.limestone),
  // Lime plaster (tectorium): crypta and parodos barrel vaults, inner rim backing, postscaenium interior.
  plaster: ancientPaint("plaster", C.plaster),
  // Waterproof crushed-tile cocciopesto screed in the postscaenium backstage corridor.
  cocciopesto: ancientPaint("cocciopesto", "#b68570"),
  // Terracotta coping and cornice tiles along the scaenae frons and postscaenium roof.
  terracotta: ancientPaint("terracotta", C.terracotta),
  // Vesuvian basalt mast socket blocks along the inner rim (Mau p.144).
  basalt: ancientPaint("basalt", C.basalt),
  basaltDark: ancientPaint("basalt", "#383430"),
  // Roman joinery: wooden pulpitum stage deck, recessed backstage doors, velarium masts, prop chests.
  timber: ancientPaint("timber", C.wood),
  timberDark: ancientPaint("timber", C.timber),
  // Bronze stage footlights in cutaway interior.
  bronze: ancientPaint("bronze", C.bronze),
} as const satisfies Record<string, AncientPaint>;
