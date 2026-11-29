# End-to-end tests

Headless Chrome tests that open a folder through `startNoopolis` and drive the
built builder. Build the builder first and set `NOOPOLIS_PLAYWRIGHT`. Import
builder code only through `@noopolis/builder/<feature>` and the UI drivers
through `@noopolis/builder/drivers/<name>`.
