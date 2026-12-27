import { resolve } from "node:path";
import { defineConfig } from "vite";

const projectFolder = import.meta.dirname;

/** The desktop app has no Node, so these use its own window instead. */
const DESKTOP_MODULES = new Map([
  ["src/system/computer.ts", "app/desktop/computer.ts"],
  ["app/pageService.ts", "app/desktop/pageService.ts"],
].map(([usual, desktop]) => [resolve(projectFolder, usual!), resolve(projectFolder, desktop!)]));

export default defineConfig({
  root: resolve(projectFolder, "app"),
  build: { outDir: resolve(projectFolder, "dist"), emptyOutDir: true, target: "es2023", chunkSizeWarningLimit: 2000 },
  plugins: [
    {
      name: "desktop-modules",
      enforce: "pre",
      async resolveId(source, importer) {
        const found = await this.resolve(source, importer, { skipSelf: true });
        return found && (DESKTOP_MODULES.get(resolve(found.id)) ?? null);
      },
    },
  ],
});
