export function reactionSeconds(reason: string, priority: number, greeting: boolean, h: number): number {
    const [minSec, maxSec] = greeting ? [2, 6] : /^(?:bumped into |walking with |.+ is (?:heading (?:out|downstairs)|waiting downstairs) to )/i.test(reason)
      ? [2, 5]
      : reason === "called?" || reason === "called"
        ? (reason === "called?" ? [2, 7] : [2, 8])
        : reason === "heard?"
          ? [4, 10]
          : reason === "browsing"
            ? [15, 28]
            : reason === "finished task"
              ? [18, 25]
              : reason === "finished checkout"
                ? [10, 20]
                : reason === "moved room"
                ? [14, 22]
                : /^a message$/i.test(reason)
              ? [12, 30]
              : /^(?:offered |health|emergency|107|arrived|neighbor arrived|schedule|early symptoms|symptoms|woke up)/i.test(reason)
                ? [3, 9]
                : priority >= 2
                  ? [6, 15]
                  : [8, 18];
    return minSec + (h % Math.max(1, maxSec - minSec + 1));
}
