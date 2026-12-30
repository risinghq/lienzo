import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";

// The dev server of the project under edit serves this build at /__lienzo/.
export default defineConfig({
  root: import.meta.dirname,
  base: "/__lienzo/",
  plugins: [solid(), tailwindcss()],
  build: { outDir: "../dist/shell", emptyOutDir: true },
});
