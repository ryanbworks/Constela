import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// O frontend sempre chama a API por caminhos relativos (/api/...). Em desenvolvimento,
// o Vite repassa essas chamadas ao backend; em produção, o próprio FastAPI serve o build.
// Assim o celular nunca tenta acessar "localhost" (que, no celular, é o próprio celular).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.VITE_API_PROXY || "http://127.0.0.1:8000";
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: false,
        includeAssets: ["favicon.svg", "apple-touch-icon.png"],
        manifest: {
          name: "Constela — Segundo Cérebro",
          short_name: "Constela",
          description: "Seu segundo cérebro: pessoas, notas, diário e metas, com IA local.",
          lang: "pt-BR",
          start_url: "/",
          scope: "/",
          display: "standalone",
          // Compartilhar um link ou texto de qualquer app do celular manda direto para a caixa de entrada.
          share_target: {
            action: "/compartilhar",
            method: "GET",
            params: { title: "title", text: "text", url: "url" },
          },
          orientation: "any",
          background_color: "#0F1A33",
          theme_color: "#0B1428",
          icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          // Só os arquivos estáticos ficam em cache. Dados pessoais (/api) nunca são guardados.
          globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    server: {
      host: true,
      port: 5173,
      proxy: { "/api": { target: apiTarget, changeOrigin: false } },
    },
    preview: {
      host: true,
      port: 4173,
      proxy: { "/api": { target: apiTarget, changeOrigin: false } },
    },
    build: { target: "es2022", sourcemap: false },
    test: { environment: "jsdom" },
  };
});
