# core

The design model and its schema, validation, project format and config, the skin registry in `renderers/`, camera presets and pure shared helpers. Core imports nothing outside itself and stays free of the DOM at import time.

Import other folders only through their `index.js`, and only folders below this one in the layer list of `../AGENTS.md`. Keep tests beside the files they cover.
