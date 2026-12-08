
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],

  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },

  build: {
    lib: {
      entry: "src/copilot-embed.tsx",
      name: "CopilotKitEmbed",
      formats: ["iife"],
      fileName: () => "copilotkit.js",
      cssFileName: "copilotkit",
    },

    cssCodeSplit: false,
    minify: true,
    sourcemap: false,
    emptyOutDir: true,
  },
});
