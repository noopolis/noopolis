// Closed word lists for the check of a voice sheet. They are grammar and everyday speech, not a list of subjects:
// a word outside them must stand in the person's own card, or the line is left out.
import { wordsOf } from "./personal-talk-near.ts";

/** Words that name a day, a part of the day or a date. Said later, they can be wrong. A length of time ("ten minutes") and a place ("at work") are no such words. */
export const TIME_WORDS = /\b(?:today|tonight|tomorrow|yesterday|mornings?|afternoons?|evenings?|nights?|noon|midday|midnight|o['’]clock|weekend|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|january|february|march|april|june|july|august|september|october|november|december|(?:last|next|this) (?:week|month|year)|(?:before|after|since|until) (?:breakfast|lunch|dinner|supper|school|work)|(?:at|for) (?:breakfast|lunch|dinner|supper)|ago)\b/i;

const EVERYDAY = `a about above across actually afraid after again against ah all almost alone along already alright also always am an and another any anybody anymore
anyone anything anyway are aren't around as ask asked at away back bad badly be because been before begin behind being believe best better between big bit both bother
bothers bring but by bye call called calls came can can't care careful carry cheers come comes coming could couldn't course dare day days dear did didn't do does doesn't
doing done don't down each easy either else end enough even ever every everybody everyone everything exactly fair far fear feel feeling feels fell felt few fine first
for forget forgot from fun funny gave get gets getting give glad go god goes going gone good goodness got great guess had hadn't half hand hang happen happened happens
happy hard has hasn't hate have haven't having he head hear heard heart heavy hello help her here here's hers herself hey hi him himself his hold honest honestly hope
hoping how however hug hurt hurts i i'd i'll i'm i've idea if in indeed inside instead into is isn't it it's its itself just keep keeps kept kind kindly knew know knows
last late later least leave left less let let's life like liked likes listen little long look looks lot lots love lovely luck mad made make makes many matter may maybe me
mean means meant might mind mine miss missed more most much must my myself near nearly need needs never new news next nice no nobody none nope nor not nothing now of off
often oh ok okay old on once one ones only onto or other others ought our ours out over own part people perhaps please pleased promise proud put quick quickly quiet quite
rather ready real really reason rest right round sad safe said same say says scared see seem seems seen self sense shall she should shouldn't show since sit slow slowly
small so some somebody someone something sometimes soon sorry sort speak stay still stop stuff such suppose sure take talk tell than thank thanks that that's the their
theirs them themselves then there there's these they thing things think thinking this those though thought through till time tired to together told too took touch
trouble true truly trust try trying turn two under until up upon us use used usual usually very wait want wanted wants was wasn't way we we'll we're we've welcome well
went were weren't what what's whatever when where whether which while who whole whom whose why will wish with within without won't wonder word words work worried worry
worse worst worth would wouldn't wow wrong yeah yep yes yet you you'd you'll you're you've young your yours yourself mum mom dad mama papa love darling honey kiddo sweetheart answer question name stuck busy alone almost probably remember laugh smile cry bet reckon
guess ready sigh shame pity bother fuss hush ouch oops phew hmm huh aha gosh blimey nonsense rubbish exactly absolutely definitely certainly simply merely barely hardly`;

export const COMMON_WORDS: ReadonlySet<string> = new Set(wordsOf(EVERYDAY));
