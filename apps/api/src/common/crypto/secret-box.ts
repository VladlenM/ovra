import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from '../../config';

/**
 * Encrypts secrets before they go into the database (AES-256-GCM).
 *
 * The key comes from OVRA_SECRET_KEY, or from `secret.key` next to the database,
 * created on first use with permissions 600. A copy of the database alone does not
 * reveal the secrets in it; keep secret.key (or OVRA_SECRET_KEY) with your backups.
 */
export const SECRET_KEY_FILE = join(dirname(config.dbFile), 'secret.key');

let cached: Buffer | null = null;

function masterKey(): Buffer {
  if (cached) return cached;
  if (config.secretKey) {
    cached = /^[0-9a-f]{64}$/i.test(config.secretKey) ? Buffer.from(config.secretKey, 'hex') : Buffer.from(config.secretKey, 'base64');
    return cached;
  }
  if (!existsSync(SECRET_KEY_FILE)) {
    mkdirSync(dirname(SECRET_KEY_FILE), { recursive: true });
    writeFileSync(SECRET_KEY_FILE, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  }
  try {
    chmodSync(SECRET_KEY_FILE, 0o600);
  } catch {}
  const hex = readFileSync(SECRET_KEY_FILE, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${SECRET_KEY_FILE} is damaged: expected 64 hex characters.`);
  cached = Buffer.from(hex, 'hex');
  return cached;
}

/** "v1.<iv>.<tag>.<ciphertext>", all base64url. */
export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

/** Returns null when the value can't be opened (another key, or tampered with). */
export function open(sealed: string): string | null {
  const [v, iv, tag, data] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !data) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
