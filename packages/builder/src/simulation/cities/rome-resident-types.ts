// The form of a household of Imperial Rome and of the people in it.

// S: senator/magistrate, C: client, M: merchant/artisan, P: priest, V: vigiles, F: freedman/slave, N: nocturnal carter.
export type Stratum = "S" | "C" | "M" | "P" | "V" | "F" | "N";

export interface RomanResident {
  id?: string;
  name: string;
  stratum: Stratum;
  role: string;
  place: string;
  mode: "Walk" | "Horse" | "Cart" | "Boat";
  trait: string;
  civicRole: "consul" | "senator" | "praetor" | "aedile" | "vigil" | "civis";
  patronHome?: string;
  fountain?: string;
  baths?: boolean;
  shift?: [string, string];
}

export interface RomanHousehold {
  id: string;
  name: string;
  district: string;
  address: string;
  kind: "domus" | "insula";
  members: RomanResident[];
}
