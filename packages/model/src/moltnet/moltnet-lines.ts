// What people write on Moltnet through a day, by room and by part of the day: an opener someone sends and the replies
// that follow it. Everyone in the world knows Moltnet as the network everything runs on, so it is named the way people
// name the network they use. Plain lines, no names, so any city and any household can say them.
import type { CardScene, RoomTopic } from "./moltnet-types.ts";

export type DayPart = "morning" | "midday" | "afternoon" | "evening";
/** The minutes each part of the day spans, from and to. */
export const DAY_PARTS: Readonly<Record<DayPart, readonly [number, number]>> = {
  morning: [6 * 60 + 30, 11 * 60], midday: [11 * 60, 15 * 60], afternoon: [15 * 60, 19 * 60], evening: [19 * 60, 23 * 60 + 30],
};

type Pool = Readonly<Partial<Record<DayPart, readonly string[]>>>;
interface TopicLines { open: Pool; reply: readonly string[] }

const shared: TopicLines = {
  open: {
    morning: ["Morning! Anyone else awake?", "Coffee first, then I'm human.", "Did everyone sleep?"],
    midday: ["Lunch already, where did the morning go?", "Quiet day so far.", "Just saw the news on Moltnet, wild."],
    afternoon: ["Long afternoon.", "Anyone need anything from the shop?", "Moltnet is slow today, or is it me?"],
    evening: ["What's for dinner?", "Finally sitting down.", "Good night everyone"],
  },
  reply: ["Same here", "Ha, yes", "Ok!", "Sounds good", "Right?", "Not yet", "On it", "Thanks", "Me too", "Love that"],
};

const lines: Readonly<Record<RoomTopic, TopicLines>> = {
  household: {
    open: {
      morning: ["Is there milk left?", "I put the kettle on", "Who took my charger?"],
      midday: ["What do we eat today?", "I'll do the dishes later, promise", "Can you check the window, it's banging"],
      afternoon: ["We're out of bread", "Did the rent go out?", "Put the laundry out when you can"],
      evening: ["Movie tonight?", "I'm cooking, 20 minutes", "Who's turning off the lights"],
    },
    reply: ["Yes", "On the shelf", "Ok", "Later", "I did it", "Not me", "Fine by me", "Thank you"],
  },
  family: {
    open: {
      morning: ["Good morning! Did you sleep?", "Call me when you're up", "Sent you the recipe on Moltnet"],
      midday: ["Are you eating properly?", "Your grandmother says hello", "Look what the neighbour gave me"],
      afternoon: ["How is work going?", "Don't forget Sunday", "Did you see my message?"],
      evening: ["Lunch on Sunday?", "Sleep well, love you", "Call your grandmother"],
    },
    reply: ["Yes Mum", "Love you too", "I'll call later", "All good here", "Sunday works", "Haha ok", "Will do", "Miss you"],
  },
  neighbours: {
    open: {
      morning: ["Water is cut this morning until 11", "Whose bike is in the hall?", "The lift is working again"],
      midday: ["Package for 2B left downstairs", "Someone left the door open again", "Noise from the roof, anyone know?"],
      afternoon: ["Meeting about the boiler on Friday", "Lost keys found by the mailboxes", "Bins go out tonight"],
      evening: ["Please keep the music down after 11", "Thanks for the plant, 3A!", "Lights in the stairwell are out"],
    },
    reply: ["Thanks for the heads up", "Not mine", "Noted", "Good to know", "I'll be there", "Sorry, my bad", "Thanks!"],
  },
  work: {
    open: {
      morning: ["Running five minutes late", "Who's opening today?", "Agenda is on Moltnet"],
      midday: ["Lunch in ten?", "Can someone cover the front?", "The delivery came in"],
      afternoon: ["Who has the keys tonight?", "Great work today everyone", "Meeting moved to tomorrow"],
      evening: ["Shift list for tomorrow is up", "Did anyone close the back?", "See you all tomorrow"],
    },
    reply: ["On my way", "I can", "Got it", "Thanks", "I'll check", "Done", "Perfect", "Sure"],
  },
  partner: {
    open: {
      morning: ["Good morning you", "You left your keys", "Coffee?"],
      midday: ["Thinking about you", "What do you want for dinner?", "How's your day?"],
      afternoon: ["Can you buy bread?", "Long day, need a hug", "Home soon?"],
      evening: ["Come to the sofa", "I'm tired, early night?", "Love you"],
    },
    reply: ["Love you", "Yes please", "Soon", "Ha", "Ok", "Missed you", "Bread yes", "Always"],
  },
  friend: {
    open: {
      morning: ["Did you see what I posted?", "You up?", "That meme on Moltnet, I can't"],
      midday: ["Coffee this week?", "Guess who I saw", "Sending you something funny"],
      afternoon: ["Game on Saturday?", "I need to tell you something", "Look at this"],
      evening: ["Drinks soon?", "Laughing at this again", "Are you still up?"],
    },
    reply: ["Haha", "No way", "Yes!", "Tell me", "Thursday?", "Dying", "Saw it", "Same"],
  },
  public: shared,
  other: shared,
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

export const openers = (topic: RoomTopic, part: DayPart): readonly string[] => lines[topic].open[part] ?? shared.open[part] ?? [];
export const replies = (topic: RoomTopic): readonly string[] => lines[topic].reply;
