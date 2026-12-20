import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

const ROOT = join(__dirname, '../../..');

// Load ovra/.env if present. Real environment variables (e.g. from Docker) win.
const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** `KEY=` in .env means "not set", not "empty string". */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : typeof v === 'string' ? v.trim() : v), schema.optional());

const EnvSchema = z.object({
  PORT: optional(
    z.coerce
      .number({ error: 'must be a whole number between 1 and 65535' })
      .int('must be a whole number between 1 and 65535')
      .min(1, 'must be a whole number between 1 and 65535')
      .max(65535, 'must be a whole number between 1 and 65535'),
  ).default(4600),
  OVRA_API_KEY: optional(
    z.string().regex(/^ov_[A-Za-z0-9_-]{16,}$/, 'must start with "ov_" followed by at least 16 letters, digits, "_" or "-"'),
  ),
  OVRA_DB: optional(z.string().min(1)),
  OVRA_WEB: optional(z.string().min(1)),
});

function loadEnv() {
  const parsed = EnvSchema.safeParse(process.env);
  if (parsed.success) return parsed.data;
  console.error('\n  Ovra cannot start: the configuration is invalid.\n');
  for (const issue of parsed.error.issues) {
    const name = issue.path.join('.');
    console.error(`  • ${name}=${JSON.stringify(process.env[name] ?? '')}: ${issue.message}`);
  }
  console.error(`\n  Fix it in ${existsSync(envFile) ? envFile : 'your environment'} (see .env.example) and start again.\n`);
  process.exit(1);
}

const env = loadEnv();

/** All runtime settings, validated once at startup. */
export const config = {
  port: env.PORT,
  dbFile: resolve(ROOT, env.OVRA_DB ?? 'data/ovra.db'),
  webDir: resolve(env.OVRA_WEB ?? join(__dirname, '../../web/dist')),
  /** Optional: a fixed API key, so apps and containers can share it through the environment. */
  apiKey: env.OVRA_API_KEY ?? null,
  dev: process.argv.includes('--dev'),
};
