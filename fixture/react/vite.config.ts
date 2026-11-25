import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// No lienzo here: `lienzo dev` adds itself to a project's config.
export default defineConfig({ plugins: [react(), tailwindcss()] });
