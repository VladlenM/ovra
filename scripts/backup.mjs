// npm run backup [-- <file>]
// Writes a consistent copy of the Ovra database while Ovra keeps running.
// Default file: data/backups/ovra-<date>.db (in Docker: /data/backups/...).
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = resolve(import.meta.dirname, '..');
if (existsSync(join(ROOT, '.env'))) process.loadEnvFile(join(ROOT, '.env'));
const source = resolve(ROOT, process.env.OVRA_DB ?? 'data/ovra.db');
if (!existsSync(source)) {
  console.error(`\n  ✖ No database at ${source}. Has Ovra run here yet?\n`);
  process.exit(1);
}
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const target = resolve(process.cwd(), process.argv[2] ?? join(dirname(source), 'backups', `ovra-${stamp}.db`));
if (existsSync(target)) {
  console.error(`\n  ✖ ${target} already exists. Pick another name.\n`);
  process.exit(1);
}
mkdirSync(dirname(target), { recursive: true });
const db = new DatabaseSync(source);
db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
db.close();
console.log(`\n  ✓ Backup written to ${target}\n  To restore: stop Ovra, put this file in place of ${source}, start Ovra.\n`);
