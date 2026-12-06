// Renders structured chronological feed text with keyboard-reachable mention buttons.
import * as React from "react";
import { isMentionPart, mentionAriaLabel, type FeedPart } from "./feed-mentions.ts";

export interface FeedTextProps {
  readonly parts: readonly FeedPart[];
}

export function FeedText({ parts }: FeedTextProps): React.JSX.Element {
  return (
    <>
      {parts.map((part, index) => {
        if (!isMentionPart(part)) return <React.Fragment key={index}>{part}</React.Fragment>;
        return (
          <button
            key={`${part.kind}-${part.id}-${index}`}
            type="button"
            className={`feed-mention feed-mention-${part.kind}`}
            data-action={part.action}
            data-id={part.id}
            data-mention-kind={part.kind}
            data-mention-label={part.label}
            aria-label={mentionAriaLabel(part)}
          >
            {part.label}
          </button>
        );
      })}
    </>
  );
}
