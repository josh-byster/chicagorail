import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv } from "vite"

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // index.html asks this origin for its data before the site's code is there to
  process.env.VITE_API_ORIGIN = loadEnv(mode, __dirname).VITE_API_ORIGIN || "https://api.chicagorail.app"
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  }
})
