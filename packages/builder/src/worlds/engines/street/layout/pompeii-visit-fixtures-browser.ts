type Fixtures = ReturnType<typeof import("./pompeii-visit-fixtures.ts").pompeiiVisitFixtures>;

let ready: Fixtures | undefined;

export async function loadPompeiiVisitFixtures(): Promise<void> {
  const { pompeiiVisitFixtures } = await import("./pompeii-visit-fixtures.ts");
  ready = pompeiiVisitFixtures();
}

export function pompeiiVisitFixtures(): Fixtures {
  if (!ready) throw Error("Load Pompeii before opening its buildings.");
  return ready;
}
