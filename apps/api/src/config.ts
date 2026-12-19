import { join, resolve } from 'node:path';

/** All runtime settings, read once from the environment. */
export const config = {
  port: Number(process.env.PORT ?? 4600),
  dbFile: resolve(process.env.OVRA_DB ?? join(__dirname, '../../../data/ovra.db')),
  webDir: resolve(process.env.OVRA_WEB ?? join(__dirname, '../../web/dist')),
  dev: process.argv.includes('--dev'),
};
