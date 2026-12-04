import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The studio UI. In development, API and project files come from the studio
// server (npm run server, port 4310).
const target = `http://127.0.0.1:${process.env.PORT || 4310}`;

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  server: { port: 5173, proxy: { "/api": target, "/files": target, "/renders": target } },
});
