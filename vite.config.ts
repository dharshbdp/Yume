import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function apiDevMiddleware(): Plugin {
  return {
    name: 'yume-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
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
    host: true,
    watch: {
      ignored: ['**/*.crdownload', '**/*.tmp'],
    },
  },
});
