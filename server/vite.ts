import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer, createLogger } from "vite";
import type { Server } from "http";
import { nanoid } from "nanoid";

const viteLogger = createLogger();

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

export async function setupVite(app: Express, server: Server) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientRoot = path.resolve(__dirname, "..", "client");
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    // Avoid loading root vite.config.ts to prevent CJS/top-level await issues
    configFile: false,
    root: clientRoot,
    resolve: {
      alias: {
        "@": path.resolve(clientRoot, "src"),
        "@shared": path.resolve(__dirname, "..", "shared"),
      },
    },
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      },
    },
    server: serverOptions,
    appType: "custom",
  });

  // Only use Vite middleware for non-API routes
  // IMPORTANT: This must come AFTER all API routes are registered
  app.use((req, res, next) => {
    // Explicitly skip API routes - they should be handled by registerRoutes
    if (req.path.startsWith("/api")) {
      // Don't let Vite middleware touch API routes
      return next();
    }
    // For non-API routes, use Vite middleware
    vite.middlewares(req, res, next);
  });
  
  app.use("*", async (req, res, next) => {
    // Skip API routes - they should be handled by registerRoutes
    // If we reach here with an API route, it means the route wasn't found
    if (req.path.startsWith("/api")) {
      // Return JSON 404 instead of HTML
      if (!res.headersSent) {
        res.status(404).json({ error: "API route not found" });
      }
      return;
    }
    
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        __dirname,
        "..",
        "client",
        "index.html",
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`,
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const distPath = path.resolve(__dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath));

  // fall through to index.html if the file doesn't exist
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
