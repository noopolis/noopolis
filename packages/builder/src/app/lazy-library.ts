import * as React from "react";

export const loadLibrary = () => import("./LibraryPage.tsx");
export const LazyLibrary = React.lazy(() => loadLibrary().then(m => ({ default: m.LibraryWorkspace })));
