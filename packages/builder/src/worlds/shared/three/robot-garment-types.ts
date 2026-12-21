// The shapes of a garment cut and its period trims. A leaf file: robot-garments.ts and robot-garments-period.ts both import it,
// so neither imports the other for a type.
import type { Material } from "./city-mesh.ts";

// What one outfit wears. Colours are the cloth's own; clothes are not tinted by the robot's enamel.
export interface Cut {
  // Upper body: a close shirt or tunic, and whether its sleeves reach the wrist.
  top?: Material;
  long?: boolean;
  // Below the waist: a hem at this height (knee .24, ankle .07) for tunics, robes and gowns, or trousers.
  skirt?: Material;
  hem?: number;
  trousers?: Material;
  // Trousers cut above the knee.
  shorts?: boolean;
  belt?: Material;
  // A toga's sash from the left shoulder across the chest, a drape over the left arm and an optional border.
  toga?: Material;
  border?: Material;
  // A mantle over the shoulders and back (palla, cloak), falling to this height.
  mantle?: Material;
  mantleHem?: number;
  // A shirt front and tie, a collar band, a badge.
  shirt?: Material;
  tie?: Material;
  collar?: Material;
  badge?: Material;
  sandals?: boolean;
  bucket?: boolean;
  // Trims of Roman dress of the period (robot-garments-period.ts).
  period?: PeriodTrim;
}

// What a Cut cannot say: trims drawn on top of the tunic.
export interface PeriodTrim {
  // A vertical stripe pair down the front (clavus): the mark of rank.
  clavus?: Material;
  // A leather apron over the front of the tunic.
  apron?: Material;
  // The amulet of a free-born child.
  bulla?: Material;
  // A wide belt worn without a tunic (the gladiator's balteus).
  loinBelt?: Material;
  greaves?: Material;
  // A sleeve of leather and metal on one arm (manica), a plate over one shoulder (galerus).
  armGuard?: Material;
  shoulderGuard?: Material;
  // Hobnailed army sandals with straps up the shin.
  caligae?: boolean;
}
