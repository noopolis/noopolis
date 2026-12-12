// What people write on Moltnet through a day, by room and by part of the day: an opener someone sends and the replies
// that follow it. Everyone in the world knows Moltnet as the network everything runs on, so it is named the way people
// name the network they use. Plain lines, no names, so any city and any household can say them.
import type { CardScene, RoomTopic } from "./moltnet-types.ts";

export type DayPart = "morning" | "midday" | "afternoon" | "evening";
/** The minutes each part of the day spans, from and to. */
export const DAY_PARTS: Readonly<Record<DayPart, readonly [number, number]>> = {
  morning: [6 * 60 + 30, 11 * 60], midday: [11 * 60, 15 * 60], afternoon: [15 * 60, 19 * 60], evening: [19 * 60, 23 * 60 + 30],
};

// Each line is an opener and the replies that answer it, split by " | ": a reply always fits what it answers.
type Pool = Readonly<Partial<Record<DayPart, readonly string[]>>>;

const shared: Pool = {
  morning: ["Morning! Anyone else awake? | Barely | Up since six | Just now", "Coffee first, then I'm human. | Same here | Make that two",
    "Did everyone sleep? | Like a rock | Not really | A bit"],
  midday: ["Lunch already, where did the morning go? | Right? | Gone in a blink", "Quiet day so far. | Enjoy it | Same here",
    "Just saw the news on Moltnet, wild. | Saw it too | Which one?"],
  afternoon: ["Long afternoon. | Almost done | Hang in there", "Anyone need anything from the shop? | Milk please | I'm fine, thanks",
    "Moltnet is slow today, or is it me? | Slow here too | Works for me"],
  evening: ["What's for dinner? | Pasta | No idea yet", "Finally sitting down. | Earned it | Me too", "Good night everyone | Night! | Sleep well"],
};

const lines: Readonly<Record<RoomTopic, Pool>> = {
  household: {
    morning: ["Is there milk left? | A little | On the shelf | We're out", "I put the kettle on | Yes please | Thank you",
      "Who took my charger? | Not me | By the sofa"],
    midday: ["What do we eat today? | Leftovers | Soup?", "I'll do the dishes later, promise | Sure you will | Ok",
      "Can you check the window, it's banging | On it | Done, closed it"],
    afternoon: ["We're out of bread | I'll get some | Again?", "Did the rent go out? | Yes, this morning | Checking now",
      "Put the laundry out when you can | Ok | Later"],
    evening: ["Movie tonight? | Yes! | Your pick", "I'm cooking, 20 minutes | Can't wait | I'll set the table",
      "Who's turning off the lights | I will | Already done"],
  },
  family: {
    morning: ["Good morning! Did you sleep? | Yes Mum | All good here", "Call me when you're up | I'll call later | Up now",
      "Sent you the recipe on Moltnet | Got it, thanks | Trying it tonight"],
    midday: ["Are you eating properly? | Yes Mum | Lunch right now", "Your grandmother says hello | Hello back! | Give her a hug",
      "Look what the neighbour gave me | So nice | Lucky you"],
    afternoon: ["How is work going? | Busy but fine | Almost done", "Don't forget Sunday | I won't | Sunday works",
      "Did you see my message? | Just saw it | Yes, answering now"],
    evening: ["Lunch on Sunday? | Sunday works | We'll bring dessert", "Sleep well, love you | Love you too | Night!",
      "Call your grandmother | Will do | Called her today"],
  },
  neighbours: {
    morning: ["Water is cut this morning until 11 | Thanks for the heads up | Again?", "Whose bike is in the hall? | Not mine | Mine, sorry, moving it",
      "The lift is working again | Finally | Good to know"],
    midday: ["Package for 2B left downstairs | Thanks! | I'll take it up", "Someone left the door open again | Not me | I closed it",
      "Noise from the roof, anyone know? | Workers fixing the antenna | Heard it too"],
    afternoon: ["Meeting about the boiler on Friday | I'll be there | What time?", "Lost keys found by the mailboxes | Mine! Thank you | Noted",
      "Bins go out tonight | Noted | Thanks for the reminder"],
    evening: ["Please keep the music down after 11 | Sorry, my bad | Noted", "Thanks for the plant, 3A! | Enjoy it | It's a happy one",
      "Lights in the stairwell are out | I'll call the super | Noted"],
  },
  work: {
    morning: ["Running five minutes late | No problem | Ok", "Who's opening today? | I am | Me, on my way",
      "Agenda is on Moltnet | Got it | Thanks"],
    midday: ["Lunch in ten? | Yes | Save me a seat", "Can someone cover the front? | I can | On it",
      "The delivery came in | I'll check it | Thanks"],
    afternoon: ["Who has the keys tonight? | I do | Me", "Great work today everyone | Thanks! | Good team",
      "Meeting moved to tomorrow | Got it | Same time?"],
    evening: ["Shift list for tomorrow is up | Thanks | Seen it", "Did anyone close the back? | Done | I did",
      "See you all tomorrow | See you | Night"],
  },
  partner: {
    morning: ["Good morning you | Morning love | Morning, coffee's on", "You left your keys | Oops, thank you | Under the mat?",
      "Coffee? | Yes please | Always"],
    midday: ["Thinking about you | Me too | Love you", "What do you want for dinner? | Something warm | You choose",
      "How's your day? | Long, yours? | Better now"],
    afternoon: ["Can you buy bread? | Bread yes | On my way home", "Long day, need a hug | Coming home soon | Hug waiting",
      "Home soon? | Ten minutes | Soon"],
    evening: ["Come to the sofa | Coming | Save me a spot", "I'm tired, early night? | Yes please | Ten more minutes",
      "Love you | Love you too | Always"],
  },
  friend: {
    morning: ["Did you see what I posted? | Haha yes | Saw it", "You up? | Barely | Yes, what's up",
      "That meme on Moltnet, I can't | Dying | Same"],
    midday: ["Coffee this week? | Thursday? | Yes!", "Guess who I saw | No way | Tell me",
      "Sending you something funny | Haha | Too good"],
    afternoon: ["Game on Saturday? | I'm in | Yes!", "I need to tell you something | Tell me | Call me",
      "Look at this | Haha | No way"],
    evening: ["Drinks soon? | Yes please | Friday?", "Laughing at this again | Same | Haha", "Are you still up? | Yes | Just about"],
  },
  public: shared,
  other: shared,
};

/** An opener and the replies that answer it. */
export interface Exchange { line: string; replies: readonly string[] }
const exchange = (entry: string): Exchange => {
  const [line = "", ...replies] = entry.split(" | ");
  return { line, replies };
};

/** What a post says under its picture, by what the picture shows. */
export const CAPTIONS: Readonly<Record<CardScene, readonly string[]>> = {
  street: ["Walk home", "This street at this hour", "Out and about"],
  cafe: ["Coffee break", "Best table in town", "Second coffee, no regrets"],
  park: ["Fresh air", "Green break", "Bench time"],
  water: ["The water today", "Never gets old", "Quiet by the water"],
  home: ["Home sweet home", "Plants are thriving", "Sunday mode"],
  food: ["Lunch!", "Cooked this myself", "Dinner is served"],
  sky: ["Look at that sky", "Sunset from the window", "Clouds"],
  work: ["Another day", "Desk view", "Busy busy"],
  meme: ["This is us", "Too real", "Sending this to everyone"],
};

/** What someone in a room on this topic may open with at this part of the day, each with its replies. */
export const openers = (topic: RoomTopic, part: DayPart): readonly Exchange[] => (lines[topic][part] ?? shared[part] ?? []).map(exchange);
