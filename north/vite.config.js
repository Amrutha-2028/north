import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { existsSync } from "node:fs";

/*
  Serves the Vercel functions in api/ during `npm run dev` and `npm run preview`,
  so Ask North works locally with ANTHROPIC_API_KEY in .env.local.
  On Vercel the same files run as real serverless functions.
*/
function localApi() {
  const handle = async (req, res, next) => {
    if (!req.url?.startsWith("/api/")) return next();
    const name = req.url.slice(5).split("?")[0];
    const file = path.resolve("api", `${name}.js`);
    if (!/^[a-z-]+$/.test(name) || !existsSync(file)) return next();
    try {
      const mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
      const handler = mod[req.method];
      if (!handler) {
        res.statusCode = 405;
        return res.end();
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const controller = new AbortController();
      res.on("close", () => !res.writableEnded && controller.abort());
      const request = new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method,
        headers: req.headers,
        body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
        signal: controller.signal,
      });
      const response = await handler(request);
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      if (response.body) for await (const chunk of response.body) res.write(chunk);
      res.end();
    } catch (error) {
      next(error);
    }
  };
  return {
    name: "north-local-api",
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer: (server) => void server.middlewares.use(handle),
  };
}

export default defineConfig(({ mode }) => {
  // Make server-only secrets (no VITE_ prefix) visible to the local API.
  const env = loadEnv(mode, process.cwd(), "");
  for (const key of ["ANTHROPIC_API_KEY", "NORTH_AI_MODEL", "NORTH_AI_EFFORT"]) {
    if (env[key] && !process.env[key]) process.env[key] = env[key];
  }
  return {
    plugins: [react(), localApi()],
    worker: { format: "es" },
  };
});
