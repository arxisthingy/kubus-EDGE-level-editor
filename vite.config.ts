import { resolve } from "node:path";
import { defineConfig } from "vite";
import { createLocalService } from "./src/service/localService.ts";
import { createNodeHandler } from "./src/service/nodeServer.ts";

const projectFolder = import.meta.dirname;
const copyFolder = process.env["EDGE_COPY_DIR"] ?? resolve(projectFolder, "..", "EDGE-Modded");
const mapsFolder = process.env["EDGE_MAPS_DIR"] ?? resolve(projectFolder, "maps");

export default defineConfig({
  root: resolve(projectFolder, "app"),
  // The service can write files, so only this computer may reach it.
  server: { host: "127.0.0.1", port: 5317, strictPort: true, fs: { allow: [projectFolder] } },
  plugins: [
    {
      name: "edge-editor-api",
      configureServer(server) {
        const handle = createNodeHandler(createLocalService(mapsFolder, copyFolder));
        server.middlewares.use((request, response, next) => void handle(request, response, next));
      },
    },
  ],
});
