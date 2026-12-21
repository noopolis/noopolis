// The garment sets of Pompeii in AD 79, by role and means (a skin opts in with `characters.period`). Looks only.
// Each id names one cut the engine draws (robot-garments-period.ts). Every cut here is RECONSTRUCTED from the general
// record of Roman dress (garment types known from wall paintings, sculpture and army equipment), not from a single
// excavated find at Pompeii; no page of a source was checked for any one cut. Colours are reconstructed too. The notes
// below give each cut's basis. Who wears what in the anonymous crowd is a reconstructed share, not a count.
export const romanPeriodOutfits = [
  // A free man of small means: coarse short tunic, rope belt. Basis: the tunica of the common man.
  "tunica-poor",
  // A citizen or freedman: dyed knee-length belted tunic with a narrow stripe (clavus). Basis: tunica with angustus clavus.
  "tunica-citizen",
  // A child: short light tunic and the bulla amulet worn by free-born children. Basis: tunica puerilis with bulla.
  "tunica-puer",
  // A slave: undyed coarse short tunic, no colour on the belt. Basis: tunica servilis.
  "tunica-servus",
  // A worker: short tunic with a leather apron and bare forearms. Basis: artisans on Pompeian wall paintings and reliefs.
  "tunica-opifex",
  // A woman of the working households: ankle-length tunic, girded under the breast, a head cloth. Basis: tunica talaris.
  "tunica-femina",
  // A priest or acolyte of Isis: white linen, long. Basis: Isiac priests in the Herculaneum and Pompeii paintings.
  "sacerdos-linen",
  // A soldier: red-brown tunic, belt, sagum cloak, hobnailed caligae, bronze helmet. Basis: Roman army equipment of the 1st century AD.
  "miles-sagum",
  // An actor: long-sleeved bright tunic with a pallium and soft shoes. Basis: stage dress shown in the Pompeian mosaics of actors.
  "histrio",
  // A Thracian gladiator: loincloth, belt, arm guard, greaves, crested helmet. Basis: the gladiator armour of the Pompeian barracks finds.
  "gladiator-thraex",
  // A retiarius: loincloth, belt, shoulder guard and arm guard, no helmet. Basis: the same finds and the Pompeian graffiti.
  "gladiator-retiarius",
] as const;
export type RomanPeriodOutfit = (typeof romanPeriodOutfits)[number];

/** The outfits that are Roman dress of the period: the ones above plus the older Roman ids. Never modern. */
export const romanDressIds: readonly string[] = [
  ...romanPeriodOutfits, "tunic", "toga", "toga-praetexta", "magistrate-toga", "stola-palla", "worker-cloak", "vigiles-kit",
];
/** Outfit ids that are modern dress. A skin that sets `characters.period` never gives these out. */
export const modernDressIds: readonly string[] = ["plain", "casual", "police-uniform", "suit", "judge-robe"];
