# Folder launcher

The server binds to loopback and serves the static Vite build. The dev server can mount the same folder API. Opening a folder reads
its design or its Spawnfiles. Saving writes an immutable revision and replaces
a single current-revision pointer. Keep path handling in fsafe.js and Spawnfile
input in import.js. The browser never receives general filesystem access.
