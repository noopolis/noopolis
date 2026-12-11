# workbench/chat

A place's chat window, drawn inside the world view (an overlay in the map panel, passed to `EditorSurface`) while
`ui.chatOpen` names a group. The Chat control in the world's title card and in a group's inspector header opens it
(`chat` action); it closes with its own button (`close-chat`) or the control again.

- `ChatWindow.tsx`: the glass panel: the group's Moltnet rooms as chips, its messages in order with a room heading
  per run, newest at the bottom, auto-scroll while the reader is at the bottom and a jump back once they scroll up.
- `LazyChatWindow.tsx`: code-split entry loaded only when a chat window opens.
- `chat-rows.ts`: the pure list the window draws, tested beside it.

While a chat window is open the world pane carries `data-chat-open`, and the speech layer
(`worlds/shared/view/city-speech.ts`, `city-talk-marks.ts`) shows no bubbles: it lights up the speaker's name and
puts a pulsing dot over a speaker with no name showing.

Each speaker has a colour of their own (`speakerColor` in `@noopolis/model`, the `--speaker-1..6` tokens): their name
and face ring in the window, their name tag and speaking dot in the world all use it.
