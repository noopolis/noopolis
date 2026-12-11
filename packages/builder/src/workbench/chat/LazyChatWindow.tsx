// Code-split entry for a place's chat window, so a world with the window closed pays nothing for it.
import * as React from "react";
import type { ChatWindowProps } from "./ChatWindow.tsx";

const Window = React.lazy(() => import("./ChatWindow.tsx").then((m) => ({ default: m.ChatWindow })));

export function LazyChatWindow(props: ChatWindowProps): React.JSX.Element {
  return (
    <React.Suspense fallback={<aside className="ds-panel chat-window" aria-label="Chat" aria-busy="true" />}>
      <Window {...props} />
    </React.Suspense>
  );
}
