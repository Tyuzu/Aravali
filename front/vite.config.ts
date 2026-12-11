import { defineConfig, loadEnv } from "vite";
import mkcert from "vite-plugin-mkcert";
import compression from "vite-plugin-compression2";
import { visualizer } from "rollup-plugin-visualizer";

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const requestedVariant = String(env.VITE_APP_VARIANT || process.env.VITE_APP_VARIANT || "")
    .trim()
    .toLowerCase();
  const buildVariant = requestedVariant === "chat"
    ? "chats"
    : requestedVariant === "reporting"
      ? "admin"
      : requestedVariant;
  const isVariantBuild = [
    "farms",
    "baitos",
    "events",
    "places",
    "social",
    "chat",
    "chats",
    "delivery",
    "admin",
    "storefront",
    "pay",
    "music",
    "maps",
  ].includes(buildVariant);
  const isProd = mode === "production" || isVariantBuild;
  const isDevServer = command === "serve";
  const buildId = String(env.PWA_BUILD_ID || process.env.PWA_BUILD_ID || `${Date.now().toString(36)}-${process.pid}`);

  // Default backend target for development vs production deployment
  const BACKEND_TARGET =
    env.VITE_BACKEND_URL ||
    (isProd ? "https://aravali-i0ez.onrender.com" : "http://localhost:4000");

  return {
    root: ".",

    plugins: [
      // Only run HTTPS cert generation during dev server tasks
      isDevServer && mkcert(),
      isProd &&
        compression({
          algorithms: ["gzip"],
          threshold: 1024,
          deleteOriginalAssets: false,
          include: [/\.(js|css|html|svg|json|txt)$/],
        }),
      isProd && visualizer({ open: false, filename: "stats.html" }),
    ].filter(Boolean),

    build: {
      outDir: isVariantBuild ? `dist/${buildVariant}` : "dist/main",
      // Use Terser for more aggressive production minification after chunk splitting.
      minify: "terser",
      terserOptions: {
        compress: {
          defaults: true,
          passes: 2,
        },
        mangle: true,
        format: {
          comments: false,
        },
      },
      chunkSizeWarningLimit: 400,
      assetsInlineLimit: 4096,
      cssCodeSplit: true,

      modulePreload: {
        polyfill: true,
      },

      sourcemap: isProd ? (env.ENABLE_SOURCEMAPS === "true" ? "hidden" : false) : true,

      rollupOptions: {
        output: {
          manualChunks(id) {
            // Normalize path separators for cross-platform compatibility (Windows vs Posix)
            const normalizedId = id.replace(/\\/g, "/").toLowerCase();

            if (normalizedId.includes("node_modules")) {
              if (normalizedId.includes("cropperjs")) {
                return "vendor-cropper";
              }
              if (normalizedId.includes("uuid")) {
                return "vendor-uuid";
              }
              return "vendor-core";
            }

            if (normalizedId.includes("/pages/farm/")) {
              return "feature-farms";
            }
            if (normalizedId.includes("/pages/crop/") || normalizedId.includes("/pages/product/")) {
              return "feature-crops";
            }
            if (normalizedId.includes("/pages/recipe/")) {
              return "feature-recipes";
            }
            if (
              normalizedId.includes("/pages/merechats/") ||
              normalizedId.includes("/pages/newchats/") ||
              normalizedId.includes("/pages/discord/")
            ) {
              return "feature-chats";
            }
          },

          experimentalMinChunkSize: 5000,
          chunkFileNames: "js/chunks/[name]-[hash].js",
          entryFileNames: "js/[name]-[hash].js",

          assetFileNames: (assetInfo) => {
            const name = assetInfo.name || assetInfo.names?.[0] || "";
            const ext = name.split(".").pop()?.toLowerCase();

            if (ext && /png|jpe?g|gif|svg|webp|ico/.test(ext)) {
              return `assets/images/[name]-[hash][extname]`;
            }

            if (ext && /woff2?|ttf|otf|eot/.test(ext)) {
              return `assets/fonts/[name]-[hash][extname]`;
            }

            if (ext === "css") {
              return `css/[name]-[hash][extname]`;
            }

            return `assets/[name]-[hash][extname]`;
          },
        },

        treeshake: {
          propertyReadSideEffects: false,
          tryCatchDeoptimization: false,
        },
      },
    },

    esbuild: {
      // Fast console & debugger dropping without Terser overhead
      drop: isProd ? ["console", "debugger"] : [],
    },

    optimizeDeps: {
      include: ["uuid"],
    },

    server: {
      allowedHosts: [".trycloudflare.com", "localhost"],

      proxy: {
        "/api/v1": {
          target: BACKEND_TARGET,
          changeOrigin: true,
          secure: false,
          ws: true,
        },

        "/ws": {
          target: BACKEND_TARGET,
          changeOrigin: true,
          secure: false,
          ws: true,
        },

        "/static": {
          target: BACKEND_TARGET,
          changeOrigin: true,
          secure: false,
        },
      },
    },

    preview: {
      port: 4173,
      proxy: {
        "/api/v1": {
          target: BACKEND_TARGET,
          changeOrigin: true,
          secure: false,
          ws: true,
        },

        "/ws": {
          target: BACKEND_TARGET,
          changeOrigin: true,
          secure: false,
          ws: true,
        },

        "/static": {
          target: BACKEND_TARGET,
          changeOrigin: true,
          secure: false,
        },
      },
    },

    define: {
      __DEV__: JSON.stringify(!isProd),
      __PROD__: JSON.stringify(isProd),
      "import.meta.env.VITE_APP_VARIANT": JSON.stringify(buildVariant),
      "import.meta.env.VITE_BUILD_ID": JSON.stringify(buildId),
    },
  };
});
