import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function apiDevMiddleware(): Plugin {
  return {
    name: 'yume-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // Normalize 127.0.0.1 to localhost so cookies & storage stay unified
        const hostHeader = req.headers.host || '';
        if (hostHeader.startsWith('127.0.0.1')) {
          const port = hostHeader.split(':')[1] || '3000';
          res.statusCode = 307;
          res.setHeader('Location', `http://localhost:${port}${req.url || '/'}`);
          res.end();
          return;
        }

        if (req.url && req.url.startsWith('/api/')) {
          console.log(`[API Request] ${req.method} ${req.url}`);
          try {
            const { default: apiHandler } = await server.ssrLoadModule('/api/index.ts');
            await apiHandler(req, res);
          } catch (err: any) {
            console.error('[API Dev Server Error]:', err);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'internal_error', message: err?.message }));
            }
          }
        } else {
          next();
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), apiDevMiddleware()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    watch: {
      ignored: ['**/*.crdownload', '**/*.tmp'],
    },
  },
});
