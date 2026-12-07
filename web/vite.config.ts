import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
// No `npm run dev` (5181) o /api vai para o wrangler pages dev (8788), que tem a senha e o chatbot.
export default defineConfig({ plugins: [react(), tailwindcss()], server: { port: 5181, proxy: { "/api": "http://127.0.0.1:8788" } } });
