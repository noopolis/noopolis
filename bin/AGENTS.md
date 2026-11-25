# bin/

`noopolis.js [folder] [--port N]` starts `server/server.js` on 127.0.0.1,
prints the URL, and never opens a browser. Keep CLI parsing here and all folder
logic in `server/`. Keep each file < 400 lines.

The npm start entry runs Vite in a checkout and uses the packaged launcher after installation.
