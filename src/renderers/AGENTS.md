# World renderers

Register each skin once in index.js. Its match rule uses the Noopolis design.
The same entry supplies its camera, engine, group boundary and picker label.
The world host binds the drawing engines. Keep the registry independent of the DOM.
Set each skin's previewTemplate to a built-in example for the Library and pickers.
