# React builder

App composes the builder screens. Use Wouter links for routes in the running app.
EditorSurface owns the lifecycle of the drawing engines. Project files,
simulation rules and local storage belong to the existing domain modules.

`index.html` loads `entry.js`, which imports the styles and `main.js`; `main.js`
mounts `index.jsx`. This folder is the top layer: nothing else imports it.
