import * as React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { App } from "./App.jsx";

export function mountBuilder(container) {
  const root = createRoot(container);
  return (props) => flushSync(() => root.render(<App {...props} />));
}
