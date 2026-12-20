import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  // Same .env as the server, so changing PORT there moves both.
  const env = { ...loadEnv(mode, root, ''), ...process.env };
  const api = `http://localhost:${env.PORT || 4600}`;
  return {
    plugins: [react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: { __OVRA_API_PORT__: JSON.stringify(String(env.PORT || 4600)) },
    server: {
      port: 5173,
      open: true,
      proxy: { '/api': api, '/v1': api },
    },
  };
});
