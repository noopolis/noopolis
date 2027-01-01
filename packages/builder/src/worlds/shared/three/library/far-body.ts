// The body of a Roman who is less than three pixels tall: a dozen triangles between corners of their smallest size, which
// has 44. A full house seen from the air shows 25,000 people at that size.
import { SHAPE_WIDTH, type LibraryPerson, type PeopleData, type Range } from "./pack.ts";

/** The corners of such a body, three a triangle. */
export const FAR_CORNERS = 36;
/** How much larger it is drawn: so few triangles cover a little less, and a whole stand would turn 4 percent darker. */
export const FAR_GROWN = 1.02;

/** Which corners of the smallest size, a byte each. They are the ones that change cover, colour, skin, hair and arms the
 *  least over the motions of a seat, seen from all sides. The seated size has the same corners in the same order. */
const PICKED: Readonly<Record<string, string>> = {
  "toga-1": "SxQgJgcyMzQUYTcARSZHSEl5Tk9QXV5fZmdoaVVFS3N0eDZ5",
  "toga-2": "AjARHkkgSygpMzQHOTo7PDA+RUkuTk9QVFVWaWprQXN0Tnl6",
  "toga-3": "BFggJwEpBAFYLUwjUVJTVFVuQ1hZWltcXV5fZmdob3BxgSmD",
  "toga-4": "QhEULDQ1OTo7bS5HSElKUVJTDlplZmdoaWprYEJadXZ3fn+A",
  "toga-5": "TwEIMBwdOSglMzQ1QkNEUVIiU1UBXV5fYAJiYyVlU21ufg+A",
  "toga-6": "TgIAMDEyP0BxRUYNJzszViZQVFVWNlsLY2RleHl6e1t9hFuG",
  "toga-7": "Mw0HISYsMDEyVjc4LD0HSGtKdwRNO3dQIQBWVmsAI05ib3Bx",
  "toga-8": "PBACHzE+MzQLNjcLSGslYFVWWj5SXV5SUmBlZmdoLQt0gYKD",
  "toga-9": "PSIjLS4vMzQ1P0BBQkNEAjNKSyZoaWprbG1uM2EfgYIBJoiJ",
  "toga-10": "SwEjMDEyOToKQiYgLE9QVElWV0lZXV5fYGFibzJxe3x9hIWG",
  "toga-11": "GyodHiIgJCECMExNTjBQME5WY2RlTmoBbDhHb3BxdXY8ezx9",
  "toga-12": "G0IdJAAmIToQbS4/Qms1Tk8/VFJWV1hZXV5fY21lbG1udVJ3",
  "palla-1": "LgMKLgYjIissMAMyQQoiTk8iV1hZYCJiY2ZlR2lodXZHe3x9",
  "palla-2": "LQcXTCYANjE4PBdES0xNV155TW5lZjFoAChEMXBkcm50fn+A",
  "palla-3": "LgcIHi0hAUoxPD0+SElKS0xNXV5fbG15b3BxcnN0aSoBe3wz",
  "palla-4": "EjQKJg00NgEvNC04Tk8tVCdWV0dZXV5HJ0EPJ0FobHFOf4Jx",
  "dress-1": "EAEoHh8BAVUmISQsCTcvR0w5Ti87VVIoYGE5cn05eHl6e3x9",
  "dress-2": "JWkWFDo0LTQvQkNEKywkK1IvKxRfL206b3BxL2NSgYKDhIUd",
  "dress-3": "AEoNJAEmCDQvCkU7RUYBJUxCdy4IQlslLmdbQnN0Qnx9gYKD",
  "dress-4": "bC0RACggIQImbC0yNjd3cSIpIiEHSUx3VzgKeHl6e3x9JVB8",
  "belted-1": "IhBnISIjJygpOytiATQRORFZB0ZHZztNMVwjRXZee3x9fn+A",
  "belted-2": "IAQsJygiPEgnQkNEKw9NZyxeXFhZKnQuZXANdQ9nfn+AgYKD",
  "belted-3": "aBAIJAiFJissMC0uPD0+OWVBgH9HLlJTOVtcdWV3e3xlfn+A",
  "work-1": "T24RJDQUJygpKissMDEyNipWRUYNOlgNWltNbEVuQ3l6hIWG",
  "work-2": "bg0AACoGJAMmKissMEEyP0BBDV5fZmcxaWprdXZ3KkF8Z4KD",
  "elder-1": "NABwJCITKissMzQ1Tz0+QkMOLTdpcnN0eHV6e3V9fn+AhIWG",
  "elder-2": "Sw4WMSQpMS4vOW5QRUYKTk9QV1gBdVtcbG2ALXVxeHl6e3x9",
  "elder-3": "XA0QKlYsLS4vOTo7RUYBTQAWaRYkcnN0dXY5eyZ9fn+AgYCD",
  "elder-4": "I1MBJAgAJygpFDMvSC9KQkxNVzhZWltcaUNrWG1CTXN0TIKD",
  "belted-4": "ISgIICUEMG0yP0BBRUYCS0xNUVJTVFVWbG1uA3YteHlRfn+A",
  "work-3": "IysRIUsjVSsCVUMiTj4GUREEVGsLRC1fbAtgcnN0YGJVgYKD",
  "palla-5": "XB8LLSYlRy4vUTEySiQGS0VNOWdxYGFiYzllOXZ3eHknhIVE",
  "dress-5": "BR4kCiteATQ1JA06JCYnJkkKY08laydWT39idRCCeHl6e3x9",
};

/** The same people with that body behind their shapes, standing and seated. Whoever has no pick keeps the smallest size. */
export function withFar(data: PeopleData): PeopleData {
  const picks = data.persons.map(({ id }) => Uint8Array.from(atob(PICKED[id.replace("roman-", "")] ?? ""), (c) => c.charCodeAt(0)));
  let end = data.corners;
  const corners = end + picks.reduce((all, { length }) => all + 2 * length, 0), shape = new Uint32Array(Math.ceil(corners * 2 / SHAPE_WIDTH) * SHAPE_WIDTH * 4);
  shape.set(data.shape.subarray(0, end * 8));
  const lay = ([first]: Range, pick: Uint8Array): Range => {
    for (const corner of pick) shape.set(data.shape.subarray((first + corner) * 8, (first + corner + 1) * 8), end++ * 8);
    return [end - pick.length, pick.length];
  };
  const persons = data.persons.map((p, i): LibraryPerson => picks[i]!.length ? { ...p, far: [lay(p.levels[3], picks[i]!), lay((p.seats ?? p.levels)[3], picks[i]!)] } : p);
  return { ...data, corners, shape, persons };
}
