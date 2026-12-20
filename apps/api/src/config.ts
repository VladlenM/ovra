import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Load ovra/.env if present. Real environment variables (e.g. from Docker) win.
const envFile = join(__dirname, '../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);


/** All runtime settings, read once from the environment. */
export const config = {
  port: Number(process.env.PORT || 4600),
  dbFile: resolve(join(__dirname, '../../..'), process.env.OVRA_DB || 'data/ovra.db'),
  webDir: resolve(process.env.OVRA_WEB ?? join(__dirname, '../../web/dist')),
  /** Optional: a fixed API key, so apps and containers can share it through the environment. */
  apiKey: process.env.OVRA_API_KEY?.trim() || null,
  dev: process.argv.includes('--dev'),
};
