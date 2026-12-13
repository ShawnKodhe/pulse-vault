import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Serves the Vercel serverless function from `api/` while running `vite dev`.
// Vercel handles this automatically in production; without this, /api/* is not
// available locally and the YouTube import always fails with a 404.
function apiDevServer(): Plugin {
  return {
    name: 'pulsevault-api-dev',
    configureServer(server) {
      server.middlewares.use('/api/youtube-convert', async (req, res) => {
        const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        (req as any).query = Object.fromEntries(url.searchParams.entries());

        const vres = Object.assign(res, {
          status(code: number) {
            res.statusCode = code;
            return vres;
          },
          json(payload: unknown) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(payload));
            return vres;
          },
          send(payload: unknown) {
            res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
            return vres;
          },
        });

        try {
          const mod = await server.ssrLoadModule('/api/youtube-convert.ts');
          const handler = mod.default || mod;
          await handler(req as any, vres as any);
        } catch (err) {
          console.error('[api/youtube-convert]', err);
          if (!res.headersSent) res.statusCode = 500;
          if (!res.writableEnded) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Conversion failed' }));
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load server-side env vars into process.env for the dev API middleware.
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    if (!process.env[key] && env[key]) process.env[key] = env[key];
  }

  return {
    plugins: [react(), apiDevServer()],
    resolve: {
      alias: { '@': path.resolve(__dirname, './src') },
    },
    ssr: {
      external: ['@distube/ytdl-core'],
    },
    server: { port: 5173 },
    build: {
      outDir: 'dist',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react';
            if (id.includes('framer-motion')) return 'framer';
            if (id.includes('@tanstack')) return 'query';
            if (id.includes('recharts')) return 'charts';
            if (id.includes('@supabase')) return 'supabase';
          },
        },
      },
    },
  };
});
