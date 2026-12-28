import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/**
 * O navegador bloqueia módulo ES em file://. Troca a tag que o Vite gera no <head> por um script
 * clássico no fim do <body>, depois do canvas.
 */
function classicScript(): Plugin {
  return {
    name: "classic-script",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const tags = html.match(/<script type="module"[^>]*><\/script>/g) ?? [];
        const src = tags.length === 1 ? /src="([^"]+)"/.exec(tags[0]!)?.[1] : undefined;
        if (!src) throw new Error(`classic-script: esperava um script de módulo com src, achei ${tags.length}`);
        return html.replace(/\s*<script type="module"[^>]*><\/script>/, "")
          .replace("</body>", () => `  <script src="${src}"></script>\n</body>`);
      },
    },
  };
}

// O JSON vai no JS, mas os PNGs em public/ mantêm o nome entre publicações.
// Cada imagem ganha uma chave de cache que acompanha os bytes usados neste build.
const sprites = new URL("./public/sprites/", import.meta.url);
const versions = Object.fromEntries(readdirSync(sprites).filter(file => file.endsWith(".png")).map(file => [
  file, createHash("sha256").update(readFileSync(new URL(file, sprites))).digest("hex").slice(0, 16),
]));

export default defineConfig({
  define: { __SPRITE_VERSIONS__: JSON.stringify(versions) },
  base: "./",
  plugins: [classicScript()],
  build: {
    modulePreload: false,
    rolldownOptions: { output: { format: "iife" } },
  },
});
