import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

function loadLocalEnvFallbacks(rootDir: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const filename of ['.env', '.env.local']) {
    const filePath = path.join(rootDir, filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      // Keep non-empty values if a template left a trailing blank duplicate
      if (val) {
        result[key] = val;
      }
    }
  }
  return result;
}

function vercelApiDevPlugin(): Plugin {
  return {
    name: 'vercel-api-dev-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url ?? '';
        let modulePath: string | null = null;
        if (reqUrl.startsWith('/api/title-suggest')) {
          modulePath = '/api/title-suggest.ts';
        } else if (reqUrl.startsWith('/api/title-details')) {
          modulePath = '/api/title-details.ts';
        } else if (reqUrl.startsWith('/api/ai-vibe-search')) {
          modulePath = '/api/ai-vibe-search.ts';
        } else if (reqUrl.startsWith('/api/ai-match-screenshot')) {
          modulePath = '/api/ai-match-screenshot.ts';
        } else if (reqUrl.startsWith('/api/ai-verify-recreation')) {
          modulePath = '/api/ai-verify-recreation.ts';
        } else if (reqUrl.startsWith('/api/scout-chat')) {
          modulePath = '/api/scout-chat.ts';
        }

        if (!modulePath) {
          next();
          return;
        }

        const localEnv = loadLocalEnvFallbacks(projectRoot);
        if (!process.env.TMDB_API_KEY && (localEnv.TMDB_API_KEY || localEnv.VITE_TMDB_API_KEY)) {
          process.env.TMDB_API_KEY = localEnv.TMDB_API_KEY || localEnv.VITE_TMDB_API_KEY;
        }
        if (!process.env.TMDB_READ_TOKEN && localEnv.TMDB_READ_TOKEN) {
          process.env.TMDB_READ_TOKEN = localEnv.TMDB_READ_TOKEN;
        }
        if (!process.env.OMDB_API_KEY && localEnv.OMDB_API_KEY) {
          process.env.OMDB_API_KEY = localEnv.OMDB_API_KEY;
        }
        if (!process.env.AI_SERVICE_URL && localEnv.AI_SERVICE_URL) {
          process.env.AI_SERVICE_URL = localEnv.AI_SERVICE_URL;
        }
        if (!process.env.AI_SERVICE_SECRET && localEnv.AI_SERVICE_SECRET) {
          process.env.AI_SERVICE_SECRET = localEnv.AI_SERVICE_SECRET;
        }
        for (const key of [
          'LLM_PROVIDER',
          'GROQ_API_KEY',
          'GEMINI_API_KEY',
          'ENABLE_TRANSITOUS',
          'TRANSITOUS_CONTACT_EMAIL',
          'SUPABASE_URL',
          'SUPABASE_SERVICE_ROLE_KEY',
          'VITE_SUPABASE_URL',
          'VITE_SUPABASE_ANON_KEY',
          'VITE_SUPABASE_PUBLISHABLE_KEY',
        ]) {
          if (!process.env[key] && localEnv[key]) {
            process.env[key] = localEnv[key];
          }
        }

        try {
          const mod = (await server.ssrLoadModule(modulePath)) as {
            default: (
              r: {
                method?: string;
                url?: string;
                headers?: Record<string, string | string[] | undefined>;
                on?: (event: string, cb: (chunk?: unknown) => void) => void;
              },
              s: {
                status(code: number): unknown;
                setHeader(name: string, value: string): unknown;
                json(body: unknown): void;
              }
            ) => Promise<void>;
          };

          let statusCode = 200;
          const responseAdapter = {
            status(code: number) {
              statusCode = code;
              res.statusCode = code;
              return responseAdapter;
            },
            setHeader(name: string, value: string) {
              res.setHeader(name, value);
              return responseAdapter;
            },
            json(body: unknown) {
              if (!res.headersSent) {
                res.statusCode = statusCode;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
              }
              res.end(JSON.stringify(body));
            },
          };

          await mod.default(
            {
              method: req.method,
              url: reqUrl,
              headers: req.headers,
              on: (event, cb) => {
                req.on(event, cb as (...args: unknown[]) => void);
              },
            },
            responseAdapter
          );
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Dev API proxy error',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  root: projectRoot,
  envDir: projectRoot,
  plugins: [react(), tailwindcss(), vercelApiDevPlugin()],
});
