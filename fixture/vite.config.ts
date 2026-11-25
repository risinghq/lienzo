import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import lienzo from "../src/vite.ts";

export default defineConfig({ plugins: [lienzo(), react(), tailwindcss()] });
