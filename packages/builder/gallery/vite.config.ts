import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The sample page: `pnpm --filter @noopolis/builder gallery`. A development tool only; nothing here ships.
export default defineConfig({ root: import.meta.dirname, plugins: [react()], server: { port: 5191, strictPort: true } });
