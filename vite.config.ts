import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

// maplibre resolves its worker as a sibling of its own chunk URL, which no
// bundler step emits; without it tiles are never parsed and the map stays blank
function maplibreWorkerAsset(): Plugin {
  return {
    name: "maplibre-worker-asset",
    apply: "build",
    generateBundle(_options, bundle) {
      if (!Object.keys(bundle).some((f) => f.startsWith("assets/"))) return;
      const require = createRequire(import.meta.url);
      // the worker imports ./maplibre-gl-shared.mjs, so both must sit together
      for (const name of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
        this.emitFile({
          type: "asset",
          fileName: `assets/${name}`,
          source: readFileSync(require.resolve(`maplibre-gl/dist/${name}`)),
        });
      }
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  server: { host: "::", port: 8080, strictPort: true },
  resolve: { dedupe: ["react", "react-dom", "@tanstack/react-router"] },
  // maplibre spawns its worker from a sibling file the dep optimizer does not emit,
  // which silently breaks GeoJSON sources (fire layers never render)
  optimizeDeps: { exclude: ["maplibre-gl"] },
  plugins: [
    maplibreWorkerAsset(),
    tailwindcss(),
    tsConfigPaths(),
    tanstackStart({
      // TanStack Start's bundled server entry is redirected to src/server.ts (our SSR error wrapper)
      server: { entry: "server" },
      ...(mode === "native"
        ? { spa: { enabled: true, prerender: { outputPath: "/index" } } }
        : {}),
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
    ...(command === "build" && mode !== "native"
      ? [
          nitro({
            preset: "node-server",
            // these names never change, so a CDN copy would outlive a release
            routeRules: Object.fromEntries(
              ["/sw.js", "/firebase-messaging-sw.js", "/geo/**"].map((path) => [
                path,
                { headers: { "cache-control": "no-cache" } },
              ]),
            ),
          }),
        ]
      : []),
    viteReact(),
  ],
}));
