# World renderers

Register each skin once in index.js. Its match rule uses the Noopolis design.
The same entry supplies its camera, engine, group boundary and picker label.
The world host binds the drawing engines. Keep the registry independent of the DOM.
Spatial skins compose the actual streets and floor plans in one coordinate system.
Focusing an embedded place moves the existing camera and keeps its canvas.
Every engine returns setLiveFrame(frame). It draws that frame over the mounted canvas and keeps no clock.
Set each skin's previewTemplate to a built-in example for the Library and pickers.
