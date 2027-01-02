// Every version names its rules. A number is only a name: nothing may compare two versions, a later join can switch on any older rule.
const talk = [7, 8, 9, 10, 11], day = [12, 13, 14, 15, 16, 17], rhythm = [18, 19, 30];
/** 35 choose what to say from own facts. 36 say worries and thoughts of the own life. 37 word it as the own voice sheet says, and without one tell no memory or aim in its written form.
 * 38 remember the whole day what was said and asked and to whom: a thing comes back only when it changed, and a worn line gives way to silence.
 * 41 somebody who begins to speak in the same moment as the other may break off, by own choice.
 * 39 spoken forms: "the shop" and an hour to the quarter in a plan, a child's own wordings, no name of an aim in "I'm ...", and a question only where it fits.
 * 52 an answer answers: a written reply of the own sheet comes first, a reply fits the kind of the heard line, a sheet line opens a talk only while its cause holds, and no sentence names a task.
 * 58 once in a meeting: at a till and at a visit nobody gives the same kind of wish, thanks or goodbye twice, and nobody repeats the words just heard.
 * 59 more to say: a second meal, book or film of a day is a new occasion for a word, and in a quiet moment at home somebody may say a thing that is true on any day.
 * 60 talk in light acts: an act that leaves the head free costs a word nothing, and somebody in such an act looks up when another person near starts or ends something or comes in. */
const talking = { 35: "talk", 36: "life subjects", 37: "voice sheet", 38: "day memory", 39: "spoken forms", 41: "start together", 52: "an answer answers", 58: "once in a meeting", 59: "more to say", 60: "talk in light acts" } as const;
export type TalkRule = typeof talking[keyof typeof talking];
/** 7 to 11 first choices, calls, cups and pans. 12 to 17 the repaired day. 18 a start inside a pause or a piece of work, 19 sips that follow attention,
 * 30 rooms at a walking distance, 31 the hours before the start (still in repair, so the whole version leaves it out). 20 private life records, 21 one owner for what the day and a private life share,
 * 23 time of one's own: appeal that fades and returns instead of hours without a pastime, rest as an act, small acts inside long ones, 24 a glance in the record says whom it is for,
 * 42 decay that is the same number in every engine, 43 what a place really has: small jobs at a post only with things that are there, a bed place for everybody who lives in a home,
 * and small acts inside long ones that are a few own habits with irregular gaps.
 * 32 time to search a shelf and compare labels, 33 a shop's reserves are finite, 34 deliveries are noticed during work and people pause outdoors,
 * 44 used plates and cups stay in the room until somebody clears them,
 * 45 going to see somebody is worth what the worry weighs, more while it stays open and little after a look,
 * 51 waiting at the own post is an act: lean, look out, think,
 * 25 a refused act waits for news of the object that stood in the way, 29 a rider chooses the stop on the right side of the street,
 * 53 what somebody asked for or announced stays an open want until it is done,
 * 55 short words at a till, also between strangers, and a guest and a host who greet, stay together and say goodbye,
 * 61 order and pay at a counter: wait for the own turn, order, pay, be served, and sit down or go. */
