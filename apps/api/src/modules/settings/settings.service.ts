import { BadRequestException, Injectable } from '@nestjs/common';
import { open, seal } from '../../common/crypto/secret-box';
import { DatabaseService } from '../../database/database.service';

export const DEFAULT_JUDGE_MODEL = 'gpt-6-luna';

export type JudgeSettings = { apiKey: string | null; model: string; baseUrl: string | null };

/** What the web app may see: never the key itself. */
export type JudgeSettingsView = { provider: 'openai'; model: string; baseUrl: string | null; hasKey: boolean; keyHint: string | null; keyUnreadable: boolean };

/** App settings kept in the database. Secrets are sealed (AES-256-GCM) before they are written. */
@Injectable()
export class SettingsService {
  private listeners: (() => void)[] = [];

  constructor(private readonly db: DatabaseService) {}

  private get(key: string): string | null {
    return this.db.one('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
  }

  private set(key: string, value: string | null) {
    if (value === null) this.db.run('DELETE FROM settings WHERE key = ?', key);
    else this.db.run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', key, value, Date.now());
  }

  /** For the server only. */
  judge(): JudgeSettings {
    const sealed = this.get('judge.openai.key');
    return {
      apiKey: sealed ? open(sealed) : null,
      model: this.get('judge.model') ?? DEFAULT_JUDGE_MODEL,
      baseUrl: this.get('judge.baseUrl'),
    };
  }

  judgeView(): JudgeSettingsView {
    const sealed = this.get('judge.openai.key');
    const key = sealed ? open(sealed) : null;
    return {
      provider: 'openai',
      model: this.get('judge.model') ?? DEFAULT_JUDGE_MODEL,
      baseUrl: this.get('judge.baseUrl'),
      hasKey: !!key,
      keyHint: key ? `${key.slice(0, 3)}…${key.slice(-4)}` : null,
      keyUnreadable: !!sealed && !key,
    };
  }

  updateJudge(input: { apiKey?: string; clearKey?: boolean; model?: string; baseUrl?: string | null }) {
    if (input.apiKey !== undefined) {
      const key = String(input.apiKey).trim();
      if (key.length < 20 || /\s/.test(key)) throw new BadRequestException('That does not look like an API key.');
      if (/^ov_/.test(key)) throw new BadRequestException('This is an Ovra key. The judge needs your OpenAI key (it starts with "sk-").');
      this.set('judge.openai.key', seal(key));
    }
    if (input.clearKey) this.set('judge.openai.key', null);
    if (input.model !== undefined) {
      const model = String(input.model).trim();
      if (!/^[\w.:/-]{2,100}$/.test(model)) throw new BadRequestException('Model names look like gpt-6-luna.');
      this.set('judge.model', model);
    }
    if (input.baseUrl !== undefined) {
      const url = input.baseUrl ? String(input.baseUrl).trim().replace(/\/$/, '') : '';
      if (url && !/^https?:\/\/[^\s]+$/.test(url)) throw new BadRequestException('The base URL must start with https://');
      this.set('judge.baseUrl', url || null);
    }
    for (const fn of this.listeners) fn();
  }

  /** Called after the judge settings change (e.g. to retry answers that waited for a key). */
  onJudgeChange(fn: () => void) {
    this.listeners.push(fn);
  }
}
