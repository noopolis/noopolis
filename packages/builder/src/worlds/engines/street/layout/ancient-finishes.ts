// A city's construction traditions. New cities may share a profile and opt into different street details.
export interface AncientFinishes {
  profile: 1 | 2 | 3;
  cartGaugeM?: number;
  lavaFootStreets?: readonly string[];
}

const finishes: Readonly<Record<string, AncientFinishes>> = {
  rome: { profile: 1 },
  athens: { profile: 2 },
  pompeii: { profile: 3, cartGaugeM: 1.35, lavaFootStreets: ["Via Marina", "Via dell'Abbondanza", "Via del Foro"] },
};

export const ancientFinishes = (city: string): AncientFinishes | undefined => finishes[city];
