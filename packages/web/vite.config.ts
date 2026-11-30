import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { aliases } from "../../tools/aliases.ts";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      ...aliases.content,
      ...aliases.protocol,
    },
  },
  server: {
    port: 5173,
    proxy: {
      // WebSocket upgrades go to the server; page loads stay with Vite so the
      // SPA fallback works in dev without a prior `pnpm build`. The trailing
      // slash keeps `/rooms` out of this prefix (it would otherwise match `/r`).
      "/r/": {
        target: "http://localhost:3000",
        ws: true,
        bypass(request) {
          if (request.headers.upgrade?.toLowerCase() === "websocket") {
            return undefined;
          }
          return request.url;
        },
      },
      "/rooms": {
        target: "http://localhost:3000",
      },
    },
  },
});
