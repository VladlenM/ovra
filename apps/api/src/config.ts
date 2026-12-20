import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

const ROOT = join(__dirname, '../../..');

// Load ovra/.env if present. Real environment variables (e.g. from Docker) win.
const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Model provider keys that people sometimes paste here by mistake. */
const PROVIDER_KEY = /^(sk-|sk_|AIza|gsk_|xai-|pplx-|r8_|hf_)/;

/** Never print a secret back in full. */
const shown = (name: string, value: string) => {
  if (!value || !/_KEY$|_PASSWORD$/.test(name)) return value;
  const hidden = /SECRET|PASSWORD/.test(name); // show nothing of these; API keys show their first characters
  return `${hidden ? '' : value.slice(0, 6)}… (${value.length} characters)`;
};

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
    z
      .string()
      .refine((v) => !PROVIDER_KEY.test(v), {
        message:
          "this looks like a model provider key (OpenAI, Anthropic, ...). OVRA_API_KEY is Ovra's own key: your app uses it to send traces to Ovra. Leave it empty and Ovra creates one; keep provider keys under their own names, e.g. OPENAI_API_KEY",
        abort: true,
      })
      .regex(/^ov_[A-Za-z0-9_-]{16,}$/, 'must start with "ov_" followed by at least 16 letters, digits, "_" or "-", or be left empty so Ovra creates one'),
  ),
  OVRA_UI_USER: optional(z.string().regex(/^[^:\s]+$/, 'must be one word without ":"')).default('ovra'),
  OVRA_UI_PASSWORD: optional(z.string().min(8, 'must be at least 8 characters, or left empty to turn the password off')),
  OVRA_SECRET_KEY: optional(
    z.string().regex(/^([0-9a-fA-F]{64}|[A-Za-z0-9+/]{43}=)$/, 'must be 32 random bytes as 64 hex characters (openssl rand -hex 32), or left empty so Ovra keeps one in its data folder'),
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
    console.error(`  • ${name}=${JSON.stringify(shown(name, process.env[name] ?? ''))}: ${issue.message}`);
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
  /** Optional: the key that encrypts secrets stored in the database (e.g. the judge's OpenAI key). */
  secretKey: env.OVRA_SECRET_KEY ?? null,
  /** Optional: a password for the web UI and its /api (for servers). Ingest (/v1) always uses API keys. */
  ui: env.OVRA_UI_PASSWORD ? { user: env.OVRA_UI_USER, password: env.OVRA_UI_PASSWORD } : null,
  dev: process.argv.includes('--dev'),
};
