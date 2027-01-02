// What is on a person's phone at a minute: whether it is in their hand, at their ear, held out to show someone or in a
// pocket, and which part of Moltnet it shows (the chats, one thread, a post in the Agora or a call). It is worked out from what
// the person does at home (home-day.ts, the same reading the street view acts on) and their seeded Moltnet, so the
// phone drawn in a hand and the sidebar's Phone tab read one state. Autonomous residents have no scripted calls.
import { cardOf, householdMeals, phoneInbox, seededDraw, type AgoraCard, type MoltnetInbox, type Person, type Society } from "@noopolis/model";
import { isMindControlled, mindSleepOverride, observedHomeRoom } from "./mind-home-spots.ts";
import { cityPlaces } from "./city-layout.ts";
import { homeActivity, type HomeActivity } from "./house-routines.ts";
import { cardLight } from "./moltnet-card.ts";

export type PhoneHold = "hand" | "ear" | "show" | "pocket";
export type PhoneView = "chats" | "thread" | "agora" | "call";
export interface PhoneScreen {
  person: string;
  /** What the person does now, as the street view reads it; undefined while away from home. */
  activity: HomeActivity | undefined;
  hold: PhoneHold;
  typing?: true;
  view: PhoneView;
  /** The room a thread or a call shows. */
  room?: string | undefined;
  /** The Agora post on screen, and its picture (or the meme held out to show). */
  post?: string | undefined;
  card?: AgoraCard | undefined;
  /** A colour for the room or post on screen, 0 to 4, and a pattern for its lines, 0 to 3. */
  tone: number;
  pattern: number;
  minute: number;
}

/** Whether a value read off a frame is a phone screen. */
export const isPhoneScreen = (value: unknown): value is PhoneScreen => !!value && typeof value === "object" && "person" in value &&
  "view" in value && "hold" in value && "tone" in value && "pattern" in value;

const HOLD: Partial<Record<HomeActivity, PhoneHold>> = { call: "ear", scroll: "hand", sofa: "hand", meme: "show" };
// A screen stays up this many minutes before the person moves on to another.
const DWELL = 6;

const places = new WeakMap<Society, ReturnType<typeof cityPlaces>["places"]>();
const meals = new WeakMap<Society, ReturnType<typeof householdMeals>>();

/** What a person at `place` does at `minute`: the activity the street view acts on at home, undefined elsewhere. */
export function phoneActivity(s: Society, personId: string, place: string | undefined, minute: number | undefined): HomeActivity | undefined {
  if (!place || minute === undefined) return undefined;
  let byId = places.get(s);
  if (!byId) places.set(s, byId = cityPlaces(s).places);
  const site = byId.get(place);
  if (site?.kind !== "house" || !site.members.some((p) => p.id === personId)) return undefined;
  if (isMindControlled(personId)) return mindSleepOverride(personId) ? "sleep" : observedHomeRoom(personId, place);
  let byHome = meals.get(s);
  if (!byHome) meals.set(s, byHome = householdMeals(s));
  return homeActivity(site, personId, minute, byHome.get(place), s.teams.find((t) => t.id === place)?.homeDay?.moments ?? []);
}

const toneOf = (key: string): number => Math.floor(seededDraw("phone-tone", key) * 5);
const patternOf = (key: string): number => Math.floor(seededDraw("phone-pattern", key) * 4);

/** The screen a person's phone shows at `minute`, given what they do now; `inbox` is their seeded Moltnet then. A meme
 * held out to show comes from their chats; a post in hand from the Agora. */
export function screenOf(inbox: MoltnetInbox, person: string, activity: HomeActivity | undefined, minute: number): PhoneScreen {
  const hold = (activity && HOLD[activity]) ?? "pocket", slot = Math.floor(minute / DWELL), draw = (key: string): number => seededDraw(person, `${key}/${slot}`);
  const base = { person, activity, hold, minute };
  const posts = inbox.agora.filter((post) => post.card);
  if (hold === "ear") {
    const calls = inbox.rooms.filter((room) => room.kind === "dm" && room.members.some((id) => id.startsWith("contact:")));
    const room = calls[Math.floor(seededDraw(person, `call/${Math.floor(minute / 30)}`) * calls.length)];
    return { ...base, view: "call", room: room?.id, tone: toneOf(room?.id ?? person), pattern: 0 };
  }
  if (hold === "show") {
    const meme = [...inbox.messages].reverse().map(cardOf).find((card) => card?.scene === "meme");
    const card = meme ?? { scene: "meme", minute, seed: Math.floor(draw("meme") * 1e9) };
    return { ...base, view: "agora", card, tone: toneOf(String(card.seed)), pattern: card.seed % 4 };
  }
  if (hold === "hand") {
    const pick = draw("view"), latest = posts.at(-1 - Math.floor(draw("post") * Math.min(3, posts.length)));
    const card = latest?.card;
    if (pick < .4 && latest && card) return { ...base, view: "agora", post: latest.id, card, tone: toneOf(latest.id), pattern: card.seed % 4 };
    const talked = [...new Set(inbox.messages.map((m) => m.target.id))];
    const room = talked[Math.floor(draw("room") * talked.length)];
    if (pick < .85 && room) return { ...base, view: "thread", room, tone: toneOf(room), pattern: patternOf(room) };
  }
  return { ...base, view: "chats", tone: toneOf(person), pattern: patternOf(person) };
}

const kept = new Map<string, PhoneScreen>();

/** A person's phone screen at `minute`, given what they do now. Kept per minute: the view asks it every frame. */
export function phoneScreen(s: Society, person: Person, activity: HomeActivity | undefined, minute: number, typing = false): PhoneScreen {
  const at = Math.floor(minute), key = `${s.id}|${person.id}|${activity}|${at}|${typing}`;
  const found = kept.get(key);
  if (found) return found;
  const screen: PhoneScreen = typing
    ? { person: person.id, activity, hold: "hand", typing: true, view: "chats", tone: toneOf(person.id), pattern: patternOf(person.id), minute: at }
    : screenOf(phoneInbox(s, person, at), person.id, activity, at);
  if (kept.size > 512) kept.clear();
  kept.set(key, screen);
  return screen;
}

/** A key that names everything the phone's picture shows, so a drawing can be shared between equal screens. */
export const screenPictureKey = (screen: PhoneScreen): string =>
  `${screen.view}/${screen.tone}/${screen.pattern}` + (screen.card ? `/${screen.card.scene}/${screen.card.seed}/${cardLight(screen.card.minute)}` : "");