const whole = [...talk, ...day, ...rhythm, 20, 21, 23, 24, 35, 36, 37];
/** What belongs together in one whole. Its versions have numbers of their own, 46, 26 and 27, and no rule has those numbers. 45 is the same with its own rule on top. */
const joined = [...whole, 42, 43, 32, 33, 34, 44], lived = [...joined, 38, 39, 41, 45, 51, 48];
const versions = {
  7: [7], 8: [7, 8], 9: [7, 8, 9], 10: [7, 8, 9, 10], 11: talk,
  12: [...talk, 12], 13: [...talk, 12, 13], 14: [...talk, 12, 13, 14], 15: [...talk, 12, 13, 14, 15], 16: [...talk, 12, 13, 14, 15, 16], 17: [...talk, ...day],
  18: [...talk, ...day, 18], 19: [...talk, ...day, 18, 19], 30: [...talk, ...day, ...rhythm], 31: [...talk, ...day, ...rhythm, 31],
  20: [...talk, 20],
  21: [...talk, ...day, 20, 21],
  35: [...talk, 35], 36: [...talk, 35, 36], 37: [...talk, 35, 36, 37],
  22: [...talk, ...day, ...rhythm, 20, 21, 35, 36, 37],
  23: [...talk, ...day, ...rhythm, 20, 21, 23, 35, 36, 37],
  24: whole, 42: [...whole, 42], 43: [...whole, 42, 43], 44: [...whole, 42, 43, 44],
  32: [...whole, 42, 43, 32], 33: [...whole, 42, 43, 32, 33], 34: [...whole, 42, 43, 32, 33, 34],
  46: joined, 26: [...joined, 25, 29], 45: [...joined, 45],
  // The whole with talk that remembers its day. 38 and 39 are the steps to it, to measure each rule alone.
  38: [...joined, 38], 39: [...joined, 38, 39], 47: [...joined, 38, 39, 41],
  // 47 with answers that answer, measured alone.
  52: [...joined, 38, 39, 41, 52],
  51: [...joined, 38, 39, 41, 45, 51],
  48: lived, 27: [...lived, 25, 29], 53: [...joined, 38, 39, 41, 45, 51, 48, 53],
  55: [...joined, 38, 39, 41, 45, 51, 48, 53, 55],
  // 55 with answers that answer, words that come once in a meeting, more to say, talk in light acts and the counter: the join has a number of its own, 56, and no rule has that number.
  56: [...joined, 38, 39, 41, 45, 51, 48, 53, 55, 52, 58, 59, 60, 61, 29],
  61: [...joined, 38, 39, 41, 45, 51, 48, 53, 55, 61],
} as const satisfies Record<number, readonly number[]>;
export type RulesVersion = keyof typeof versions;
export const CURRENT_RULES = 56 satisfies RulesVersion;
export type RecordedRules = Exclude<RulesVersion, typeof CURRENT_RULES>;
/** Versions that a kept recording can ask for. */
export const RECORDED_RULES = (Object.keys(versions).map(Number) as RulesVersion[]).filter((v): v is RecordedRules => v !== CURRENT_RULES);

export interface Rules {
  /** The last rule of the day. */
  rules: number;
  /** The form of the private life. */
  life: 0 | 1 | 2;
  burn: boolean;
  opening: boolean;
  sips: boolean;
  walks: boolean;
  history: boolean;
  free: boolean;
  glances: boolean;
  exact: boolean;
  things: boolean;
  dishes: boolean;
  blockers: boolean;
  stops: boolean;
  visits: boolean;
  waiting: boolean;
  wants: boolean;
  moments: boolean;
  counter: boolean;
  shopping: boolean;
  reserves: boolean;
  delivery: boolean;
  outdoors: boolean;
  talk: readonly TalkRule[];
}
export function rulesOf(version: RulesVersion = CURRENT_RULES): Rules {
  const list: readonly number[] = versions[version], on = (rule: number) => list.includes(rule);
  return { rules: Math.max(...list.filter(r => r <= 17)), life: on(21) ? 2 : on(20) ? 1 : 0, burn: on(48), opening: on(18) && !on(48), sips: on(19), walks: on(30), history: on(31), free: on(23), glances: on(24), exact: on(42), things: on(43), dishes: on(44), blockers: on(25),
    stops: on(29),
    visits: on(45),
    waiting: on(51),
    wants: on(53),
    moments: on(55),
    counter: on(61),
    shopping: on(32),
    reserves: on(33),
    delivery: on(34),
    outdoors: on(34),
    talk: ([35, 36, 37, 38, 39, 41, 52, 58, 59, 60] as const).filter(on).map(r => talking[r]) };
}
