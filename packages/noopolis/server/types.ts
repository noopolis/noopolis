// The parts of a builder design the CLI reads. The builder validates the full shape.
export interface Person {
  id: string;
  name: string;
  role?: string;
  teamIds?: string[];
  instructions?: string;
  [field: string]: unknown;
}

export interface Team {
  id: string;
  name: string;
  parentId?: string | null;
  leadId?: string | null;
  [field: string]: unknown;
}

export interface Society {
  id: string;
  name: string;
  projectType?: string;
  rootGroupId?: string;
  sceneRenderer?: string;
  teams: Team[];
  people: Person[];
  [field: string]: unknown;
}

/** A Moltnet room declared by a native companion Spawnfile. */
export interface Outlet {
  teamId: string;
  network: string;
  room: string;
  visibility: string;
  publicRead?: boolean;
  writePolicy?: string;
  members?: string[];
}
